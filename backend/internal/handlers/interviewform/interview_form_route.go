package interviewform

import (
	"net/http"

	"github.com/danielgtaylor/huma/v2"
	"gorm.io/gorm"

	"github.com/GenerateNU/apportal/backend/internal/access"
	"github.com/GenerateNU/apportal/backend/internal/handlers/role"
	"github.com/GenerateNU/apportal/backend/internal/workflow"
)

func Route(api huma.API, db *gorm.DB) {
	s := &interviewFormService{
		access:   access.NewChecker(db),
		formDB:   NewInterviewFormDB(db),
		roleDB:   role.NewRoleDB(db),
		workflow: workflow.NewService(db),
	}
	tags := []string{"Interview forms"}
	chief := []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound}

	huma.Register(api, huma.Operation{
		OperationID: "get-interview-form",
		Method:      http.MethodGet,
		Path:        "/cycles/{id}/interview-form",
		Summary:     "Get a cycle's interview form sections and questions",
		Description: "Reviewer only. Optional ?role_id= narrows to one position's form.",
		Tags:        tags,
		Errors:      []int{http.StatusUnauthorized, http.StatusForbidden},
	}, s.get)

	huma.Register(api, huma.Operation{
		OperationID:   "create-interview-section",
		Method:        http.MethodPost,
		Path:          "/cycles/{id}/interview-sections",
		Summary:       "Create an interview form section",
		Description:   "Chief only.",
		Tags:          tags,
		DefaultStatus: http.StatusCreated,
		Errors:        chief,
	}, s.createSection)

	huma.Register(api, huma.Operation{
		OperationID: "update-interview-section",
		Method:      http.MethodPatch,
		Path:        "/interview-sections/{id}",
		Summary:     "Rename or reorder an interview form section",
		Description: "Chief only.",
		Tags:        tags,
		Errors:      chief,
	}, s.updateSection)

	huma.Register(api, huma.Operation{
		OperationID:   "delete-interview-section",
		Method:        http.MethodDelete,
		Path:          "/interview-sections/{id}",
		Summary:       "Delete an interview form section",
		Description:   "Chief only. Its questions move out of the section unless delete_questions is set.",
		Tags:          tags,
		DefaultStatus: http.StatusNoContent,
		Errors:        chief,
	}, s.deleteSection)

	huma.Register(api, huma.Operation{
		OperationID:   "create-interview-question",
		Method:        http.MethodPost,
		Path:          "/cycles/{id}/interview-questions",
		Summary:       "Create an interview form question",
		Description:   "Chief only.",
		Tags:          tags,
		DefaultStatus: http.StatusCreated,
		Errors:        chief,
	}, s.createQuestion)

	huma.Register(api, huma.Operation{
		OperationID: "update-interview-question",
		Method:      http.MethodPatch,
		Path:        "/interview-questions/{id}",
		Summary:     "Update an interview form question",
		Description: "Chief only.",
		Tags:        tags,
		Errors:      chief,
	}, s.updateQuestion)

	huma.Register(api, huma.Operation{
		OperationID:   "delete-interview-question",
		Method:        http.MethodDelete,
		Path:          "/interview-questions/{id}",
		Summary:       "Delete an interview form question",
		Description:   "Chief only.",
		Tags:          tags,
		DefaultStatus: http.StatusNoContent,
		Errors:        chief,
	}, s.deleteQuestion)
}
