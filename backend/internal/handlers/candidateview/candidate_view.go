package candidateview

import (
	"context"
	"encoding/json"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/danielgtaylor/huma/v2"
	"gorm.io/gorm"

	"github.com/GenerateNU/apportal/backend/internal/access"
	"github.com/GenerateNU/apportal/backend/internal/handlers/application"
	"github.com/GenerateNU/apportal/backend/internal/handlers/role"
	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/utils"
)

const maxConfigBytes = 16 << 10

type View struct {
	ID           string    `json:"id"`
	CycleID      string    `json:"cycle_id"`
	RoleID       string    `json:"role_id"`
	Name         string    `json:"name"`
	Config       Config    `json:"config"`
	DisplayOrder int       `json:"display_order"`
	CreatedBy    string    `json:"created_by"`
	CreatedAt    time.Time `json:"created_at"`
	UpdatedAt    time.Time `json:"updated_at"`
}

type ViewOutput struct {
	Body View
}

type ViewsOutput struct {
	Body []View
}

type ColumnsOutput struct {
	Body []application.ColumnOption
}

type ListInput struct {
	ID     string `path:"id" doc:"Cycle ID"`
	RoleID string `query:"role_id" doc:"The position whose views to list"`
}

type CreateInput struct {
	ID   string `path:"id" doc:"Cycle ID"`
	Body struct {
		RoleID       string `json:"role_id"`
		Name         string `json:"name"`
		Config       Config `json:"config"`
		DisplayOrder int    `json:"display_order,omitempty"`
	}
}

type UpdateInput struct {
	ID   string `path:"id" doc:"Candidate view ID"`
	Body struct {
		Name         *string `json:"name,omitempty"`
		Config       *Config `json:"config,omitempty"`
		DisplayOrder *int    `json:"display_order,omitempty"`
	}
}

type service struct {
	access *access.Checker
	apps   *application.ApplicationDB
	db     *gorm.DB
	roleDB *role.RoleDB
}

func Route(api huma.API, db *gorm.DB) {
	s := newService(db)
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
		OperationID: "list-candidate-view-columns",
		Method:      http.MethodGet,
		Path:        "/cycles/{id}/candidate-view-columns",
		Summary:     "List the columns a position's candidate views can use",
		Description: "Reviewer only. Every key here can go in a view's columns or sort; groupable ones can be a kanban view's group_by.",
		Tags:        tags,
		Errors:      []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusUnprocessableEntity},
	}, s.columns)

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

func newService(db *gorm.DB) *service {
	return &service{access: access.NewChecker(db), apps: application.NewApplicationDB(db), db: db, roleDB: role.NewRoleDB(db)}
}

func (s *service) encodeConfig(ctx context.Context, cycleID, roleID string, c Config) (json.RawMessage, error) {
	if err := c.checkShape(); err != nil {
		return nil, err
	}
	q, err := c.listQuery()
	if err != nil {
		return nil, err
	}
	if err := s.apps.CheckCycleListQuery(ctx, cycleID, q); err != nil {
		return nil, utils.StoreErr(err)
	}
	options, err := s.apps.ColumnOptions(ctx, cycleID, roleID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	if err := c.checkColumns(options); err != nil {
		return nil, err
	}
	raw, err := json.Marshal(c)
	if err != nil {
		return nil, err
	}
	if len(raw) > maxConfigBytes {
		return nil, huma.Error422UnprocessableEntity("config is too large")
	}
	return raw, nil
}

func toView(v models.CandidateView) View {
	var c Config
	_ = json.Unmarshal(v.Config, &c)
	return View{
		ID: v.ID, CycleID: v.CycleID, RoleID: v.RoleID, Name: v.Name, Config: c,
		DisplayOrder: v.DisplayOrder, CreatedBy: v.CreatedBy, CreatedAt: v.CreatedAt, UpdatedAt: v.UpdatedAt,
	}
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
	rows := []models.CandidateView{}
	if err := q.Order("display_order").Order("created_at").Find(&rows).Error; err != nil {
		return nil, utils.StoreErr(err)
	}
	views := make([]View, len(rows))
	for i, r := range rows {
		views[i] = toView(r)
	}
	return &ViewsOutput{Body: views}, nil
}

func (s *service) columns(ctx context.Context, in *ListInput) (*ColumnsOutput, error) {
	cycle, err := s.access.Cycle(ctx, in.ID)
	if err != nil {
		return nil, err
	}
	if err := cycle.Can(access.ReviewCycle); err != nil {
		return nil, err
	}
	if err := role.RequireCycleRole(ctx, s.roleDB, in.ID, in.RoleID); err != nil {
		return nil, err
	}
	options, err := s.apps.ColumnOptions(ctx, in.ID, in.RoleID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	readable, err := s.access.ReadablePreferenceLists(ctx, cycle, in.ID)
	if err != nil {
		return nil, err
	}
	options = slices.DeleteFunc(options, func(o application.ColumnOption) bool {
		return application.LockedColumn(application.ListColumn{Kind: o.Kind, Ref: strings.TrimPrefix(o.Key, string(o.Kind)+":")}, readable)
	})
	return &ColumnsOutput{Body: options}, nil
}

func (s *service) create(ctx context.Context, in *CreateInput) (*ViewOutput, error) {
	if err := s.access.CanCycle(ctx, access.ManageCycle, in.ID); err != nil {
		return nil, err
	}
	name, err := cleanName(in.Body.Name)
	if err != nil {
		return nil, err
	}
	if err := role.RequireCycleRole(ctx, s.roleDB, in.ID, in.Body.RoleID); err != nil {
		return nil, err
	}
	config, err := s.encodeConfig(ctx, in.ID, in.Body.RoleID, in.Body.Config)
	if err != nil {
		return nil, err
	}
	view := models.CandidateView{
		CycleID:      in.ID,
		RoleID:       in.Body.RoleID,
		Name:         name,
		Config:       config,
		DisplayOrder: in.Body.DisplayOrder,
		CreatedBy:    utils.CurrentActor(ctx).NUID,
	}
	err = utils.Insert(s.db.WithContext(ctx), &view, "cycle_id", "role_id", "name", "config", "display_order", "created_by")
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	return &ViewOutput{Body: toView(view)}, nil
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
	if in.Body.Config != nil {
		var current models.CandidateView
		if err := s.db.WithContext(ctx).Select("cycle_id, role_id").Where("id = ?", in.ID).Take(&current).Error; err != nil {
			return nil, utils.StoreErr(err)
		}
		config, err := s.encodeConfig(ctx, current.CycleID, current.RoleID, *in.Body.Config)
		if err != nil {
			return nil, err
		}
		updates["config"] = models.JSONValue(config)
	}
	utils.SetIf(updates, "display_order", in.Body.DisplayOrder)
	if len(updates) > 0 {
		updates["updated_at"] = gorm.Expr("NOW()")
	}
	view, err := utils.UpdateReturning[models.CandidateView](s.db.WithContext(ctx), updates, "id = ?", in.ID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	return &ViewOutput{Body: toView(view)}, nil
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
