package candidateview

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"strings"

	"github.com/danielgtaylor/huma/v2"
	"gorm.io/gorm"

	"github.com/GenerateNU/apportal/backend/internal/access"
	"github.com/GenerateNU/apportal/backend/internal/handlers/role"
	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/utils"
)

const maxConfigBytes = 16 << 10

type ViewOutput struct {
	Body models.CandidateView
}

type ViewsOutput struct {
	Body []models.CandidateView
}

type ListInput struct {
	ID     string `path:"id" doc:"Cycle ID"`
	RoleID string `query:"role_id" doc:"The position whose views to list"`
}

type CreateInput struct {
	ID   string `path:"id" doc:"Cycle ID"`
	Body struct {
		RoleID       string          `json:"role_id"`
		Name         string          `json:"name"`
		Config       json.RawMessage `json:"config"`
		DisplayOrder int             `json:"display_order,omitempty"`
	}
}

type UpdateInput struct {
	ID   string `path:"id" doc:"Candidate view ID"`
	Body struct {
		Name         *string         `json:"name,omitempty"`
		Config       json.RawMessage `json:"config,omitempty"`
		DisplayOrder *int            `json:"display_order,omitempty"`
	}
}

type service struct {
	access *access.Checker
	db     *gorm.DB
	roleDB *role.RoleDB
}

func Route(api huma.API, db *gorm.DB) {
	s := &service{access: access.NewChecker(db), db: db, roleDB: role.NewRoleDB(db)}
	tags := []string{"Candidate views"}
	chief := []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusUnprocessableEntity}

	huma.Register(api, huma.Operation{
		OperationID: "list-candidate-views",
		Method:      http.MethodGet,
		Path:        "/cycles/{id}/candidate-views",
		Summary:     "List a position's saved candidate views",
		Description: "Reviewer only. Everyone reviewing the cycle sees every view.",
		Tags:        tags,
		Errors:      []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusUnprocessableEntity},
	}, s.list)

	huma.Register(api, huma.Operation{
		OperationID:   "create-candidate-view",
		Method:        http.MethodPost,
		Path:          "/cycles/{id}/candidate-views",
		Summary:       "Save a candidate view",
		Description:   "Chief only.",
		Tags:          tags,
		DefaultStatus: http.StatusCreated,
		Errors:        chief,
	}, s.create)

	huma.Register(api, huma.Operation{
		OperationID: "update-candidate-view",
		Method:      http.MethodPatch,
		Path:        "/candidate-views/{id}",
		Summary:     "Update a candidate view",
		Description: "Chief only.",
		Tags:        tags,
		Errors:      chief,
	}, s.update)

	huma.Register(api, huma.Operation{
		OperationID:   "delete-candidate-view",
		Method:        http.MethodDelete,
		Path:          "/candidate-views/{id}",
		Summary:       "Delete a candidate view",
		Description:   "Chief only.",
		Tags:          tags,
		DefaultStatus: http.StatusNoContent,
		Errors:        chief,
	}, s.delete)
}

func validConfig(raw json.RawMessage) error {
	if len(raw) > maxConfigBytes {
		return huma.Error422UnprocessableEntity("config is too large")
	}
	var obj map[string]json.RawMessage
	if !bytes.HasPrefix(bytes.TrimSpace(raw), []byte("{")) || json.Unmarshal(raw, &obj) != nil {
		return huma.Error422UnprocessableEntity("config must be a JSON object")
	}
	return nil
}

func cleanName(name string) (string, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		return "", huma.Error422UnprocessableEntity("name is required")
	}
	return name, nil
}

func (s *service) list(ctx context.Context, in *ListInput) (*ViewsOutput, error) {
	if err := s.access.CanCycle(ctx, access.ReviewCycle, in.ID); err != nil {
		return nil, err
	}
	if err := role.ParseRoleID(in.RoleID); err != nil {
		return nil, err
	}
	q := s.db.WithContext(ctx).Where("cycle_id = ? AND role_id = ?", in.ID, in.RoleID)
	views := []models.CandidateView{}
	if err := q.Order("display_order").Order("created_at").Find(&views).Error; err != nil {
		return nil, utils.StoreErr(err)
	}
	return &ViewsOutput{Body: views}, nil
}

func (s *service) create(ctx context.Context, in *CreateInput) (*ViewOutput, error) {
	if err := s.access.CanCycle(ctx, access.ManageCycle, in.ID); err != nil {
		return nil, err
	}
	name, err := cleanName(in.Body.Name)
	if err != nil {
		return nil, err
	}
	if err := validConfig(in.Body.Config); err != nil {
		return nil, err
	}
	if err := role.RequireCycleRole(ctx, s.roleDB, in.ID, in.Body.RoleID); err != nil {
		return nil, err
	}
	view := models.CandidateView{
		CycleID:      in.ID,
		RoleID:       in.Body.RoleID,
		Name:         name,
		Config:       in.Body.Config,
		DisplayOrder: in.Body.DisplayOrder,
		CreatedBy:    utils.CurrentActor(ctx).NUID,
	}
	err = utils.Insert(s.db.WithContext(ctx), &view, "cycle_id", "role_id", "name", "config", "display_order", "created_by")
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	return &ViewOutput{Body: view}, nil
}

func (s *service) update(ctx context.Context, in *UpdateInput) (*ViewOutput, error) {
	if err := s.access.CanCycleOf(ctx, access.ManageCycle, "candidate_views", in.ID); err != nil {
		return nil, err
	}
	updates := map[string]any{}
	if in.Body.Name != nil {
		name, err := cleanName(*in.Body.Name)
		if err != nil {
			return nil, err
		}
		updates["name"] = name
	}
	if len(in.Body.Config) > 0 {
		if err := validConfig(in.Body.Config); err != nil {
			return nil, err
		}
		updates["config"] = models.JSONValue(in.Body.Config)
	}
	utils.SetIf(updates, "display_order", in.Body.DisplayOrder)
	if len(updates) > 0 {
		updates["updated_at"] = gorm.Expr("NOW()")
	}
	view, err := utils.UpdateReturning[models.CandidateView](s.db.WithContext(ctx), updates, "id = ?", in.ID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	return &ViewOutput{Body: view}, nil
}

func (s *service) delete(ctx context.Context, in *utils.IDInput) (*struct{}, error) {
	if err := s.access.CanCycleOf(ctx, access.ManageCycle, "candidate_views", in.ID); err != nil {
		return nil, err
	}
	res := s.db.WithContext(ctx).Where("id = ?", in.ID).Delete(&models.CandidateView{})
	if res.Error != nil {
		return nil, utils.StoreErr(res.Error)
	}
	if res.RowsAffected == 0 {
		return nil, huma.Error404NotFound("not found")
	}
	return nil, nil
}
