package interviewboard

import (
	"time"

	"github.com/GenerateNU/apportal/backend/internal/middleware"

	"github.com/GenerateNU/apportal/backend/internal/models"
)

const maxRoles = 50

type InterviewBoardPerson struct {
	AssignmentID string `json:"assignment_id"`
	NUID         string `json:"nuid"`
	FullName     string `json:"full_name"`
	Done         bool   `json:"done"`
}

// InterviewBoardRow is one interview: an applicant interviewing for two disciplines has two rows.
type InterviewBoardRow struct {
	ApplicationID      string                  `json:"application_id"`
	RouteOption        string                  `json:"route_option" gorm:"-" doc:"The discipline this interview is for; empty when the applicant has one interview"`
	ApplicantNUID      string                  `json:"applicant_nuid"`
	FullName           string                  `json:"full_name"`
	Email              string                  `json:"email"`
	RoleID             string                  `json:"role_id"`
	Stage              models.ApplicationStage `json:"stage"`
	Returner           bool                    `json:"returner"`
	RoleReturner       bool                    `json:"role_returner"`
	ReturnerKind       *models.ReturnerKind    `json:"returner_kind" nullable:"true"`
	ScriptID           *string                 `json:"script_id,omitempty" doc:"The script chosen for this interview; empty uses the opening's main script"`
	RequestedAt        *time.Time              `json:"requested_at,omitempty" doc:"When the interview request went out"`
	ScheduledAt        *time.Time              `json:"scheduled_at,omitempty"`
	Started            bool                    `json:"started" doc:"Has notes, a write-up or a rating"`
	Done               bool                    `json:"done" doc:"Interview submitted"`
	Rating             *models.InterviewRating `json:"rating,omitempty" doc:"The interview's rating, even before it's submitted"`
	Interviewers       []InterviewBoardPerson  `json:"interviewers" gorm:"-"`
	RecordingReviewers []InterviewBoardPerson  `json:"recording_reviewers" gorm:"-"`
	SlotIDs            []string                `json:"slot_ids" gorm:"-" doc:"Meeting slots the applicant can make"`
}

type BoardInput struct {
	ID     string `path:"id" doc:"Cycle ID"`
	RoleID string `query:"role_id" doc:"Only this opening"`
	// History keeps applicants who were interviewed and have since moved on or been turned down.
	History bool   `query:"history" doc:"Also list everyone whose interview happened, whatever their stage now"`
	Limit   int    `query:"limit" doc:"Max rows per page; omit (or 0) to return every match" minimum:"0" maximum:"200"`
	Cursor  string `query:"cursor" doc:"next_cursor from the previous page; omit for the first page"`
}

type BoardOutput struct {
	Body struct {
		Rows       []InterviewBoardRow `json:"rows"`
		NextCursor string              `json:"next_cursor,omitempty"`
	}
}

type AutoPlanInput struct {
	middleware.DryRunQuery
	ID   string `path:"id" doc:"Cycle ID"`
	Body struct {
		RoleIDs       []string `json:"role_ids,omitempty" maxItems:"50" doc:"Openings to plan; empty means all"`
		ByPanel       bool     `json:"by_panel,omitempty" doc:"Give each unstaffed applicant one whole panel"`
		MatchSlots    *bool    `json:"match_slots,omitempty" doc:"Only use interviewers on a slot the applicant picked; defaults to the cycle's match_by_slot"`
		WithRecording bool     `json:"with_recording,omitempty" doc:"Also plan recording reviewers, after interviewers"`
		IgnoreRouting bool     `json:"ignore_routing,omitempty" doc:"Plan from each opening's whole team, not each applicant's routed groups"`
	}
}

type PlannedAssignment struct {
	ApplicationID string          `json:"application_id"`
	RouteOption   string          `json:"route_option"`
	Kind          models.StepKind `json:"kind"`
	NUID          string          `json:"nuid"`
	FullName      string          `json:"full_name"`
	PanelID       string          `json:"panel_id,omitempty"`
}

type PlanLoad struct {
	NUID     string          `json:"nuid"`
	FullName string          `json:"full_name"`
	Kind     models.StepKind `json:"kind"`
	Existing int             `json:"existing"`
	Added    int             `json:"added"`
}

type InterviewPlan struct {
	Saved              bool                `json:"saved"`
	MatchSlots         bool                `json:"match_slots"`
	Interviewers       []PlannedAssignment `json:"interviewers"`
	RecordingReviewers []PlannedAssignment `json:"recording_reviewers"`
	ShortInterviewers  []string            `json:"short_interviewers" doc:"Applications still below the interviewer count"`
	ShortRecording     []string            `json:"short_recording" doc:"Applications still below the recording reviewer count"`
	NoSlotMatch        []string            `json:"no_slot_match" doc:"Applications assigned someone who doesn't share any of their slots"`
	Loads              []PlanLoad          `json:"loads"`
	Warnings           []string            `json:"warnings"`
}

type AutoPlanOutput struct {
	Body InterviewPlan
}
