package answer

import (
	"context"
	"log/slog"
	"strings"

	"github.com/danielgtaylor/huma/v2"

	"github.com/GenerateNU/apportal/backend/internal/access"
	"github.com/GenerateNU/apportal/backend/internal/handlers/question"
	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/storage"
	"github.com/GenerateNU/apportal/backend/internal/utils"
)

type versionService struct {
	answers    *AnswerDB
	questionDB *question.QuestionDB
	storage    *storage.Client
}

func (s *versionService) requireAdminOnAnswer(ctx context.Context, applicationID, questionID string) (models.Question, error) {
	if err := access.RequireAdmin(ctx); err != nil {
		return models.Question{}, err
	}
	if err := utils.RequireUUIDs("application id", applicationID, "question id", questionID); err != nil {
		return models.Question{}, err
	}
	app, err := s.answers.GetApplication(ctx, applicationID)
	if err != nil {
		return models.Question{}, utils.StoreErr(err)
	}
	q, err := s.questionDB.GetQuestion(ctx, questionID)
	if err != nil {
		return models.Question{}, utils.StoreErr(err)
	}
	if q.CycleID != app.CycleID {
		return models.Question{}, huma.Error422UnprocessableEntity("question does not belong to this application's cycle")
	}
	if q.RoleID != nil && *q.RoleID != app.RoleID {
		return models.Question{}, huma.Error422UnprocessableEntity("question is not on this application's form")
	}
	return q, nil
}

func (s *versionService) edit(ctx context.Context, in *AdminEditAnswerInput) (*AnswersOutput, error) {
	q, err := s.requireAdminOnAnswer(ctx, in.ID, in.QuestionID)
	if err != nil {
		return nil, err
	}
	answer := AnswerInput{
		QuestionID:     in.QuestionID,
		AnswerText:     in.Body.AnswerText,
		AnswerOptions:  in.Body.AnswerOptions,
		AnswerFilePath: in.Body.AnswerFilePath,
		AnswerFileName: in.Body.AnswerFileName,
	}
	if err := validateAnswer(q, answer); err != nil {
		return nil, err
	}
	if path := in.Body.AnswerFilePath; path != nil && *path != "" && !strings.HasPrefix(*path, "applications/"+in.ID+"/"+in.QuestionID+"/") {
		return nil, huma.Error422UnprocessableEntity("answer_file_path must come from this answer's upload url")
	}
	replaced, err := s.answers.EditAnswerAsAdmin(ctx, in.ID, answer, utils.CurrentActor(ctx).NUID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	if replaced != "" {
		if err := s.storage.DeleteObject(ctx, replaced); err != nil {
			slog.Error("delete replaced answer file", "path", replaced, "error", err)
		}
	}
	answers, err := s.answers.ListAnswers(ctx, in.ID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	return &AnswersOutput{Body: answers}, nil
}
