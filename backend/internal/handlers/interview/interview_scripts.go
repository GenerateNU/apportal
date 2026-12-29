package interview

import (
	"context"
	"errors"
	"net/http"
	"strings"

	"github.com/danielgtaylor/huma/v2"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	"github.com/GenerateNU/apportal/backend/internal/access"
	"github.com/GenerateNU/apportal/backend/internal/handlers/role"
	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/staffing"
	"github.com/GenerateNU/apportal/backend/internal/utils"
	"github.com/GenerateNU/apportal/backend/internal/workflow"
)

func registerInterviewScripts(api huma.API, s *interviewScriptService) {
	huma.Register(api, huma.Operation{
		OperationID: "list-interview-scripts",
		Method:      http.MethodGet,
		Path:        "/cycles/{id}/interview-scripts",
		Summary:     "List an opening's interview scripts",
		Description: "Reviewer only. The main script (no name) first, then named ones that chiefs assign per interview.",
		Tags:        []string{"Interview script"},
		Errors:      []int{http.StatusUnauthorized, http.StatusUnprocessableEntity},
	}, s.list)

	huma.Register(api, huma.Operation{
		OperationID:   "create-interview-script",
		Method:        http.MethodPost,
		Path:          "/cycles/{id}/interview-scripts",
		Summary:       "Add a named interview script to an opening",
		Description:   "Chief only. Starts as a copy of the main script, or of copy_from.",
		Tags:          []string{"Interview script"},
		DefaultStatus: http.StatusCreated,
		Errors:        []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusConflict, http.StatusUnprocessableEntity},
	}, s.create)

	huma.Register(api, huma.Operation{
		OperationID: "get-interview-script-by-id",
		Method:      http.MethodGet,
		Path:        "/interview-scripts/{id}",
		Summary:     "Get an interview script",
		Tags:        []string{"Interview script"},
		Errors:      []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound},
	}, s.getByID)

	huma.Register(api, huma.Operation{
		OperationID: "update-interview-script-by-id",
		Method:      http.MethodPut,
		Path:        "/interview-scripts/{id}",
		Summary:     "Replace an interview script",
		Description: "Chief only.",
		Tags:        []string{"Interview script"},
		Errors:      []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusConflict, http.StatusUnprocessableEntity},
	}, s.updateByID)

	huma.Register(api, huma.Operation{
		OperationID:   "delete-interview-script",
		Method:        http.MethodDelete,
		Path:          "/interview-scripts/{id}",
		Summary:       "Delete a named interview script",
		Description:   "Chief only. Interviews using it go back to the main script; the main script can't be deleted.",
		Tags:          []string{"Interview script"},
		DefaultStatus: http.StatusNoContent,
		Errors:        []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusConflict},
	}, s.delete)

	huma.Register(api, huma.Operation{
		OperationID: "set-interview-script",
		Method:      http.MethodPut,
		Path:        "/applications/{id}/interview-script",
		Summary:     "Choose the script for one of an applicant's interviews",
		Description: "Chief only.",
		Tags:        []string{"Interview script"},
		Errors:      []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusUnprocessableEntity},
	}, s.setForInterview)
}

func (s *interviewScriptService) list(ctx context.Context, in *ListScriptsInput) (*ListScriptsOutput, error) {
	if _, err := s.get(ctx, &GetInterviewScriptInput{ID: in.ID, RoleID: in.RoleID}); err != nil {
		return nil, err
	}
	out := []ScriptSummary{}
	err := s.interviewDB.db.WithContext(ctx).Model(&models.InterviewScript{}).Select("id", "role_id", "name").
		Where("cycle_id = ? AND role_id = ?", in.ID, in.RoleID).Order("name").Scan(&out).Error
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	return &ListScriptsOutput{Body: out}, nil
}

var errScriptName = huma.Error409Conflict("this opening already has a script with that name")

func (s *interviewScriptService) create(ctx context.Context, in *CreateScriptInput) (*InterviewScriptOutput, error) {
	if err := role.RequireCycleRole(ctx, s.roleDB, in.ID, in.RoleID); err != nil {
		return nil, err
	}
	if err := s.access.CanCycle(ctx, access.ManageCycle, in.ID); err != nil {
		return nil, err
	}
	if err := s.workflow.RequireSetupEditable(ctx, in.ID, in.RoleID, workflow.SetupInterviewScript); err != nil {
		return nil, err
	}
	name := strings.TrimSpace(in.Body.Name)
	if name == "" {
		return nil, huma.Error422UnprocessableEntity("name is required")
	}
	base, err := s.interviewDB.GetOrCreateInterviewScript(ctx, in.ID, in.RoleID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	db := s.interviewDB.db.WithContext(ctx)
	if in.Body.CopyFrom != nil {
		if err := utils.RequireUUIDs("copy_from", *in.Body.CopyFrom); err != nil {
			return nil, err
		}
		base = models.InterviewScript{}
		if err := db.Where("id = ? AND cycle_id = ? AND role_id = ?", *in.Body.CopyFrom, in.ID, in.RoleID).Take(&base).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return nil, huma.Error422UnprocessableEntity("copy_from isn't a script of this opening")
			}
			return nil, utils.StoreErr(err)
		}
	}
	actor := utils.CurrentActor(ctx).NUID
	script := base
	script.ID, script.Name, script.UpdatedBy = "", name, &actor
	res := db.Omit("id", "created_at", "updated_at").Clauses(clause.OnConflict{DoNothing: true}, clause.Returning{}).Create(&script)
	if res.Error != nil {
		return nil, utils.StoreErr(res.Error)
	}
	if res.RowsAffected == 0 {
		return nil, errScriptName
	}
	return &InterviewScriptOutput{Body: script}, nil
}

func (s *interviewScriptService) script(ctx context.Context, id string) (models.InterviewScript, error) {
	if err := utils.RequireUUIDs("script id", id); err != nil {
		return models.InterviewScript{}, err
	}
	var script models.InterviewScript
	if err := s.interviewDB.db.WithContext(ctx).Where("id = ?", id).Take(&script).Error; err != nil {
		return script, utils.StoreErr(utils.DBErr(err))
	}
	return script, nil
}

func (s *interviewScriptService) getByID(ctx context.Context, in *ScriptIDInput) (*InterviewScriptOutput, error) {
	script, err := s.script(ctx, in.ID)
	if err != nil {
		return nil, err
	}
	if err := s.access.CanCycle(ctx, access.ReviewCycle, script.CycleID); err != nil {
		return nil, err
	}
	if err := s.workflow.RequireSetupVisible(ctx, script.CycleID, workflow.SetupInterviewScript); err != nil {
		return nil, err
	}
	return &InterviewScriptOutput{Body: script}, nil
}

func (s *interviewScriptService) manageScript(ctx context.Context, id string) (models.InterviewScript, error) {
	script, err := s.script(ctx, id)
	if err != nil {
		return script, err
	}
	if err := s.access.CanCycle(ctx, access.ManageCycle, script.CycleID); err != nil {
		return script, err
	}
	return script, s.workflow.RequireSetupEditable(ctx, script.CycleID, script.RoleID, workflow.SetupInterviewScript)
}

func (s *interviewScriptService) updateByID(ctx context.Context, in *UpdateScriptInput) (*InterviewScriptOutput, error) {
	script, err := s.manageScript(ctx, in.ID)
	if err != nil {
		return nil, err
	}
	upd, err := scriptUpdate(ctx, in.Body.ScriptBody)
	if err != nil {
		return nil, err
	}
	if in.Body.Name != nil {
		name := strings.TrimSpace(*in.Body.Name)
		if (script.Name == "") != (name == "") {
			return nil, huma.Error422UnprocessableEntity("only named scripts can be renamed, and they need a name")
		}
		upd.Name = &name
	}
	out, err := s.interviewDB.UpdateInterviewScript(ctx, upd, "id = ?", script.ID)
	if errors.Is(err, utils.ErrConflict) {
		return nil, errScriptName
	}
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	return &InterviewScriptOutput{Body: out}, nil
}

func (s *interviewScriptService) delete(ctx context.Context, in *ScriptIDInput) (*struct{}, error) {
	script, err := s.manageScript(ctx, in.ID)
	if err != nil {
		return nil, err
	}
	if script.Name == "" {
		return nil, huma.Error409Conflict("the opening's main script can't be deleted")
	}
	if err := s.interviewDB.db.WithContext(ctx).Delete(&models.InterviewScript{}, "id = ?", script.ID).Error; err != nil {
		return nil, utils.StoreErr(err)
	}
	return nil, nil
}

func (s *interviewScriptService) setForInterview(ctx context.Context, in *SetInterviewScriptInput) (*SetInterviewScriptOutput, error) {
	if err := utils.RequireUUIDs("application id", in.ID); err != nil {
		return nil, err
	}
	if err := s.access.CanApplication(ctx, access.ManageApplication, in.ID); err != nil {
		return nil, err
	}
	out := &SetInterviewScriptOutput{}
	err := s.interviewDB.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var app models.Application
		if err := tx.Select("id", "cycle_id", "role_id").Where("id = ?", in.ID).Take(&app).Error; err != nil {
			return utils.DBErr(err)
		}
		if in.Body.ScriptID != nil {
			if err := utils.RequireUUIDs("script_id", *in.Body.ScriptID); err != nil {
				return err
			}
			var n int64
			if err := tx.Model(&models.InterviewScript{}).
				Where("id = ? AND cycle_id = ? AND role_id = ?", *in.Body.ScriptID, app.CycleID, app.RoleID).Count(&n).Error; err != nil {
				return err
			}
			if n == 0 {
				return huma.Error422UnprocessableEntity("script_id isn't a script of this applicant's opening")
			}
		}
		option, err := staffing.InterviewOptionFor(tx, in.ID, in.Body.RouteOption)
		if err != nil {
			return err
		}
		row := models.Interview{ApplicationID: in.ID, RouteOption: option, ScriptID: in.Body.ScriptID}
		out.Body.RouteOption, out.Body.ScriptID = option, in.Body.ScriptID
		return tx.Select("application_id", "route_option", "script_id").Clauses(clause.OnConflict{
			Columns:   []clause.Column{{Name: "application_id"}, {Name: "route_option"}},
			DoUpdates: clause.Assignments(map[string]any{"script_id": in.Body.ScriptID, "updated_at": gorm.Expr("now()")}),
		}).Create(&row).Error
	})
	if err != nil {
		return nil, staffing.HTTPError(err)
	}
	return out, nil
}
