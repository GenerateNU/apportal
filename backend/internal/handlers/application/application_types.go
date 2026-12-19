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
		StageCounts   map[string]int            `json:"stage_counts"`
		NextCursor    string                    `json:"next_cursor,omitempty"`
		Columns       map[string]map[string]any `json:"columns,omitempty" doc:"Requested columns per application id"`
		LockedColumns []string                  `json:"locked_columns,omitempty" doc:"Requested columns, or the sort, left out because they show other groups' rankings the caller can't see until their group submits"`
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

type ApplicationListQuery struct {
	RoleID        string `query:"role_id"`
	RoleIDs       string `query:"role_ids" doc:"Comma-separated list of applicant role IDs; an application matches any of them"`
	Stage         string `query:"stage"`
	Stages        string `query:"stages" doc:"Comma-separated list of stages, e.g. \"accepted,rejected\"; an application matches any of them"`
	AnswerFilters string `query:"answer_filters" doc:"JSON array of answer filters, e.g. [{\"question_id\":\"…\",\"question_type\":\"checkbox\",\"values\":[\"Yes\"]}]. Use question_ids for a question authored once per applicant role. Values may be a string or an array of strings; a filter matches any of them, and separate filters are AND'd."`
	RatingFilters string `query:"rating_filters" doc:"Comma-separated list of interview ratings, e.g. \"must_hire,great\""`
	Returner      string `query:"returner" doc:"\"true\" for anyone who's been in Generate, \"role\" for those accepted to this role before, \"false\" for first-timers; omit for all" enum:"true,false,role"`
	TagIDs        string `query:"tag_ids" doc:"Comma-separated cycle tag ids; an application matches any of them"`
	Search        string `query:"search" doc:"Case-insensitive substring match on the applicant's name, NUID, or email"`
	Limit         int    `query:"limit" doc:"Max results per page; omit (or 0) to return every match" minimum:"0" maximum:"200"`
	Cursor        string `query:"cursor" doc:"next_cursor from the previous page; omit for the first page"`
}

type ListCycleApplicationsInput struct {
	ID string `path:"id" doc:"Cycle ID"`
	CycleListQuery
}

type CycleListQuery struct {
	ApplicationListQuery
	InterviewAnswerFilters string `query:"interview_answer_filters" doc:"JSON array of interview form answer filters, e.g. [{\"question_id\":\"…\",\"values\":[\"Backend\"]}] or [{\"question_id\":\"…\",\"min\":4}]. The question's type decides the match: choice and checkbox answers match any value, text contains a value, and score answers match a value or the min/max; separate filters are AND'd."`
	Columns                string `query:"columns" doc:"Comma-separated extra values to return per row in columns: rating, teams_count, score_avg:<section id|total>, score_total:<section id|total>, interview_answer:<question id>, answer:<question id>, team_rank:<preference list id>"`
	Sort                   string `query:"sort" doc:"A column, name, or submitted_at, then :asc or :desc (default desc), e.g. score_avg:total:desc. Applicants without a value sort last."`
	ScoreFilters           string `query:"score_filters" doc:"JSON array of interview score filters, e.g. [{\"section_ids\":[\"…\"],\"min\":8}]. Sums the counted score questions of those sections (omit section_ids for the whole form), or averages them with \"average\":true; min and max may be decimals; separate filters are AND'd."`
}

type ListAssignmentsInput struct {
	ID   string `path:"id" doc:"Cycle ID"`
	Kind string `query:"kind" required:"true" enum:"review,interview,recording_review" doc:"Which assignments: written reviews, interviews, or interview recording reviews"`
	NUID string `query:"nuid" doc:"Whose assignments; omit for your own. Another person's needs a chief or admin on this cycle"`
	ApplicationListQuery
}

type ListMyApplicationsInput struct {
	CycleID string `query:"cycle_id" doc:"Only your applications in this cycle"`
	RoleID  string `query:"role_id" doc:"Only your application for this position"`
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
	Sort                  *ListSort
	Returner              ReturnerFilter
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

// ReturnerFilter narrows by Generate history; empty doesn't filter.
type ReturnerFilter string

const (
	ReturnerAny      ReturnerFilter = "true"
	ReturnerNone     ReturnerFilter = "false"
	ReturnerSameRole ReturnerFilter = "role"
)

type SetReturnerInput struct {
	ID   string `path:"id" doc:"Application ID"`
	Body struct {
		ReturnerKind *models.ReturnerKind `json:"returner_kind" nullable:"true" doc:"generate, software, data, games, hardware or orgstrat; null clears it"`
	}
}
