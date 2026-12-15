package note

import "github.com/GenerateNU/apportal/backend/internal/models"

type NoteOutput struct {
	Body models.ApplicationNoteDetail
}

type NotesOutput struct {
	Body []models.ApplicationNoteDetail
}

type CreateNoteInput struct {
	ID   string `path:"id" doc:"Application ID"`
	Body struct {
		Body string `json:"body" minLength:"1" maxLength:"500"`
	}
}

type UpdateNoteInput struct {
	ID     string `path:"id" doc:"Application ID"`
	NoteID string `path:"noteId" doc:"Note ID"`
	Body   struct {
		Body string `json:"body" minLength:"1" maxLength:"500"`
	}
}

type NoteIDInput struct {
	ID     string `path:"id" doc:"Application ID"`
	NoteID string `path:"noteId" doc:"Note ID"`
}
