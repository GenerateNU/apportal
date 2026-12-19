package staffgroup

import (
	"context"
	"encoding/json"
	"errors"
	"slices"
	"strings"

	"github.com/danielgtaylor/huma/v2"
	"gorm.io/gorm"

	"github.com/GenerateNU/apportal/backend/internal/handlers/role"
	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/staffing"
	"github.com/GenerateNU/apportal/backend/internal/utils"
	"github.com/GenerateNU/apportal/backend/internal/workflow"
)

type RouteOption struct {
	Option   string   `json:"option" minLength:"1" maxLength:"500"`
	GroupIDs []string `json:"group_ids" maxItems:"50"`
}

type OpeningRoute struct {
	RoleID     string        `json:"role_id"`
	QuestionID string        `json:"question_id"`
	Options    []RouteOption `json:"options"`
}

type RoutedApplication struct {
	ApplicationID      string   `json:"application_id"`
	RoleID             string   `json:"role_id"`
	Options            []string `json:"options" doc:"The routed options this applicant picked"`
	Reviewers          []string `json:"reviewers" doc:"Who may review them: the opening's reviewers in the picked options' groups"`
	Interviewers       []string `json:"interviewers"`
	RecordingReviewers []string `json:"recording_reviewers"`
	InterviewOption    string   `json:"interview_option,omitempty" doc:"The one option they interview for, once chosen; interviewers come only from its groups"`
}

type OpeningRoutes struct {
	Routes       []OpeningRoute      `json:"routes"`
	Applications []RoutedApplication `json:"applications"`
}

type OpeningRoutesOutput struct {
	Body OpeningRoutes
}

type OpeningRouteOutput struct {
	Body OpeningRoute
}

type SetOpeningRouteInput struct {
	ID     string `path:"id" doc:"Cycle ID"`
	RoleID string `path:"role_id"`
	Body   struct {
		QuestionID string        `json:"question_id" doc:"A checkbox, dropdown or multiple-choice question on this opening's form; empty clears routing"`
		Options    []RouteOption `json:"options" maxItems:"100"`
	}
}

func (d *StaffGroupDB) ListRoutes(ctx context.Context, cycleID string) ([]OpeningRoute, error) {
	db := d.db.WithContext(ctx)
	var routes []models.OpeningRoute
	if err := db.Where("cycle_id = ?", cycleID).Order("role_id").Find(&routes).Error; err != nil {
		return nil, err
	}
	var groups []models.OpeningRouteGroup
	if err := db.Where("role_id IN (?)", db.Model(&models.OpeningRoute{}).Select("role_id").Where("cycle_id = ?", cycleID)).
		Order("role_id").Order("option").Order("group_id").Find(&groups).Error; err != nil {
		return nil, err
	}
	out := make([]OpeningRoute, len(routes))
	for i, r := range routes {
		out[i] = OpeningRoute{RoleID: r.RoleID, QuestionID: r.QuestionID, Options: []RouteOption{}}
		for _, g := range groups {
			if g.RoleID != r.RoleID {
				continue
			}
			opts := &out[i].Options
			if n := len(*opts); n > 0 && (*opts)[n-1].Option == g.Option {
				(*opts)[n-1].GroupIDs = append((*opts)[n-1].GroupIDs, g.GroupID)
				continue
			}
			*opts = append(*opts, RouteOption{Option: g.Option, GroupIDs: []string{g.GroupID}})
		}
	}
	return out, nil
}

func (d *StaffGroupDB) SetRoute(ctx context.Context, cycleID, roleID, questionID string, options []RouteOption) error {
	return d.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.Where("role_id = ?", roleID).Delete(&models.OpeningRouteGroup{}).Error; err != nil {
			return err
		}
		if err := tx.Where("role_id = ?", roleID).Delete(&models.OpeningRoute{}).Error; err != nil {
			return err
		}
		if questionID == "" {
			return nil
		}
		route := models.OpeningRoute{RoleID: roleID, CycleID: cycleID, QuestionID: questionID}
		if err := tx.Select("role_id", "cycle_id", "question_id").Create(&route).Error; err != nil {
			return err
		}
		var rows []models.OpeningRouteGroup
		for _, o := range options {
			for _, g := range o.GroupIDs {
				rows = append(rows, models.OpeningRouteGroup{RoleID: roleID, Option: o.Option, GroupID: g})
			}
		}
		if len(rows) == 0 {
			return nil
		}
		return tx.Select("role_id", "option", "group_id").Create(&rows).Error
	})
}

func (s *staffGroupService) listRoutes(ctx context.Context, in *utils.CycleScopedInput) (*OpeningRoutesOutput, error) {
	if err := s.manage(ctx, in.ID); err != nil {
		return nil, err
	}
	routes, err := s.groups.ListRoutes(ctx, in.ID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	o, err := staffing.LoadOpenings(s.db.WithContext(ctx), in.ID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	apps := make([]RoutedApplication, 0, len(o.Routed))
	for id, r := range o.Routed {
		apps = append(apps, RoutedApplication{
			ApplicationID:      id,
			RoleID:             r.RoleID,
			Options:            r.Options,
			Reviewers:          o.EligibleFor(r.RoleID, id, models.KindReviewer),
			Interviewers:       o.EligibleFor(r.RoleID, id, models.KindInterviewer),
			RecordingReviewers: o.EligibleFor(r.RoleID, id, models.KindRecordingReviewer),
			InterviewOption:    r.Interview,
		})
	}
	slices.SortFunc(apps, func(a, b RoutedApplication) int { return strings.Compare(a.ApplicationID, b.ApplicationID) })
	return &OpeningRoutesOutput{Body: OpeningRoutes{Routes: routes, Applications: apps}}, nil
}

func (s *staffGroupService) setRoute(ctx context.Context, in *SetOpeningRouteInput) (*OpeningRouteOutput, error) {
	if err := s.manage(ctx, in.ID, "role id", in.RoleID); err != nil {
		return nil, err
	}
	if err := role.RequireCycleRole(ctx, s.roleDB, in.ID, in.RoleID); err != nil {
		return nil, err
	}
	questionID := strings.TrimSpace(in.Body.QuestionID)
	options, err := s.cleanRoute(ctx, in.ID, in.RoleID, questionID, in.Body.Options)
	if err != nil {
		return nil, err
	}
	// Routing narrows both reviews and interviews, so it stays editable while either team is.
	if err := s.workflow.RequireSetupEditable(ctx, in.ID, in.RoleID, workflow.SetupReviewTeam); err != nil {
		if err := s.workflow.RequireSetupEditable(ctx, in.ID, in.RoleID, workflow.SetupInterviewTeam); err != nil {
			return nil, err
		}
	}
	if err := s.groups.SetRoute(ctx, in.ID, in.RoleID, questionID, options); err != nil {
		return nil, utils.StoreErr(err)
	}
	return &OpeningRouteOutput{Body: OpeningRoute{RoleID: in.RoleID, QuestionID: questionID, Options: options}}, nil
}

// cleanRoute checks the question is a choice question on this opening's form and every option and group is real.
func (s *staffGroupService) cleanRoute(ctx context.Context, cycleID, roleID, questionID string, in []RouteOption) ([]RouteOption, error) {
	if questionID == "" {
		return []RouteOption{}, nil
	}
	if err := utils.RequireUUIDs("question id", questionID); err != nil {
		return nil, err
	}
	var q models.Question
	err := s.db.WithContext(ctx).Select("id", "question_type", "options").
		Where("id = ? AND cycle_id = ? AND (role_id IS NULL OR role_id = ?)", questionID, cycleID, roleID).Take(&q).Error
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, huma.Error422UnprocessableEntity("question_id must be a question on this opening's form")
		}
		return nil, utils.StoreErr(err)
	}
	switch q.QuestionType {
	case models.QuestionCheckbox, models.QuestionDropdown, models.QuestionMultipleChoice:
	default:
		return nil, huma.Error422UnprocessableEntity("routing needs a checkbox, dropdown or multiple-choice question")
	}
	var choices []string
	_ = json.Unmarshal(q.Options, &choices)
	out := []RouteOption{}
	var all []string
	for _, o := range in {
		if !slices.Contains(choices, o.Option) {
			return nil, huma.Error422UnprocessableEntity("\"" + o.Option + "\" isn't one of the question's options")
		}
		if slices.ContainsFunc(out, func(x RouteOption) bool { return x.Option == o.Option }) {
			return nil, huma.Error422UnprocessableEntity("\"" + o.Option + "\" is listed twice")
		}
		ids, err := utils.UUIDList("group_ids", o.GroupIDs)
		if err != nil {
			return nil, err
		}
		if len(ids) == 0 {
			continue
		}
		out = append(out, RouteOption{Option: o.Option, GroupIDs: ids})
		all = append(all, ids...)
	}
	ok, err := s.groups.InCycle(ctx, cycleID, uniq(all))
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	if !ok {
		return nil, huma.Error422UnprocessableEntity("group_ids must be groups in this cycle")
	}
	return out, nil
}

func uniq(ids []string) []string {
	out := slices.Clone(ids)
	slices.Sort(out)
	return slices.Compact(out)
}
