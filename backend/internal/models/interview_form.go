package models

import (
	"encoding/json"
	"time"
)

type InterviewSection struct {
	ID           string    `json:"id" gorm:"primaryKey;type:uuid;default:gen_random_uuid()"`
	CycleID      string    `json:"cycle_id" gorm:"type:uuid;not null;index:idx_interview_sections_cycle_role,priority:1"`
	RoleID       string    `json:"role_id" gorm:"type:uuid;not null;index:idx_interview_sections_cycle_role,priority:2"`
	Name         string    `json:"name" gorm:"not null"`
	DisplayOrder int       `json:"display_order" gorm:"type:integer;not null;default:0"`
	CreatedAt    time.Time `json:"created_at" gorm:"not null;default:now()"`
	Cycle        Cycle     `json:"-" gorm:"foreignKey:CycleID;references:ID;constraint:OnDelete:CASCADE"`
	Role         Role      `json:"-" gorm:"foreignKey:RoleID;references:ID;constraint:OnDelete:RESTRICT"`
}

type InterviewQuestion struct {
	ID           string            `json:"id" gorm:"primaryKey;type:uuid;default:gen_random_uuid()"`
	CycleID      string            `json:"cycle_id" gorm:"type:uuid;not null;index:idx_interview_questions_cycle_role,priority:1"`
	RoleID       string            `json:"role_id" gorm:"type:uuid;not null;index:idx_interview_questions_cycle_role,priority:2"`
	SectionID    *string           `json:"section_id,omitempty" gorm:"type:uuid;index:idx_interview_questions_section"`
	QuestionText string            `json:"question_text" gorm:"not null"`
	QuestionType QuestionType      `json:"question_type" gorm:"type:question_type;not null;default:long_answer"`
	IsRequired   bool              `json:"is_required" gorm:"not null;default:true"`
	DisplayOrder int               `json:"display_order" gorm:"type:integer;not null;default:0"`
	Options      json.RawMessage   `json:"options,omitempty" gorm:"serializer:jsonb;type:jsonb"`
	Description  *string           `json:"description,omitempty"`
	ScoreMin     *int              `json:"score_min,omitempty" gorm:"type:integer;check:interview_questions_score_scale_check,CASE WHEN question_type = 'score' THEN score_min IS NOT NULL AND score_max IS NOT NULL AND score_min < score_max ELSE score_min IS NULL AND score_max IS NULL END"`
	ScoreMax     *int              `json:"score_max,omitempty" gorm:"type:integer"`
	Ranked       bool              `json:"ranked" doc:"Whether a score question counts toward its section's and the form's total" gorm:"not null;default:true"`
	CreatedAt    time.Time         `json:"created_at" gorm:"not null;default:now()"`
	Cycle        Cycle             `json:"-" gorm:"foreignKey:CycleID;references:ID;constraint:OnDelete:CASCADE"`
	Role         Role              `json:"-" gorm:"foreignKey:RoleID;references:ID;constraint:OnDelete:RESTRICT"`
	Section      *InterviewSection `json:"-" gorm:"foreignKey:SectionID;references:ID;constraint:OnDelete:SET NULL"`
}

type InterviewForm struct {
	Sections  []InterviewSection  `json:"sections"`
	Questions []InterviewQuestion `json:"questions"`
}

type InterviewAnswer struct {
	ID            string            `json:"id" gorm:"primaryKey;type:uuid;default:gen_random_uuid()"`
	InterviewID   string            `json:"interview_id" gorm:"type:uuid;not null;uniqueIndex:interview_answers_interview_id_question_id_key,priority:1"`
	QuestionID    string            `json:"question_id" gorm:"type:uuid;not null;uniqueIndex:interview_answers_interview_id_question_id_key,priority:2;index:idx_interview_answers_question"`
	AnswerText    *string           `json:"answer_text,omitempty"`
	AnswerOptions json.RawMessage   `json:"answer_options,omitempty" gorm:"serializer:jsonb;type:jsonb"`
	Score         *int              `json:"score,omitempty" doc:"Within the question's score_min..score_max" gorm:"type:integer"`
	AnsweredBy    string            `json:"answered_by" gorm:"not null"`
	UpdatedAt     time.Time         `json:"updated_at" gorm:"not null;default:now()"`
	Interview     Interview         `json:"-" gorm:"foreignKey:InterviewID;references:ID;constraint:OnDelete:CASCADE"`
	Question      InterviewQuestion `json:"-" gorm:"foreignKey:QuestionID;references:ID;constraint:OnDelete:CASCADE"`
	Answerer      User              `json:"-" gorm:"foreignKey:AnsweredBy;references:NUID"`
}
