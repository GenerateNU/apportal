package interviewform

import (
	"encoding/json"

	"github.com/GenerateNU/apportal/backend/internal/models"
)

type InterviewFormOutput struct {
	Body models.InterviewForm
}

type InterviewSectionOutput struct {
	Body models.InterviewSection
}

type InterviewQuestionOutput struct {
	Body models.InterviewQuestion
}

type GetInterviewFormInput struct {
	ID     string `path:"id" doc:"Cycle ID"`
	RoleID string `query:"role_id" doc:"Optional role filter; omit for every position's form"`
}

type CreateInterviewSectionInput struct {
	ID   string `path:"id" doc:"Cycle ID"`
	Body struct {
		RoleID       string `json:"role_id"`
		Name         string `json:"name"`
		DisplayOrder int    `json:"display_order,omitempty"`
	}
}

type UpdateInterviewSectionInput struct {
	ID   string `path:"id" doc:"Interview section ID"`
	Body struct {
		Name         *string `json:"name,omitempty"`
		DisplayOrder *int    `json:"display_order,omitempty"`
	}
}

type DeleteInterviewSectionInput struct {
	ID              string `path:"id" doc:"Interview section ID"`
	DeleteQuestions bool   `query:"delete_questions" doc:"Delete the section's questions too; otherwise they move out of the section"`
}

type CreateInterviewQuestionInput struct {
	ID   string `path:"id" doc:"Cycle ID"`
	Body struct {
		RoleID       string              `json:"role_id"`
		SectionID    *string             `json:"section_id,omitempty" doc:"Omit for a question outside any section"`
		QuestionText string              `json:"question_text"`
		QuestionType models.QuestionType `json:"question_type,omitempty"`
		IsRequired   *bool               `json:"is_required,omitempty"`
		DisplayOrder int                 `json:"display_order,omitempty"`
		Options      json.RawMessage     `json:"options,omitempty"`
		Description  *string             `json:"description,omitempty" doc:"Markdown help text shown under the question's label"`
		ScoreMin     *int                `json:"score_min,omitempty" doc:"Score questions only; defaults to 1"`
		ScoreMax     *int                `json:"score_max,omitempty" doc:"Score questions only; defaults to 10"`
		Ranked       *bool               `json:"ranked,omitempty" doc:"Whether a score question counts toward the totals; defaults to true"`
	}
}

type UpdateInterviewQuestionInput struct {
	ID   string `path:"id" doc:"Interview question ID"`
	Body struct {
		SectionID        *string              `json:"section_id,omitempty"`
		ClearSection     bool                 `json:"clear_section,omitempty" doc:"Set true to move the question out of its section"`
		QuestionText     *string              `json:"question_text,omitempty"`
		QuestionType     *models.QuestionType `json:"question_type,omitempty"`
		IsRequired       *bool                `json:"is_required,omitempty"`
		DisplayOrder     *int                 `json:"display_order,omitempty"`
		Options          json.RawMessage      `json:"options,omitempty"`
		Description      *string              `json:"description,omitempty"`
		ClearDescription bool                 `json:"clear_description,omitempty" doc:"Set true to remove this question's help text"`
		ScoreMin         *int                 `json:"score_min,omitempty"`
		ScoreMax         *int                 `json:"score_max,omitempty"`
		Ranked           *bool                `json:"ranked,omitempty"`
	}
}

type DeleteInterviewQuestionInput struct {
	ID string `path:"id" doc:"Interview question ID"`
}

type InterviewQuestionUpdate struct {
	SectionID        *string
	ClearSection     bool
	QuestionText     *string
	QuestionType     *models.QuestionType
	IsRequired       *bool
	DisplayOrder     *int
	Options          json.RawMessage
	Description      *string
	ClearDescription bool
	ScoreMin         *int
	ScoreMax         *int
	SetScale         bool
	Ranked           *bool
}
