package answer

import (
	"encoding/json"
)

type AdminEditAnswerInput struct {
	ID         string `path:"id" doc:"Application ID"`
	QuestionID string `path:"questionId" doc:"Question ID"`
	Body       struct {
		AnswerText     *string         `json:"answer_text,omitempty"`
		AnswerOptions  json.RawMessage `json:"answer_options,omitempty"`
		AnswerFilePath *string         `json:"answer_file_path,omitempty"`
		AnswerFileName *string         `json:"answer_file_name,omitempty"`
	}
}
