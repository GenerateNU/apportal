package interview

import (
	"encoding/json"
	"time"

	"github.com/GenerateNU/apportal/backend/internal/models"
)

type InterviewOutput struct {
	Body models.InterviewDetail
}

type InterviewsOutput struct {
	Body []models.InterviewDetail
}

type ListInterviewsBulkInput struct {
	ApplicationIDs string `query:"application_ids" doc:"Comma-separated application IDs"`
}

type InterviewInput struct {
	ID     string `path:"id" doc:"Application ID"`
	Option string `query:"option" doc:"Which interview, when the applicant has one per discipline. Default: yours, else the first"`
}

type UpsertInterviewInput struct {
	ID     string `path:"id" doc:"Application ID"`
	Option string `query:"option" doc:"Which interview, when the applicant has one per discipline. Default: the one you interview on"`
	Body   struct {
		Requested    *bool                       `json:"requested,omitempty" doc:"True marks the interview request as sent; false clears it"`
		ScheduledAt  *time.Time                  `json:"scheduled_at,omitempty"`
		ConductedAt  *time.Time                  `json:"conducted_at,omitempty"`
		RecordingURL *string                     `json:"recording_url,omitempty"`
		NotesURL     *string                     `json:"notes_url,omitempty"`
		Rating       *models.InterviewRating     `json:"rating,omitempty"`
		Writeup      *string                     `json:"writeup,omitempty"`
		Notes        *string                     `json:"notes,omitempty" doc:"The interviewers' shared notes, in Markdown" maxLength:"100000"`
		Submit       bool                        `json:"submit,omitempty" doc:"When true, submits your write-up"`
		Answers      []InterviewAnswerSubmission `json:"answers,omitempty" doc:"Answers to the position's interview form; an empty answer clears it"`
	}
}

type InterviewAnswerSubmission struct {
	QuestionID    string          `json:"question_id"`
	AnswerText    *string         `json:"answer_text,omitempty"`
	AnswerOptions json.RawMessage `json:"answer_options,omitempty"`
	Score         *int            `json:"score,omitempty"`
}

type InterviewUpsert struct {
	ApplicationID   string
	RouteOption     string
	InterviewerNUID string
	// AssignedOnly requires the actor to interview on this very interview, not just one of the applicant's.
	AssignedOnly bool
	Requested    *bool
	ScheduledAt  *time.Time
	ConductedAt  *time.Time
	RecordingURL *string
	NotesURL     *string
	Rating       *models.InterviewRating
	Writeup      *string
	Notes        *string
	Submit       bool
	Answers      []InterviewAnswerSubmission
}

// InterviewScriptUpdate replaces a whole (cycle, role) script; chiefs edit it
// as one form.
type InterviewScriptUpdate struct {
	Name                   *string
	IntroSpeech            string
	RecordingReminder      string
	Questions              json.RawMessage
	ClosingNote            string
	ChallengeIntro         string
	ChallengeTracks        json.RawMessage
	PostInterviewChecklist json.RawMessage
	UpdatedBy              string
}
