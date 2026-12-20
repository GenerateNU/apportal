package answer

import (
	"encoding/json"

	"github.com/GenerateNU/apportal/backend/internal/models"
)

type ListAnswersBulkInput struct {
	// Comma-separated rather than a repeated/array param because huma splits
	// this form itself, while the browser client serializes arrays as
	// `application_ids[]=…`, which binds to nothing server-side.
	ApplicationIDs string `query:"application_ids" doc:"Comma-separated application IDs"`
}

type AnswerTag struct {
	ApplicationID string `json:"application_id"`
	QuestionID    string `json:"question_id"`
	Question      string `json:"question"`
	Value         string `json:"value"`
}

type AnswerTagsOutput struct {
	Body []AnswerTag
}

type AnswersOutput struct {
	Body []models.WrittenAnswer
}

type UpsertAnswersInput struct {
	ID   string `path:"id" doc:"Application ID"`
	Body struct {
		Answers []struct {
			QuestionID     string          `json:"question_id"`
			AnswerText     *string         `json:"answer_text,omitempty"`
			AnswerOptions  json.RawMessage `json:"answer_options,omitempty"`
			AnswerFilePath *string         `json:"answer_file_path,omitempty"`
			AnswerFileName *string         `json:"answer_file_name,omitempty"`
		} `json:"answers" minItems:"1"`
	}
}

type ListAnswersInput struct {
	ID string `path:"id" doc:"Application ID"`
}

// AnswerInput is one answer in a bulk upsert.
type AnswerInput struct {
	QuestionID     string
	AnswerText     *string
	AnswerOptions  json.RawMessage
	AnswerFilePath *string
	AnswerFileName *string
}
