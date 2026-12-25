package answer

import (
	"net/http"

	"github.com/danielgtaylor/huma/v2"
)

func registerVersion(api huma.API, s *versionService) {
	huma.Register(api, huma.Operation{
		OperationID: "admin-edit-answer",
		Method:      http.MethodPut,
		Path:        "/applications/{id}/answers/{questionId}",
		Summary:     "Edit a submitted answer as an admin",
		Description: "Admin-only, and only after the application is submitted. Every edit is saved to the answer's version history. A replaced file is deleted from storage.",
		Tags:        []string{"Answers"},
		Errors:      []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusUnprocessableEntity},
	}, s.edit)
}
