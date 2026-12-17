package note

import (
	"context"

	"gorm.io/gorm"

	"github.com/GenerateNU/apportal/backend/internal/handlers/user"
	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/utils"
)

type NoteDB struct {
	db    *gorm.DB
	users *user.UserDB
}

func NewNoteDB(db *gorm.DB) *NoteDB {
	return &NoteDB{db: db, users: user.NewUserDB(db)}
}

func (n *NoteDB) List(ctx context.Context, applicationID string) ([]models.ApplicationNoteDetail, error) {
	var notes []models.ApplicationNote
	if err := n.db.WithContext(ctx).Where("application_id = ?", applicationID).
		Order("created_at").Order("id").Find(&notes).Error; err != nil {
		return nil, err
	}
	nuids := make([]string, len(notes))
	for i, x := range notes {
		nuids[i] = x.AuthorNUID
	}
	names, err := n.users.NamesByNUIDs(ctx, nuids)
	if err != nil {
		return nil, err
	}
	out := make([]models.ApplicationNoteDetail, len(notes))
	for i, x := range notes {
		out[i] = models.ApplicationNoteDetail{ApplicationNote: x, AuthorName: names[x.AuthorNUID]}
	}
	return out, nil
}

func (n *NoteDB) Create(ctx context.Context, applicationID, authorNUID, body string) (models.ApplicationNoteDetail, error) {
	note := models.ApplicationNote{ApplicationID: applicationID, AuthorNUID: authorNUID, Body: body}
	if err := utils.Insert(n.db.WithContext(ctx), &note, "application_id", "author_nuid", "body"); err != nil {
		return models.ApplicationNoteDetail{}, err
	}
	return n.withName(ctx, note)
}

func (n *NoteDB) Update(ctx context.Context, applicationID, noteID, authorNUID, body string) (models.ApplicationNoteDetail, error) {
	note, err := utils.UpdateReturning[models.ApplicationNote](n.db.WithContext(ctx),
		map[string]any{"body": body, "updated_at": gorm.Expr("NOW()")},
		"id = ? AND application_id = ? AND author_nuid = ?", noteID, applicationID, authorNUID)
	if err != nil {
		return models.ApplicationNoteDetail{}, err
	}
	return n.withName(ctx, note)
}

// Delete removes a note; an empty authorNUID lets anyone's go.
func (n *NoteDB) Delete(ctx context.Context, applicationID, noteID, authorNUID string) error {
	q := n.db.WithContext(ctx).Where("id = ? AND application_id = ?", noteID, applicationID)
	if authorNUID != "" {
		q = q.Where("author_nuid = ?", authorNUID)
	}
	res := q.Delete(&models.ApplicationNote{})
	if res.Error == nil && res.RowsAffected == 0 {
		return utils.ErrNotFound
	}
	return res.Error
}

func (n *NoteDB) withName(ctx context.Context, note models.ApplicationNote) (models.ApplicationNoteDetail, error) {
	names, err := n.users.NamesByNUIDs(ctx, []string{note.AuthorNUID})
	return models.ApplicationNoteDetail{ApplicationNote: note, AuthorName: names[note.AuthorNUID]}, err
}
