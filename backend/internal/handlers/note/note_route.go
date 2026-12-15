package note

import (
	"net/http"

	"github.com/danielgtaylor/huma/v2"
	"gorm.io/gorm"

	"github.com/GenerateNU/apportal/backend/internal/access"
)

func Route(api huma.API, db *gorm.DB) {
	s := &noteService{access: access.NewChecker(db), noteDB: NewNoteDB(db)}
	tags := []string{"Application notes"}

	huma.Register(api, huma.Operation{
		OperationID: "list-application-notes",
		Method:      http.MethodGet,
		Path:        "/applications/{id}/notes",
		Summary:     "List an application's notes",
		Description: "Any staff on the cycle.",
		Tags:        tags,
		Errors:      []int{http.StatusUnauthorized, http.StatusForbidden},
	}, s.list)

	huma.Register(api, huma.Operation{
		OperationID:   "create-application-note",
		Method:        http.MethodPost,
		Path:          "/applications/{id}/notes",
		Summary:       "Leave a note on an application",
		Description:   "Any staff on the cycle, at any stage. Up to 500 characters.",
		Tags:          tags,
		DefaultStatus: http.StatusCreated,
		Errors:        []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusUnprocessableEntity},
	}, s.create)

	huma.Register(api, huma.Operation{
		OperationID: "update-application-note",
		Method:      http.MethodPut,
		Path:        "/applications/{id}/notes/{noteId}",
		Summary:     "Edit your note",
		Description: "Only the note's author.",
		Tags:        tags,
		Errors:      []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusUnprocessableEntity},
	}, s.update)

	huma.Register(api, huma.Operation{
		OperationID:   "delete-application-note",
		Method:        http.MethodDelete,
		Path:          "/applications/{id}/notes/{noteId}",
		Summary:       "Delete a note",
		Description:   "The note's author, or a chief.",
		Tags:          tags,
		DefaultStatus: http.StatusNoContent,
		Errors:        []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusUnprocessableEntity},
	}, s.delete)
}
