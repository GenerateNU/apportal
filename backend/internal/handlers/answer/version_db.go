package answer

import (
	"context"
	"errors"

	"github.com/danielgtaylor/huma/v2"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/utils"
)

func (a *AnswerDB) EditAnswerAsAdmin(ctx context.Context, applicationID string, in AnswerInput, editorNUID string) (replacedFile string, err error) {
	err = a.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var app models.Application
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("id = ?", applicationID).Take(&app).Error; err != nil {
			return utils.DBErr(err)
		}
		if app.Stage == models.StageDraft {
			return huma.Error403Forbidden("answers can only be edited by an admin once the application is submitted")
		}

		var current models.WrittenAnswer
		found := true
		if err := tx.Where("application_id = ? AND question_id = ?", applicationID, in.QuestionID).Take(&current).Error; err != nil {
			if !errors.Is(err, gorm.ErrRecordNotFound) {
				return err
			}
			found = false
		}

		if found {
			var logged bool
			if err := tx.Raw("SELECT EXISTS (SELECT 1 FROM written_answer_versions WHERE application_id = ? AND question_id = ?)", applicationID, in.QuestionID).Scan(&logged).Error; err != nil {
				return err
			}
			if !logged {
				if err := tx.Create(&models.WrittenAnswerVersion{
					ApplicationID:  applicationID,
					QuestionID:     in.QuestionID,
					AnswerText:     current.AnswerText,
					AnswerOptions:  current.AnswerOptions,
					AnswerFilePath: current.AnswerFilePath,
					AnswerFileName: current.AnswerFileName,
					EditedByNUID:   app.UserNUID,
					CreatedAt:      current.SubmittedAt,
				}).Error; err != nil {
					return utils.DBErr(err)
				}
			}
		}

		if in.isEmpty() {
			if err := tx.Where("application_id = ? AND question_id = ?", applicationID, in.QuestionID).Delete(&models.WrittenAnswer{}).Error; err != nil {
				return err
			}
			in = AnswerInput{QuestionID: in.QuestionID}
		} else {
			err := tx.Select("application_id", "question_id", "answer_text", "answer_options", "answer_file_path", "answer_file_name").
				Clauses(clause.OnConflict{
					Columns:   []clause.Column{{Name: "application_id"}, {Name: "question_id"}},
					DoUpdates: clause.AssignmentColumns([]string{"answer_text", "answer_options", "answer_file_path", "answer_file_name"}),
				}).
				Create(&models.WrittenAnswer{
					ApplicationID:  applicationID,
					QuestionID:     in.QuestionID,
					AnswerText:     in.AnswerText,
					AnswerOptions:  in.AnswerOptions,
					AnswerFilePath: in.AnswerFilePath,
					AnswerFileName: in.AnswerFileName,
				}).Error
			if err != nil {
				return utils.DBErr(err)
			}
		}

		if err := tx.Create(&models.WrittenAnswerVersion{
			ApplicationID:  applicationID,
			QuestionID:     in.QuestionID,
			AnswerText:     in.AnswerText,
			AnswerOptions:  in.AnswerOptions,
			AnswerFilePath: in.AnswerFilePath,
			AnswerFileName: in.AnswerFileName,
			EditedByNUID:   editorNUID,
		}).Error; err != nil {
			return utils.DBErr(err)
		}

		if found && current.AnswerFilePath != nil && *current.AnswerFilePath != "" &&
			(in.AnswerFilePath == nil || *in.AnswerFilePath != *current.AnswerFilePath) {
			replacedFile = *current.AnswerFilePath
		}
		return nil
	})
	if err != nil {
		return "", err
	}
	return replacedFile, nil
}
