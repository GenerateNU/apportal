package note

import (
	"context"
	"strings"

	"github.com/danielgtaylor/huma/v2"

	"github.com/GenerateNU/apportal/backend/internal/access"
	"github.com/GenerateNU/apportal/backend/internal/utils"
)

type noteService struct {
	access *access.Checker
	noteDB *NoteDB
}

func (s *noteService) list(ctx context.Context, in *utils.ApplicationScopedInput) (*NotesOutput, error) {
	if err := s.access.CanApplication(ctx, access.ReviewApplication, in.ID); err != nil {
		return nil, err
	}
	items, err := s.noteDB.List(ctx, in.ID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	return &NotesOutput{Body: items}, nil
}

func (s *noteService) create(ctx context.Context, in *CreateNoteInput) (*NoteOutput, error) {
	body, err := cleanBody(in.Body.Body)
	if err != nil {
		return nil, err
	}
	if err := s.access.CanApplication(ctx, access.ReviewApplication, in.ID); err != nil {
		return nil, err
	}
	note, err := s.noteDB.Create(ctx, in.ID, utils.CurrentActor(ctx).NUID, body)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	return &NoteOutput{Body: note}, nil
}

func (s *noteService) update(ctx context.Context, in *UpdateNoteInput) (*NoteOutput, error) {
	body, err := cleanBody(in.Body.Body)
	if err != nil {
		return nil, err
	}
	if err := utils.RequireUUIDs("note id", in.NoteID); err != nil {
		return nil, err
	}
	if err := s.access.CanApplication(ctx, access.ReviewApplication, in.ID); err != nil {
		return nil, err
	}
	note, err := s.noteDB.Update(ctx, in.ID, in.NoteID, utils.CurrentActor(ctx).NUID, body)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	return &NoteOutput{Body: note}, nil
}

// Authors delete their own notes; chiefs can delete anyone's.
func (s *noteService) delete(ctx context.Context, in *NoteIDInput) (*struct{}, error) {
	if err := utils.RequireUUIDs("note id", in.NoteID); err != nil {
		return nil, err
	}
	app, err := s.access.Application(ctx, in.ID)
	if err != nil {
		return nil, err
	}
	if err := app.Can(access.ReviewApplication); err != nil {
		return nil, err
	}
	author := utils.CurrentActor(ctx).NUID
	if app.Allows(access.ManageApplication) {
		author = ""
	}
	if err := s.noteDB.Delete(ctx, in.ID, in.NoteID, author); err != nil {
		return nil, utils.StoreErr(err)
	}
	return nil, nil
}

func cleanBody(raw string) (string, error) {
	body := strings.TrimSpace(raw)
	if body == "" || len([]rune(body)) > 500 {
		return "", huma.Error422UnprocessableEntity("a note is 1 to 500 characters")
	}
	return body, nil
}
