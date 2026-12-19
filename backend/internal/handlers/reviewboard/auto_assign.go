package reviewboard

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"maps"
	"slices"
	"strings"

	"github.com/danielgtaylor/huma/v2"
	"github.com/google/uuid"

	"github.com/GenerateNU/apportal/backend/internal/assign"
	"github.com/GenerateNU/apportal/backend/internal/middleware"
	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/staffing"
	"github.com/GenerateNU/apportal/backend/internal/utils"
)

const maxAutoAssignRoles = 100

type AutoAssignInput struct {
	middleware.DryRunQuery
	ID   string `path:"id" doc:"Cycle ID"`
	Body struct {
		RoleIDs       []string `json:"role_ids,omitempty" maxItems:"100" doc:"Openings to assign; empty means every opening. Load from the others still counts toward balance"`
		IgnoreRouting bool     `json:"ignore_routing,omitempty" doc:"Assign from each opening's whole team, not each applicant's routed groups"`
	}
}

type AutoAssignResult struct {
	RoleID     string   `json:"role_id"`
	Applicants int      `json:"applicants" doc:"Applicants waiting on reviews"`
	Reviewers  int      `json:"reviewers" doc:"Staff who can review this opening"`
	Coverage   int      `json:"coverage" doc:"Reviewers each applicant gets"`
	Added      int      `json:"added" doc:"New assignments this run makes"`
	Short      int      `json:"short" doc:"Applicants (counted once per routed option) still below coverage afterwards"`
	Warnings   []string `json:"warnings"`
}

type LeadLoad struct {
	LeadNUID string `json:"lead_nuid"`
	FullName string `json:"full_name"`
	Existing int    `json:"existing" doc:"Pending reviews they already have, across every opening"`
	Added    int    `json:"added" doc:"Reviews this run gives them"`
}

type PlannedPair struct {
	ApplicationID string `json:"application_id"`
	LeadNUID      string `json:"lead_nuid"`
	RouteOption   string `json:"route_option,omitempty" doc:"The routed option this review is for"`
}

type AutoAssignPlan struct {
	Positions []AutoAssignResult `json:"positions"`
	Leads     []LeadLoad         `json:"leads"`
	New       []PlannedPair      `json:"new" doc:"Assignments this run adds"`
}

type AutoAssignOutput struct {
	Body AutoAssignPlan
}

func (s *reviewService) autoAssign(ctx context.Context, in *AutoAssignInput) (*AutoAssignOutput, error) {
	if err := s.manage(ctx, in.ID); err != nil {
		return nil, err
	}
	requested, err := parseRoleIDs(in.Body.RoleIDs)
	if err != nil {
		return nil, err
	}
	dryRun := middleware.IntentFrom(ctx).DryRun
	var plan AutoAssignPlan
	run := func(store reviewStore) error {
		p, pairs, err := s.planAuto(ctx, store, in.ID, requested, !in.Body.IgnoreRouting)
		if err != nil {
			return err
		}
		plan = p
		if dryRun || len(pairs) == 0 {
			return nil
		}
		var added []string
		for _, pos := range p.Positions {
			if pos.Added > 0 {
				added = append(added, pos.RoleID)
			}
		}
		if err := s.staff.RequireAdd(ctx, in.ID, added, models.KindReviewer); err != nil {
			return err
		}
		if _, err := store.SaveAssignments(ctx, pairs, utils.CurrentActor(ctx).NUID); err != nil {
			return utils.StoreErr(err)
		}
		return nil
	}
	if dryRun {
		err = run(s.store)
	} else {
		err = s.store.Locked(ctx, in.ID, run)
	}
	if err != nil {
		var se huma.StatusError
		if !errors.As(err, &se) {
			err = utils.StoreErr(err)
		}
		return nil, err
	}
	return &AutoAssignOutput{Body: plan}, nil
}

// Applicants still waiting on lead reviews: submitted, or already in lead review.
var reviewPoolStages = []models.ApplicationStage{models.StageSubmitted, models.StageLeadReview}

func parseRoleIDs(ids []string) ([]string, error) {
	if len(ids) > maxAutoAssignRoles {
		return nil, huma.Error422UnprocessableEntity("too many role_ids")
	}
	out := make([]string, 0, len(ids))
	for _, id := range ids {
		if _, err := uuid.Parse(id); err != nil {
			return nil, huma.Error422UnprocessableEntity("invalid role_id " + id)
		}
		if !slices.Contains(out, id) {
			out = append(out, id)
		}
	}
	return out, nil
}

func (s *reviewService) planAuto(ctx context.Context, store reviewStore, cycleID string, requested []string, routed bool) (AutoAssignPlan, []assign.Pair, error) {
	roleIDs, err := store.RoleIDs(ctx, cycleID)
	if err != nil {
		return AutoAssignPlan{}, nil, utils.StoreErr(err)
	}
	for _, id := range requested {
		if !slices.Contains(roleIDs, id) {
			return AutoAssignPlan{}, nil, huma.Error422UnprocessableEntity("role_id " + id + " isn't an opening on this cycle")
		}
	}
	pool, err := s.staff.ForKind(ctx, cycleID, models.KindReviewer)
	if err != nil {
		return AutoAssignPlan{}, nil, utils.StoreErr(err)
	}
	frozen := map[string]bool{}
	for id, err := range pool.Blocked {
		frozen[id] = err != nil
	}
	for _, id := range requested {
		if err := pool.Blocked[id]; err != nil {
			return AutoAssignPlan{}, nil, err
		}
	}
	if len(requested) == 0 {
		requested = roleIDs
	}
	if err := pool.RequireLimit(models.KindReviewer); err != nil {
		return AutoAssignPlan{}, nil, staffing.HTTPError(err)
	}
	var rt routing
	if routed {
		rt = routing{options: pool.Openings.ReviewOptions(), pool: func(roleID, option string) []string {
			return pool.Openings.EligibleForOption(roleID, option, models.KindReviewer)
		}}
	}
	perApplicant, eligible := pool.Limit, pool.Eligible
	staff, err := store.Staff(ctx, cycleID)
	if err != nil {
		return AutoAssignPlan{}, nil, utils.StoreErr(err)
	}
	apps, err := store.Applications(ctx, cycleID, reviewPoolStages)
	if err != nil {
		return AutoAssignPlan{}, nil, utils.StoreErr(err)
	}
	reviewers, err := store.Reviewers(ctx, cycleID, reviewPoolStages)
	if err != nil {
		return AutoAssignPlan{}, nil, utils.StoreErr(err)
	}
	blocked, err := store.Blocked(ctx, cycleID)
	if err != nil {
		return AutoAssignPlan{}, nil, utils.StoreErr(err)
	}
	teamOf, err := store.LeadTeams(ctx, cycleID)
	if err != nil {
		return AutoAssignPlan{}, nil, utils.StoreErr(err)
	}

	openings := buildOpenings(roleIDs, eligible, rt, perApplicant, apps, reviewers, blocked)
	for i := range openings {
		openings[i].frozen = frozen[openings[i].roleID]
		openings[i].teamOf = teamOf
	}
	plan, pairs, err := planOpenings(cycleID, openings, requested)
	if err != nil {
		return AutoAssignPlan{}, nil, err
	}
	plan.Leads = leadLoads(staff, plan.Leads)
	return plan, pairs, nil
}

type opening struct {
	roleID    string
	route     string
	reviewers []string
	appIDs    []string
	prior     []assign.Pair
	blocked   staffing.Blocked
	coverage  int
	warnings  []string
	frozen    bool
	teamOf    map[string]string
}

// routing gives routed applicants one unit per option, each staffed from that option's pool.
type routing struct {
	options map[string][]string
	pool    func(roleID, option string) []string
}

const unitSep = "\x1f"

func unitID(applicationID, option string) string {
	if option == "" {
		return applicationID
	}
	return applicationID + unitSep + option
}

func splitUnit(id string) (applicationID, option string) {
	app, option, _ := strings.Cut(id, unitSep)
	return app, option
}

type unit struct {
	id, option string
	o          *opening
}

// buildOpenings returns the openings in roleIDs order, then a sub-opening per routed option. A reviewer
// reviews an applicant once, so their assignment blocks them from the applicant's other options.
func buildOpenings(roleIDs []string, eligible map[string][]string, rt routing, perApplicant int, pool []models.ApplicationSummary,
	reviewers []assignedReviewer, blocked staffing.Blocked) []opening {
	all := make([]*opening, 0, len(roleIDs))
	add := func(roleID, option string, people []string) *opening {
		o := &opening{roleID: roleID, route: option, reviewers: people, blocked: staffing.Blocked{}}
		o.coverage, o.warnings = clampCoverage(perApplicant, len(people))
		if option != "" && len(people) == 0 {
			o.warnings = []string{"No one on this opening's team is in the staff groups for " + option + "."}
		}
		all = append(all, o)
		return o
	}
	byRole := make(map[string]*opening, len(roleIDs))
	for _, id := range roleIDs {
		byRole[id] = add(id, "", eligible[id])
	}
	byOption := map[string]*opening{}
	unitsOf := make(map[string][]unit, len(pool))
	for _, a := range pool {
		base := byRole[a.RoleID]
		if base == nil {
			continue
		}
		units := []unit{{id: a.ID, o: base}}
		if opts := rt.options[a.ID]; len(opts) > 0 {
			units = units[:0]
			for _, opt := range opts {
				key := a.RoleID + unitSep + opt
				if byOption[key] == nil {
					byOption[key] = add(a.RoleID, opt, rt.pool(a.RoleID, opt))
				}
				units = append(units, unit{id: unitID(a.ID, opt), option: opt, o: byOption[key]})
			}
		}
		unitsOf[a.ID] = units
		for _, u := range units {
			u.o.appIDs = append(u.o.appIDs, u.id)
			for n := range blocked[a.ID] {
				u.o.blocked.Add(u.id, n)
			}
		}
	}
	for _, r := range reviewers {
		units := unitsOf[r.ApplicationID]
		home := slices.IndexFunc(units, func(u unit) bool { return u.option == r.RouteOption })
		if home < 0 {
			home = slices.IndexFunc(units, func(u unit) bool { return slices.Contains(u.o.reviewers, r.LeadNUID) })
		}
		for i, u := range units {
			if i == home {
				u.o.prior = append(u.o.prior, assign.Pair{ApplicationID: u.id, LeadNUID: r.LeadNUID})
			} else {
				u.o.blocked.Add(u.id, r.LeadNUID)
			}
		}
	}
	out := make([]opening, len(all))
	for i, o := range all {
		out[i] = *o
	}
	return out
}

func planOpenings(cycleID string, openings []opening, requested []string) (AutoAssignPlan, []assign.Pair, error) {
	loads := map[string]int{}
	for _, o := range openings {
		for _, p := range o.prior {
			loads[p.LeadNUID]++
		}
	}
	existing := make(map[string]int, len(loads))
	for n, c := range loads {
		existing[n] = c
	}

	order := make([]opening, 0, len(requested))
	for _, o := range openings {
		if slices.Contains(requested, o.roleID) {
			order = append(order, o)
		}
	}
	slices.SortStableFunc(order, func(a, b opening) int { return len(a.reviewers) - len(b.reviewers) })

	plan := AutoAssignPlan{Positions: make([]AutoAssignResult, 0, len(order)), New: []PlannedPair{}}
	var pairs []assign.Pair
	added := map[string]int{}
	byRole := map[string]int{}
	people := map[string]map[string]bool{}
	taken := map[string][]string{}
	applicants := map[string]map[string]bool{}
	for _, o := range order {
		for _, id := range o.appIDs {
			app, _ := splitUnit(id)
			for _, n := range taken[app] {
				o.blocked.Add(id, n)
			}
			if applicants[o.roleID] == nil {
				applicants[o.roleID] = map[string]bool{}
			}
			applicants[o.roleID][app] = true
		}
		res, newPairs, err := planOpening(cycleID, o, loads)
		if err != nil {
			return AutoAssignPlan{}, nil, err
		}
		for _, p := range newPairs {
			app, option := splitUnit(p.ApplicationID)
			taken[app] = append(taken[app], p.LeadNUID)
			loads[p.LeadNUID]++
			added[p.LeadNUID]++
			plan.New = append(plan.New, PlannedPair{ApplicationID: app, LeadNUID: p.LeadNUID, RouteOption: option})
		}
		pairs = append(pairs, newPairs...)
		if people[o.roleID] == nil {
			people[o.roleID] = map[string]bool{}
		}
		for _, n := range o.reviewers {
			people[o.roleID][n] = true
		}
		if i, ok := byRole[o.roleID]; ok {
			plan.Positions[i] = mergeResults(plan.Positions[i], res)
		} else {
			byRole[o.roleID] = len(plan.Positions)
			plan.Positions = append(plan.Positions, res)
		}
	}
	for i := range plan.Positions {
		plan.Positions[i].Reviewers = len(people[plan.Positions[i].RoleID])
		plan.Positions[i].Applicants = len(applicants[plan.Positions[i].RoleID])
	}
	slices.SortStableFunc(plan.Positions, func(a, b AutoAssignResult) int {
		return slices.Index(requested, a.RoleID) - slices.Index(requested, b.RoleID)
	})
	for n := range loads {
		if existing[n]+added[n] > 0 {
			plan.Leads = append(plan.Leads, LeadLoad{LeadNUID: n, Existing: existing[n], Added: added[n]})
		}
	}
	slices.SortFunc(plan.Leads, func(a, b LeadLoad) int { return cmp.Compare(a.LeadNUID, b.LeadNUID) })
	return plan, pairs, nil
}

// mergeResults folds a routed sub-opening into its opening's result.
func mergeResults(a, b AutoAssignResult) AutoAssignResult {
	if b.Applicants == 0 {
		return a
	}
	if a.Applicants == 0 {
		a.Coverage, a.Warnings = b.Coverage, []string{}
	} else {
		a.Coverage = min(a.Coverage, b.Coverage)
	}
	a.Applicants += b.Applicants
	a.Added += b.Added
	a.Short += b.Short
	for _, w := range b.Warnings {
		if !slices.Contains(a.Warnings, w) {
			a.Warnings = append(a.Warnings, w)
		}
	}
	return a
}

func planOpening(cycleID string, o opening, loads map[string]int) (AutoAssignResult, []assign.Pair, error) {
	res := AutoAssignResult{RoleID: o.roleID, Applicants: len(o.appIDs), Reviewers: len(o.reviewers), Coverage: o.coverage, Warnings: o.warnings}
	if o.frozen {
		res.Warnings = append(res.Warnings, "Reviews are frozen for this opening because the next step has started.")
		return res, nil, nil
	}
	if len(o.appIDs) == 0 || len(o.reviewers) == 0 {
		return res, nil, nil
	}
	teams := leadTeams(o.reviewers, o.teamOf)
	plan, err := fill(cycleID, o, teams, loads)
	if err != nil {
		return res, nil, err
	}
	added := plan.New
	// Coverage beats keeping teammates apart: fill what's left with anyone.
	if len(plan.UnderCovered) > 0 && len(teams) < len(o.reviewers) {
		after := maps.Clone(loads)
		for _, p := range added {
			after[p.LeadNUID]++
		}
		rest := o
		rest.prior = append(slices.Clone(o.prior), added...)
		more, err := fill(cycleID, rest, soloTeams(o.reviewers), after)
		if err != nil {
			return res, nil, err
		}
		added = append(added, more.New...)
		plan.UnderCovered = more.UnderCovered
		if len(more.New) > 0 {
			res.Warnings = append(res.Warnings, fmt.Sprintf("%d review(s) went to teammates of someone already reviewing that applicant: not enough teams to keep them apart.", len(more.New)))
		}
	}

	res.Added = len(added)
	res.Short = len(plan.UnderCovered)
	if res.Short > 0 {
		res.Warnings = append(res.Warnings, fmt.Sprintf("%d applicant(s) still need reviewers: too few reviewers without a conflict.", res.Short))
	}
	return res, added, nil
}

// fill plans the opening's missing reviews, spreading them by load.
func fill(cycleID string, o opening, teams []assign.Team, loads map[string]int) (assign.Plan, error) {
	prior := map[string]int{}
	depth := map[string]int{}
	for _, p := range o.prior {
		prior[p.LeadNUID]++
		depth[p.ApplicationID]++
	}
	need := 0
	for _, id := range o.appIDs {
		need += max(o.coverage-depth[id], 0)
	}

	budgets := fairFill(o.reviewers, loads, map[string]int{}, need)
	var plan assign.Plan
	for first := true; ; first = false {
		caps := make(map[string]int, len(o.reviewers))
		for _, n := range o.reviewers {
			caps[n] = prior[n] + budgets[n]
		}
		next, err := assign.Compute(assign.Input{
			ApplicationIDs: o.appIDs,
			Teams:          teams,
			Existing:       o.prior,
			Cap:            1,
			CapOverrides:   caps,
			Coverage:       o.coverage,
			Seed:           assign.SeedFrom(cycleID, o.roleID, "auto", o.route),
			Blocked:        o.blocked,
		})
		if err != nil {
			return assign.Plan{}, huma.Error422UnprocessableEntity(err.Error())
		}
		improved := first || len(next.New) > len(plan.New)
		if improved {
			plan = next
		}
		short := need - len(plan.New)
		if short <= 0 || !improved {
			return plan, nil
		}
		// Conflicts stranded some budget; give the shortfall to whoever is least loaded and retry.
		budgets = fairFill(o.reviewers, loads, budgets, short)
	}
}

func fairFill(reviewers []string, loads, budgets map[string]int, n int) map[string]int {
	out := make(map[string]int, len(reviewers))
	for _, r := range reviewers {
		out[r] = budgets[r]
	}
	for ; n > 0; n-- {
		best := ""
		for _, r := range reviewers {
			if best == "" || loads[r]+out[r] < loads[best]+out[best] {
				best = r
			}
		}
		out[best]++
	}
	return out
}

func leadLoads(staff []models.CycleStaffMember, loads []LeadLoad) []LeadLoad {
	byNUID := make(map[string]LeadLoad, len(loads))
	for _, l := range loads {
		byNUID[l.LeadNUID] = l
	}
	out := make([]LeadLoad, 0, len(loads))
	for _, m := range staff {
		if l, ok := byNUID[m.UserNUID]; ok {
			l.FullName = m.FullName
			out = append(out, l)
			delete(byNUID, m.UserNUID)
		}
	}
	for _, l := range loads {
		if _, left := byNUID[l.LeadNUID]; left {
			out = append(out, l)
		}
	}
	return out
}

func soloTeams(nuids []string) []assign.Team {
	return leadTeams(nuids, nil)
}

// Leads not on a team stand alone.
func leadTeams(nuids []string, teamOf map[string]string) []assign.Team {
	var teams []assign.Team
	index := map[string]int{}
	for _, n := range nuids {
		team := teamOf[n]
		if i, ok := index[team]; ok && team != "" {
			teams[i].LeadNUIDs = append(teams[i].LeadNUIDs, n)
			continue
		}
		index[team] = len(teams)
		teams = append(teams, assign.Team{Name: n, LeadNUIDs: []string{n}})
	}
	return teams
}

func clampCoverage(wanted, reviewers int) (int, []string) {
	if reviewers == 0 {
		return wanted, []string{"No one can review this opening yet."}
	}
	if wanted > reviewers {
		return reviewers, []string{"Fewer reviewers than the reviewers-each setting, so each applicant gets everyone available."}
	}
	return wanted, []string{}
}
