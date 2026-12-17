package staffing

import (
	"context"
	"errors"
	"slices"

	"gorm.io/gorm"

	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/workflow"
)

type Teams map[models.StepKind][]string

type Openings struct {
	Staff   []string
	Teams   map[string]Teams
	Members map[string][]string
	Routed  map[string]Routed
}

// Routed is an applicant whose answer to their opening's routing question picked staff groups.
type Routed struct {
	RoleID  string
	Options []string
	Groups  []string
}

// Eligible: the groups picked for this kind, else the interviewers for
// recording reviews, else everyone on the cycle.
func (o Openings) Eligible(roleID string, kind models.StepKind) []string {
	groups := o.Teams[roleID][kind]
	if len(groups) == 0 {
		if kind == models.KindRecordingReviewer {
			return o.Eligible(roleID, models.KindInterviewer)
		}
		return slices.Clone(o.Staff)
	}
	in := map[string]bool{}
	for _, g := range groups {
		for _, n := range o.Members[g] {
			in[n] = true
		}
	}
	out := []string{}
	for _, n := range o.Staff {
		if in[n] {
			out = append(out, n)
		}
	}
	return out
}

// EligibleFor narrows the opening's pool to the groups the applicant's routing answer picked.
func (o Openings) EligibleFor(roleID, applicationID string, kind models.StepKind) []string {
	pool := o.Eligible(roleID, kind)
	r, ok := o.Routed[applicationID]
	if !ok || r.RoleID != roleID {
		return pool
	}
	in := map[string]bool{}
	for _, g := range r.Groups {
		for _, n := range o.Members[g] {
			in[n] = true
		}
	}
	return slices.DeleteFunc(pool, func(n string) bool { return !in[n] })
}

// RoutedPools is EligibleFor for every routed applicant.
func (o Openings) RoutedPools(kind models.StepKind) map[string][]string {
	out := make(map[string][]string, len(o.Routed))
	for id, r := range o.Routed {
		out[id] = o.EligibleFor(r.RoleID, id, kind)
	}
	return out
}

func (o Openings) IsEligible(roleID string, kind models.StepKind, nuid string) bool {
	return slices.Contains(o.Eligible(roleID, kind), nuid)
}

var ErrNotStaffKind = errors.New("kind must be reviewer, interviewer or recording_reviewer")

func Eligible(ctx context.Context, db *gorm.DB, cycleID, roleID string, kind models.StepKind) ([]string, error) {
	if !kind.Staff() {
		return nil, ErrNotStaffKind
	}
	o, err := LoadOpenings(db.WithContext(ctx), cycleID)
	if err != nil {
		return nil, err
	}
	return o.Eligible(roleID, kind), nil
}

func NotStaff(db *gorm.DB, cycleID string, nuids []string) ([]string, error) {
	if len(nuids) == 0 {
		return nil, nil
	}
	var on []string
	if err := db.Table("(?) AS p", workflow.StaffPool(db, cycleID)).Where("p.user_nuid IN ?", nuids).
		Pluck("p.user_nuid", &on).Error; err != nil {
		return nil, err
	}
	var out []string
	for _, n := range nuids {
		if !slices.Contains(on, n) {
			out = append(out, n)
		}
	}
	return out, nil
}

func LoadOpenings(db *gorm.DB, cycleID string) (Openings, error) {
	o := Openings{Staff: []string{}, Teams: map[string]Teams{}, Members: map[string][]string{}, Routed: map[string]Routed{}}
	if err := db.Table("(?) AS p", workflow.StaffPool(db, cycleID)).
		Order("p.user_nuid").Pluck("p.user_nuid", &o.Staff).Error; err != nil {
		return o, err
	}
	var teams []models.OpeningTeam
	if err := db.Where("cycle_id = ?", cycleID).Find(&teams).Error; err != nil {
		return o, err
	}
	for _, t := range teams {
		if o.Teams[t.RoleID] == nil {
			o.Teams[t.RoleID] = Teams{}
		}
		o.Teams[t.RoleID][t.Kind] = append(o.Teams[t.RoleID][t.Kind], t.GroupID)
	}
	var members []models.StaffGroupMember
	if err := db.Table("staff_group_members m").Select("m.group_id, m.user_nuid").
		Joins("JOIN staff_groups g ON g.id = m.group_id").
		Where("g.cycle_id = ?", cycleID).Scan(&members).Error; err != nil {
		return o, err
	}
	for _, m := range members {
		o.Members[m.GroupID] = append(o.Members[m.GroupID], m.UserNUID)
	}
	var err error
	o.Routed, err = loadRouted(db, cycleID)
	return o, err
}

// Checkbox answers live in answer_options; dropdown and multiple choice in answer_text.
const routedQuery = `SELECT a.id AS application_id, a.role_id, g.option, g.group_id
	FROM applications a
	JOIN opening_routes r ON r.role_id = a.role_id
	JOIN written_answers w ON w.application_id = a.id AND w.question_id = r.question_id
	JOIN opening_route_groups g ON g.role_id = r.role_id AND (g.option = w.answer_text
		OR (jsonb_typeof(w.answer_options) = 'array' AND w.answer_options @> jsonb_build_array(g.option)))
	WHERE a.cycle_id = ?
	ORDER BY 1, 3, 4`

func loadRouted(db *gorm.DB, cycleID string) (map[string]Routed, error) {
	var rows []struct {
		ApplicationID string
		RoleID        string
		Option        string
		GroupID       string
	}
	if err := db.Raw(routedQuery, cycleID).Scan(&rows).Error; err != nil {
		return nil, err
	}
	out := map[string]Routed{}
	for _, row := range rows {
		r := out[row.ApplicationID]
		r.RoleID = row.RoleID
		if !slices.Contains(r.Options, row.Option) {
			r.Options = append(r.Options, row.Option)
		}
		if !slices.Contains(r.Groups, row.GroupID) {
			r.Groups = append(r.Groups, row.GroupID)
		}
		out[row.ApplicationID] = r
	}
	return out, nil
}
