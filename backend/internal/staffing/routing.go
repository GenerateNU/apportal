package staffing

import (
	"errors"
	"slices"

	"gorm.io/gorm"

	"github.com/GenerateNU/apportal/backend/internal/models"
)

// Routed is an applicant whose answer to their opening's routing question picked mapped options.
type Routed struct {
	RoleID     string
	Options    []string
	Interviews []string
}

// RouteOptions is the options an applicant is staffed by for one kind of work: their interview options for
// interviews once chosen, else every routed option they picked.
func (r Routed) RouteOptions(kind models.StepKind) []string {
	if kind != models.KindReviewer && len(r.Interviews) > 0 {
		return r.Interviews
	}
	return r.Options
}

// InterviewOptions is the interviews an applicant gets, one per chosen option, or one unlabelled interview.
func (o Openings) InterviewOptions(applicationID string) []string {
	if r := o.Routed[applicationID]; len(r.Interviews) > 0 {
		return r.Interviews
	}
	return []string{""}
}

// EligibleForInterview is the pool for one of an applicant's interviews.
func (o Openings) EligibleForInterview(roleID, applicationID, option string, kind models.StepKind) []string {
	if option == "" || len(o.Routes[roleID][option]) == 0 {
		return o.EligibleFor(roleID, applicationID, kind)
	}
	return o.EligibleForOption(roleID, option, kind)
}

func (o Openings) narrow(pool []string, roleID string, options []string) []string {
	in := map[string]bool{}
	for _, opt := range options {
		for _, g := range o.Routes[roleID][opt] {
			for _, n := range o.Members[g] {
				in[n] = true
			}
		}
	}
	return slices.DeleteFunc(pool, func(n string) bool { return !in[n] })
}

// EligibleFor narrows the opening's pool to the groups the applicant's routed options map to.
func (o Openings) EligibleFor(roleID, applicationID string, kind models.StepKind) []string {
	pool := o.Eligible(roleID, kind)
	r, ok := o.Routed[applicationID]
	if !ok || r.RoleID != roleID {
		return pool
	}
	options := slices.DeleteFunc(slices.Clone(r.RouteOptions(kind)), func(opt string) bool { return len(o.Routes[roleID][opt]) == 0 })
	if len(options) == 0 {
		return pool
	}
	return o.narrow(pool, roleID, options)
}

// EligibleForOption is the opening's pool narrowed to one option's groups.
func (o Openings) EligibleForOption(roleID, option string, kind models.StepKind) []string {
	return o.narrow(o.Eligible(roleID, kind), roleID, []string{option})
}

// RoutedPools is EligibleFor for every routed applicant.
func (o Openings) RoutedPools(kind models.StepKind) map[string][]string {
	out := make(map[string][]string, len(o.Routed))
	for id, r := range o.Routed {
		out[id] = o.EligibleFor(r.RoleID, id, kind)
	}
	return out
}

// ReviewOptions is each routed applicant's options, each needing its own reviewers.
func (o Openings) ReviewOptions() map[string][]string {
	out := make(map[string][]string, len(o.Routed))
	for id, r := range o.Routed {
		if len(r.Options) > 0 {
			out[id] = r.Options
		}
	}
	return out
}

// Checkbox answers live in answer_options; dropdown and multiple choice in answer_text.
const routedQuery = `SELECT DISTINCT a.id AS application_id, a.role_id, g.option
	FROM applications a
	JOIN opening_routes r ON r.role_id = a.role_id
	JOIN written_answers w ON w.application_id = a.id AND w.question_id = r.question_id
	JOIN opening_route_groups g ON g.role_id = r.role_id AND (g.option = w.answer_text
		OR (jsonb_typeof(w.answer_options) = 'array' AND w.answer_options @> jsonb_build_array(g.option)))
	WHERE a.cycle_id = ?
	ORDER BY 1, 3`

func loadRoutes(db *gorm.DB, cycleID string, o *Openings) error {
	o.Routes, o.Routed = map[string]map[string][]string{}, map[string]Routed{}
	var groups []models.OpeningRouteGroup
	if err := db.Table("opening_route_groups g").Select("g.role_id, g.option, g.group_id").
		Joins("JOIN opening_routes r ON r.role_id = g.role_id").
		Where("r.cycle_id = ?", cycleID).Order("g.role_id, g.option, g.group_id").Scan(&groups).Error; err != nil {
		return err
	}
	for _, g := range groups {
		if o.Routes[g.RoleID] == nil {
			o.Routes[g.RoleID] = map[string][]string{}
		}
		o.Routes[g.RoleID][g.Option] = append(o.Routes[g.RoleID][g.Option], g.GroupID)
	}
	var rows []struct{ ApplicationID, RoleID, Option string }
	if err := db.Raw(routedQuery, cycleID).Scan(&rows).Error; err != nil {
		return err
	}
	for _, row := range rows {
		r := o.Routed[row.ApplicationID]
		r.RoleID, r.Options = row.RoleID, append(r.Options, row.Option)
		o.Routed[row.ApplicationID] = r
	}
	var picks []struct{ ApplicationID, RoleID, Option string }
	if err := db.Table("interview_routes i").Select("i.application_id, a.role_id, i.option").
		Joins("JOIN applications a ON a.id = i.application_id").
		Where("a.cycle_id = ?", cycleID).Order("i.application_id, i.option").Scan(&picks).Error; err != nil {
		return err
	}
	for _, p := range picks {
		r := o.Routed[p.ApplicationID]
		r.RoleID, r.Interviews = p.RoleID, append(r.Interviews, p.Option)
		o.Routed[p.ApplicationID] = r
	}
	return nil
}

var (
	ErrUnknownOption    = errors.New("that option isn't one this applicant picked")
	ErrWhichInterview   = errors.New("this applicant has an interview per discipline; say which one")
	ErrUnknownInterview = errors.New("this applicant has no interview for that option")
)

// InterviewOptionFor is the interview of an applicant's that asked names; empty asks for their only one.
func InterviewOptionFor(tx *gorm.DB, applicationID, asked string) (string, error) {
	var options []string
	if err := tx.Model(&models.InterviewRoute{}).Where("application_id = ?", applicationID).
		Order("option").Pluck("option", &options).Error; err != nil {
		return "", err
	}
	if len(options) == 0 {
		options = []string{""}
	}
	switch {
	case slices.Contains(options, asked):
		return asked, nil
	case asked == "" && len(options) == 1:
		return options[0], nil
	case asked == "":
		return "", ErrWhichInterview
	}
	return "", ErrUnknownInterview
}

// RouteOptionFor is the option a new reviewer of a routed applicant scores them for: the one asked for, else
// whichever of the reviewer's options has the fewest reviewers so far. Empty when the applicant isn't routed.
func RouteOptionFor(tx *gorm.DB, applicationID, nuid, asked string) (string, error) {
	var app models.Application
	if err := tx.Select("id", "cycle_id", "role_id").Where("id = ?", applicationID).Take(&app).Error; err != nil {
		return "", err
	}
	o, err := LoadOpenings(tx, app.CycleID)
	if err != nil {
		return "", err
	}
	options := o.Routed[applicationID].Options
	if asked != "" {
		if !slices.Contains(options, asked) {
			return "", ErrUnknownOption
		}
		return asked, nil
	}
	if len(options) == 0 {
		return "", nil
	}
	theirs := slices.DeleteFunc(slices.Clone(options), func(opt string) bool {
		return !slices.Contains(o.EligibleForOption(app.RoleID, opt, models.KindReviewer), nuid)
	})
	if len(theirs) == 0 {
		theirs = options
	}
	var counts []struct {
		RouteOption string
		N           int
	}
	if err := tx.Table("lead_assignments").Select("route_option, count(*) AS n").
		Where("application_id = ? AND route_option IS NOT NULL", applicationID).Group("route_option").Scan(&counts).Error; err != nil {
		return "", err
	}
	have := map[string]int{}
	for _, c := range counts {
		have[c.RouteOption] = c.N
	}
	best := theirs[0]
	for _, opt := range theirs[1:] {
		if have[opt] < have[best] {
			best = opt
		}
	}
	return best, nil
}
