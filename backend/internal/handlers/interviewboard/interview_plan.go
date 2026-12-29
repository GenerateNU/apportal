package interviewboard

import (
	"fmt"
	"maps"
	"slices"
	"strings"

	"github.com/GenerateNU/apportal/backend/internal/interviewplan"
	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/staffing"
)

var (
	interviewStages = []models.ApplicationStage{models.StageInterview, models.StageInterviewScheduled,
		models.StageInterviewConducted, models.StageInterviewReview}
	unscheduled = []models.ApplicationStage{models.StageInterview, models.StageInterviewScheduled}
)

type facts struct {
	roles      []string
	interviews map[string][]string
	staffSlot  map[string]string
	teamOf     map[string]string
	appSlots   map[string][]string
	panels     []models.InterviewPanelDetail
	names      map[string]string
}

type options struct {
	byPanel, matchSlots, withRecording bool
}

func (f facts) name(nuid string) string {
	if n := f.names[nuid]; n != "" {
		return n
	}
	return nuid
}

// Picks go into snap as made, so recording reviewers see planned interviewers and every pick passes staffing.Check.
func buildPlan(snap staffing.Snapshot, f facts, opt options) InterviewPlan {
	out := InterviewPlan{MatchSlots: opt.matchSlots, Interviewers: []PlannedAssignment{}, RecordingReviewers: []PlannedAssignment{},
		ShortInterviewers: []string{}, ShortRecording: []string{}, NoSlotMatch: []string{}, Loads: []PlanLoad{}, Warnings: []string{}}
	roles := []string{}
	for _, r := range f.roles {
		if err := snap.AddBlocked(r, models.KindInterviewer); err != nil {
			out.Warnings = append(out.Warnings, fmt.Sprintf("Opening %s was skipped: %s.", r, err))
			continue
		}
		roles = append(roles, r)
	}
	existing := loads(snap)

	var res interviewplan.Result
	res, out.Interviewers = planKind(snap, f, roles, models.KindInterviewer, opt, &out.Warnings)
	out.ShortInterviewers, out.NoSlotMatch = res.Short, res.NoSlotMatch
	if opt.withRecording {
		if snap.Limits[models.KindRecordingReviewer] <= 0 {
			out.Warnings = append(out.Warnings, "Recording reviews are off for this cycle.")
		} else {
			res, out.RecordingReviewers = planKind(snap, f, roles, models.KindRecordingReviewer, options{}, &out.Warnings)
			out.ShortRecording = res.Short
		}
	}

	added := map[models.StepKind]map[string]int{models.KindInterviewer: {}, models.KindRecordingReviewer: {}}
	for _, p := range append(slices.Clone(out.Interviewers), out.RecordingReviewers...) {
		added[p.Kind][p.NUID]++
	}
	for _, kind := range []models.StepKind{models.KindInterviewer, models.KindRecordingReviewer} {
		people := map[string]bool{}
		for n := range existing[kind] {
			people[n] = true
		}
		for n := range added[kind] {
			people[n] = true
		}
		for _, n := range sortedKeys(people) {
			out.Loads = append(out.Loads, PlanLoad{NUID: n, FullName: f.name(n), Kind: kind, Existing: existing[kind][n], Added: added[kind][n]})
		}
	}
	return out
}

func planKind(snap staffing.Snapshot, f facts, roles []string, kind models.StepKind, opt options, warnings *[]string) (interviewplan.Result, []PlannedAssignment) {
	limit := snap.Limits[kind]
	stages := interviewStages
	if kind == models.KindInterviewer {
		stages = unscheduled
	}
	byPanel := opt.byPanel && kind == models.KindInterviewer
	openings := make([]interviewplan.Opening, 0, len(roles))
	loose, bare := map[string]map[string]bool{}, map[string]map[string]bool{}
	for _, r := range roles {
		// Routed applicants get a sub-opening per distinct pool, so each draws only from its own staff.
		byPool := map[string]int{}
		units := func(eligible []string) []interviewplan.Unit {
			var out []interviewplan.Unit
			if byPanel {
				return panelUnits(f, eligible, limit)
			}
			for _, n := range eligible {
				out = append(out, interviewplan.Unit{ID: n, Members: []string{n}, Slot: f.staffSlot[n]})
			}
			return out
		}
		base := snap.Openings.Eligible(r, kind)
		byPool[strings.Join(base, ",")] = len(openings)
		openings = append(openings, interviewplan.Opening{RoleID: r, Units: units(base)})
		noPanel := byPanel && len(openings[len(openings)-1].Units) == 0
		for _, app := range sortedKeys(snap.Applicants) {
			a := snap.Applicants[app]
			if a.RoleID != r || !slices.Contains(stages, a.Stage) {
				continue
			}
			for _, option := range f.interviewsOf(app) {
				id := unitKey(app, option)
				assigned := a.Interviews[option][kind]
				eligible := snap.Openings.EligibleForInterview(r, app, option, kind)
				key := strings.Join(eligible, ",")
				i, ok := byPool[key]
				if !ok {
					i = len(openings)
					byPool[key] = i
					openings = append(openings, interviewplan.Opening{RoleID: r, Units: units(eligible)})
					noPanel = noPanel || (byPanel && len(openings[i].Units) == 0)
				}
				have := len(assigned)
				need := max(0, limit-have)
				if byPanel {
					need = 0
					if have == 0 && limit > 0 {
						need = 1
					}
				}
				taken := map[string]bool{}
				for _, k := range []models.StepKind{models.KindInterviewer, models.KindRecordingReviewer} {
					for _, n := range a.Assigned[k] {
						taken[n] = true
					}
				}
				bare[id] = taken
				blocked := maps.Clone(taken)
				for n := range a.Conflicted {
					blocked[n] = blocked[n] || a.Conflicted[n]
				}
				if kind == models.KindRecordingReviewer {
					loose[id] = maps.Clone(blocked)
					blockTeammates(blocked, eligible, a.Interviews[option][models.KindInterviewer], f.teamOf)
				}
				openings[i].Applicants = append(openings[i].Applicants, interviewplan.Applicant{ID: id, Need: need, Blocked: blocked, Slots: f.appSlots[app], Assigned: assigned})
			}
		}
		if noPanel {
			*warnings = append(*warnings, fmt.Sprintf("No panel for opening %s is made only of its interviewers and within the interviewer count.", r))
		}
	}
	popt := interviewplan.Options{MatchSlots: opt.matchSlots && kind == models.KindInterviewer, TeamOf: f.teamOf}
	res := interviewplan.Plan(openings, loads(snap)[kind], popt)
	if len(res.Short) > 0 && len(loose) > 0 {
		before := len(res.Picks)
		res = refill(openings, loose, res, popt)
		if n := len(res.Picks) - before; n > 0 {
			*warnings = append(*warnings, fmt.Sprintf("%d recording review(s) went to a teammate of the interviewer: not enough other reviewers.", n))
		}
	}
	if len(res.Short) > 0 {
		before := len(res.Picks)
		res = refill(openings, bare, res, popt)
		if n := len(res.Picks) - before; n > 0 {
			what := "interview(s)"
			if kind == models.KindRecordingReviewer {
				what = "recording review(s)"
			}
			*warnings = append(*warnings, fmt.Sprintf("%d %s went to someone with a conflict of interest: no one else on the team could take them.", n, what))
		}
	}

	planned := []PlannedAssignment{}
	for _, p := range res.Picks {
		panelID := ""
		if byPanel {
			panelID = p.Unit.ID
		}
		app, option := splitKey(p.ApplicationID)
		for _, n := range p.Unit.Members {
			if err := snap.CheckInterview(app, option, n, kind); err != nil && !staffing.OnlyConflict(err) {
				continue
			}
			a := snap.Applicants[app]
			if !slices.Contains(a.Assigned[kind], n) {
				a.Assigned[kind] = append(a.Assigned[kind], n)
			}
			if a.Interviews[option] == nil {
				a.Interviews[option] = map[models.StepKind][]string{}
			}
			a.Interviews[option][kind] = append(a.Interviews[option][kind], n)
			planned = append(planned, PlannedAssignment{ApplicationID: app, RouteOption: option, Kind: kind, NUID: n, FullName: f.name(n), PanelID: panelID})
		}
	}
	res.Short, res.NoSlotMatch = applications(res.Short), applications(res.NoSlotMatch)
	return res, planned
}

// Each of an applicant's interviews plans as its own unit, keyed app id + option.
func unitKey(app, option string) string {
	if option == "" {
		return app
	}
	return app + "|" + option
}

func splitKey(key string) (app, option string) {
	app, option, _ = strings.Cut(key, "|")
	return app, option
}

func applications(keys []string) []string {
	out := []string{}
	for _, k := range keys {
		if app, _ := splitKey(k); !slices.Contains(out, app) {
			out = append(out, app)
		}
	}
	return out
}

func (f facts) interviewsOf(app string) []string {
	if opts := f.interviews[app]; len(opts) > 0 {
		return opts
	}
	return []string{""}
}

func panelUnits(f facts, eligible []string, limit int) []interviewplan.Unit {
	var out []interviewplan.Unit
	for _, p := range f.panels {
		if len(p.Members) == 0 || len(p.Members) > limit {
			continue
		}
		members := make([]string, len(p.Members))
		slot := f.staffSlot[p.Members[0].UserNUID]
		ok := true
		for i, m := range p.Members {
			members[i] = m.UserNUID
			ok = ok && slices.Contains(eligible, m.UserNUID)
			if f.staffSlot[m.UserNUID] != slot {
				slot = ""
			}
		}
		if ok {
			out = append(out, interviewplan.Unit{ID: p.ID, Members: members, Slot: slot})
		}
	}
	return out
}

func loads(snap staffing.Snapshot) map[models.StepKind]map[string]int {
	out := map[models.StepKind]map[string]int{models.KindInterviewer: {}, models.KindRecordingReviewer: {}}
	for _, a := range snap.Applicants {
		for _, iv := range a.Interviews {
			for kind, m := range out {
				for _, n := range iv[kind] {
					m[n]++
				}
			}
		}
	}
	return out
}

func sortedKeys[V any](m map[string]V) []string {
	out := make([]string, 0, len(m))
	for k := range m {
		out = append(out, k)
	}
	slices.SortFunc(out, strings.Compare)
	return out
}

// A recording reviewer should bring fresh eyes, so an interviewer's teammates are out.
func blockTeammates(blocked map[string]bool, eligible, interviewers []string, teamOf map[string]string) {
	teams := map[string]bool{}
	for _, n := range interviewers {
		if teamOf[n] != "" {
			teams[teamOf[n]] = true
		}
	}
	for _, n := range eligible {
		if teams[teamOf[n]] {
			blocked[n] = true
		}
	}
}

// Coverage beats keeping teammates apart, then beats conflicts: applicants still short get another pass blocking only loose[id].
func refill(openings []interviewplan.Opening, loose map[string]map[string]bool, first interviewplan.Result, opt interviewplan.Options) interviewplan.Result {
	picked := map[string][]string{}
	for _, p := range first.Picks {
		picked[p.ApplicationID] = append(picked[p.ApplicationID], p.Unit.Members...)
	}
	var again []interviewplan.Opening
	for _, o := range openings {
		retry := interviewplan.Opening{RoleID: o.RoleID, Units: o.Units}
		for _, a := range o.Applicants {
			if !slices.Contains(first.Short, a.ID) {
				continue
			}
			blocked := maps.Clone(loose[a.ID])
			for _, n := range picked[a.ID] {
				blocked[n] = true
			}
			retry.Applicants = append(retry.Applicants, interviewplan.Applicant{ID: a.ID, Need: a.Need - len(picked[a.ID]), Blocked: blocked, Slots: a.Slots,
				Assigned: append(slices.Clone(a.Assigned), picked[a.ID]...)})
		}
		if len(retry.Applicants) > 0 {
			again = append(again, retry)
		}
	}
	second := interviewplan.Plan(again, first.Loads, opt)
	first.Picks = append(first.Picks, second.Picks...)
	first.Short, first.Loads = second.Short, second.Loads
	return first
}
