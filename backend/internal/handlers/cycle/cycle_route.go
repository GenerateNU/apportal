package cycle

import (
	"net/http"

	"github.com/danielgtaylor/huma/v2"
	"gorm.io/gorm"

	"github.com/GenerateNU/apportal/backend/internal/access"
	"github.com/GenerateNU/apportal/backend/internal/workflow"
)

func Route(api huma.API, db *gorm.DB) {
	cycleDB := NewCycleDB(db)

	registerCycle(api, &cycleService{access: access.NewChecker(db), cycleDB: cycleDB, workflow: workflow.NewService(db)})
}

func registerCycle(api huma.API, s *cycleService) {
	huma.Register(api, huma.Operation{
		OperationID: "list-cycles",
		Method:      http.MethodGet,
		Path:        "/cycles",
		Summary:     "List cycles",
		Description: "Admins see every cycle; others see open cycles, ones they applied to, and ones they staff. Optional ?status= filters to one status (draft, open, closed, archived); ?branch_id= to one branch.",
		Tags:        []string{"Cycles"},
	}, s.list)

	huma.Register(api, huma.Operation{
		OperationID: "get-cycle",
		Method:      http.MethodGet,
		Path:        "/cycles/{id}",
		Summary:     "Get a cycle",
		Tags:        []string{"Cycles"},
		Errors:      []int{http.StatusNotFound},
	}, s.get)

	huma.Register(api, huma.Operation{
		OperationID: "cycle-template-summaries",
		Method:      http.MethodGet,
		Path:        "/cycles/template-summaries",
		Summary:     "Per-role template summaries for several cycles",
		Description: "The template summary of each requested cycle the caller can review, in one call. Cycles the caller can't review are left out.",
		Tags:        []string{"Cycles"},
	}, s.templateSummaries)

	huma.Register(api, huma.Operation{
		OperationID: "cycle-template-summary",
		Method:      http.MethodGet,
		Path:        "/cycles/{id}/template-summary",
		Summary:     "Per-role template counts for a cycle",
		Description: "One entry per role of the cycle: question count (role-specific plus global), code challenge count, and submitted application count — plus the form title and whether applications are open.",
		Tags:        []string{"Cycles"},
	}, s.templateSummary)

	huma.Register(api, huma.Operation{
		OperationID:   "create-cycle",
		Method:        http.MethodPost,
		Path:          "/cycles",
		Summary:       "Create a cycle",
		Description:   "Admin only. Starts with a copy of the roles and staff of the branch's latest cycle of the same application type.",
		Tags:          []string{"Cycles"},
		DefaultStatus: http.StatusCreated,
		Errors:        []int{http.StatusUnauthorized, http.StatusForbidden},
	}, s.create)

	huma.Register(api, huma.Operation{
		OperationID: "update-cycle",
		Method:      http.MethodPatch,
		Path:        "/cycles/{id}",
		Summary:     "Update a cycle",
		Description: "Admin only.",
		Tags:        []string{"Cycles"},
		Errors:      []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound},
	}, s.update)
}
