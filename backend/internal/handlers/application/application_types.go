package application

import (
	"encoding/json"

	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/utils"

	"gorm.io/gorm"
)

type ApplicationOutput struct {
	Body models.Application
}

// ApplicationsOutput is an envelope rather than a bare array because paging
// happens in SQL: a page of rows says nothing about how many matched, and the
// stage tabs need their own counts. Unpaged callers read `applications` and
// ignore the rest.
type ApplicationsOutput struct {
	Body struct {
		Applications []models.ApplicationSummary `json:"applications"`
		// Total is every row matching the filter, not just this page.
		Total int `json:"total"`
		// StageCounts is the same match broken down by stage, ignoring any
		// stage filter, so each tab can show a live count.
		StageCounts map[string]int `json:"stage_counts"`
		NextCursor  string         `json:"next_cursor,omitempty"`
	}
}

type CreateApplicationInput struct {
	Body struct {
		CycleID      string          `json:"cycle_id" minLength:"1"`
		RoleID       string          `json:"role_id"`
		Availability json.RawMessage `json:"availability,omitempty"`
		ResumeURL    *string         `json:"resume_url,omitempty"`
	}
}

type ApplicationIDInput struct {
	ID string `path:"id"`
}

type ListApplicationsInput struct {
	CycleID    string `query:"cycle_id"`
	UserNUID   string `query:"user_nuid"`
	AssignedTo string `query:"assigned_to" doc:"Limit to applications this lead is assigned to review"`
	// InterviewerNUID is the interview-side counterpart of AssignedTo: the
	// reviewer's own "interviews assigned to me" queue.
	InterviewerNUID string `query:"interviewer_nuid" doc:"Limit to applications this reviewer is assigned to interview"`
	// RecordingReviewerNUID is the recording-review counterpart of
	// InterviewerNUID: the lead's own "interviews assigned to me to review" queue.
	RecordingReviewerNUID string `query:"recording_reviewer_nuid" doc:"Limit to applications this lead is assigned to review the interview recording of"`
	RoleID                string `query:"role_id"`
	// RoleIDs is the any-of counterpart of RoleID, for the filter menu's
	// multi-select. Comma-separated for the same reason as RatingFilters.
	RoleIDs string `query:"role_ids" doc:"Comma-separated list of applicant role IDs; an application matches any of them"`
	Stage   string `query:"stage"`
	// Stages is the any-of counterpart of Stage, for the filter menu's
	// multi-select. Comma-separated for the same reason as RatingFilters.
	Stages string `query:"stages" doc:"Comma-separated list of stages, e.g. \"accepted,rejected\"; an application matches any of them"`
	// AnswerFilters is a JSON-encoded []AnswerFilterInput rather than a
	// structured param because huma can only bind primitives from a query
	// string — a []AnswerFilterInput field silently binds nothing (or panics,
	// depending on how the client serializes it).
	AnswerFilters string `query:"answer_filters" doc:"JSON array of answer filters, e.g. [{\"question_id\":\"…\",\"question_type\":\"checkbox\",\"values\":[\"Yes\"]}]. Use question_ids for a question authored once per applicant role. Values may be a string or an array of strings; a filter matches any of them, and separate filters are AND'd."`
	// RatingFilters is a comma-separated list of interview ratings to filter by,
	// e.g. "must_hire,great". Applications match if their interview has any of
	// these ratings.
	RatingFilters          string `query:"rating_filters" doc:"Comma-separated list of interview ratings, e.g. \"must_hire,great\""`
	InterviewAnswerFilters string `query:"interview_answer_filters" doc:"JSON array of interview form answer filters, e.g. [{\"question_id\":\"…\",\"values\":[\"Backend\"]}] or [{\"question_id\":\"…\",\"min\":4}]. The question's type decides the match: choice and checkbox answers match any value, text contains a value, and score answers match a value or the min/max; separate filters are AND'd."`
	ScoreFilters           string `query:"score_filters" doc:"JSON array of interview score filters, e.g. [{\"section_ids\":[\"…\"],\"min\":8}]. Sums the counted score questions of those sections (omit section_ids for the whole form), or averages them with \"average\":true; min and max may be decimals; separate filters are AND'd."`
	// Returner is a string rather than a bool so an omitted param stays
	// distinguishable from an explicit "false" (show only first-timers).
	Returner string `query:"returner" doc:"\"true\" for applicants who worked on a Generate project before, \"false\" for first-timers; omit for both" enum:"true,false"`
	TagIDs   string `query:"tag_ids" doc:"Comma-separated cycle tag ids; an application matches any of them"`
	Search   string `query:"search" doc:"Case-insensitive substring match on the applicant's name, NUID, or email"`
	Limit    int    `query:"limit" doc:"Max results per page; omit (or 0) to return every match" minimum:"0" maximum:"200"`
	Cursor   string `query:"cursor" doc:"next_cursor from the previous page; omit for the first page"`
}

type UpdateApplicationInput struct {
	ID   string `path:"id"`
	Body struct {
		Stage        *models.ApplicationStage `json:"stage,omitempty"`
		Availability json.RawMessage          `json:"availability,omitempty"`
		ResumeURL    *string                  `json:"resume_url,omitempty"`
	}
}

type UpdateApplicationStagesInput struct {
	Body struct {
		ApplicationIDs []string                `json:"application_ids" minItems:"1" maxItems:"200"`
		Stage          models.ApplicationStage `json:"stage"`
	}
}

type ApplicationStagesOutput struct {
	Body []models.Application
}

type ApplicationCreate struct {
	CycleID      string
	UserNUID     string
	RoleID       string
	Availability json.RawMessage
	ResumeURL    *string
}

type ApplicationUpdate struct {
	Stage        *models.ApplicationStage
	Availability json.RawMessage
	ResumeURL    *string
	// MarkSubmitted stamps submitted_at; set it only on the draft -> submitted
	// transition, never on later stage changes or autosaves.
	MarkSubmitted bool
}

// ApplicationFilter holds optional list filters; empty fields are ignored.
type ApplicationFilter struct {
	CycleID  string
	UserNUID string
	RoleID   *string
	// RoleIDs matches any of several roles; combined with RoleID it narrows further.
	RoleIDs []string
	Stage   *models.ApplicationStage
	// Stages matches any of several stages; combined with Stage it narrows further.
	Stages        []models.ApplicationStage
	AnswerFilters []AnswerFilter
	// AssignedTo keeps applications this lead is assigned to write-review.
	AssignedTo string
	// InterviewerNUID keeps applications this reviewer is assigned to interview.
	InterviewerNUID string
	// RecordingReviewerNUID keeps applications whose recording this lead reviews.
	RecordingReviewerNUID string
	InterviewRatings      []models.InterviewRating
	ScoreFilters          []ScoreFilter
	InterviewAnswers      []InterviewAnswerFilter
	// Returner is a pointer so "first-timers only" differs from "no filter".
	Returner *bool
	// TagIDs keeps applications carrying any of these tags. Must be UUIDs.
	TagIDs []string
	// IncludeDraft admits drafts; only set it when users list their own
	// applications, since drafts are invisible everywhere else.
	IncludeDraft bool
	// Search matches name, NUID, or email by case-insensitive substring.
	Search string
	// VisibleCycles is a cycle-id subquery limiting staff to their cycles;
	// nil when users list their own applications.
	VisibleCycles *gorm.DB
	// Limit caps the page; nil returns every match.
	Limit *int
	After *utils.Cursor
}

// ApplicationPage is one page plus, when requested, the totals that size the
// scroll and label the stage tabs. Counts are zero unless asked for.
type ApplicationPage struct {
	Items []models.ApplicationSummary
	// Total counts every match, ignoring Limit/Offset.
	Total int
	// StageCounts ignores the Stage/Stages filters, so each tab shows what it
	// would hold rather than zero.
	StageCounts map[models.ApplicationStage]int
	NextCursor  string
}
