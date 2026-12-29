package interview

import (
	"encoding/json"

	"github.com/GenerateNU/apportal/backend/internal/models"
)

type InterviewScriptOutput struct {
	Body models.InterviewScript
}

type GetInterviewScriptInput struct {
	ID     string `path:"id" doc:"Cycle ID"`
	RoleID string `query:"role_id" doc:"Applicant role"`
}

type UpdateInterviewScriptInput struct {
	ID     string `path:"id" doc:"Cycle ID"`
	RoleID string `query:"role_id" doc:"Applicant role"`
	Body   ScriptBody
}

type ScriptBody struct {
	IntroSpeech            string          `json:"intro_speech" minLength:"1"`
	RecordingReminder      string          `json:"recording_reminder" minLength:"1"`
	Questions              json.RawMessage `json:"questions"`
	ClosingNote            string          `json:"closing_note" minLength:"1"`
	ChallengeIntro         string          `json:"challenge_intro" minLength:"1"`
	ChallengeTracks        json.RawMessage `json:"challenge_tracks"`
	PostInterviewChecklist json.RawMessage `json:"post_interview_checklist"`
}

type ScriptSummary struct {
	ID     string `json:"id"`
	RoleID string `json:"role_id"`
	Name   string `json:"name" doc:"Empty for the opening's main script"`
}

type ListScriptsInput struct {
	ID     string `path:"id" doc:"Cycle ID"`
	RoleID string `query:"role_id" doc:"Applicant role"`
}

type ListScriptsOutput struct {
	Body []ScriptSummary
}

type CreateScriptInput struct {
	ID     string `path:"id" doc:"Cycle ID"`
	RoleID string `query:"role_id" doc:"Applicant role"`
	Body   struct {
		Name     string  `json:"name" minLength:"1" maxLength:"80"`
		CopyFrom *string `json:"copy_from,omitempty" doc:"Script to start from; defaults to the opening's main script"`
	}
}

type ScriptIDInput struct {
	ID string `path:"id" doc:"Script ID"`
}

type UpdateScriptInput struct {
	ID   string `path:"id" doc:"Script ID"`
	Body struct {
		ScriptBody
		Name *string `json:"name,omitempty" maxLength:"80" doc:"Renames a named script; the main script keeps no name"`
	}
}

type SetInterviewScriptInput struct {
	ID   string `path:"id" doc:"Application ID"`
	Body struct {
		RouteOption string  `json:"route_option,omitempty" doc:"Which interview; needed only when the applicant has one per discipline"`
		ScriptID    *string `json:"script_id" doc:"A script of the applicant's opening; null uses the opening's main script"`
	}
}

type SetInterviewScriptOutput struct {
	Body struct {
		RouteOption string  `json:"route_option"`
		ScriptID    *string `json:"script_id"`
	}
}
