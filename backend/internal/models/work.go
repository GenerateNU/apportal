package models

import (
	"encoding/json"
	"time"
)

// Structs for the review → interview → selection workflow.

type LeadAssignment struct {
	ID            string      `json:"id" gorm:"primaryKey;type:uuid;default:gen_random_uuid()"`
	ApplicationID string      `json:"application_id" gorm:"type:uuid;not null;index:idx_lead_assignments_app;uniqueIndex:tl_assignments_application_id_tl_nuid_key,priority:1"`
	LeadNUID      string      `json:"lead_nuid" gorm:"not null;index:idx_lead_assignments_lead;uniqueIndex:tl_assignments_application_id_tl_nuid_key,priority:2"`
	AssignedBy    string      `json:"assigned_by" gorm:"not null"`
	AssignedAt    time.Time   `json:"assigned_at" gorm:"not null;default:now()"`
	RouteOption   *string     `json:"route_option,omitempty" doc:"The routed option (e.g. a discipline) this review scores the applicant for" gorm:"type:text"`
	Application   Application `json:"-" gorm:"foreignKey:ApplicationID;references:ID;constraint:OnDelete:CASCADE"`
	Lead          User        `json:"-" gorm:"foreignKey:LeadNUID;references:NUID"`
	Assigner      User        `json:"-" gorm:"foreignKey:AssignedBy;references:NUID"`
}

// WrittenReview: a lead's review of an application. The rubric itself (what
// questions get answered) is dynamic — see ReviewQuestion/WrittenReviewAnswer.
type WrittenReview struct {
	ID            string      `json:"id" gorm:"primaryKey;type:uuid;default:gen_random_uuid()"`
	ApplicationID string      `json:"application_id" gorm:"type:uuid;not null;index:idx_written_reviews_app;uniqueIndex:written_reviews_application_id_reviewer_nuid_key,priority:1"`
	ReviewerNUID  string      `json:"reviewer_nuid" gorm:"not null;uniqueIndex:written_reviews_application_id_reviewer_nuid_key,priority:2;index:idx_written_reviews_reviewer"`
	SubmittedAt   *time.Time  `json:"submitted_at,omitempty"`
	CreatedAt     time.Time   `json:"created_at" gorm:"not null;default:now()"`
	UpdatedAt     time.Time   `json:"updated_at" gorm:"not null;default:now()"`
	Application   Application `json:"-" gorm:"foreignKey:ApplicationID;references:ID;constraint:OnDelete:CASCADE"`
	Reviewer      User        `json:"-" gorm:"foreignKey:ReviewerNUID;references:NUID"`
}

// ReviewQuestion: a chief-defined rubric question for lead written reviews,
// scoped to a cycle and (optionally) a specific role — same shape as
// Question, minus PageTitle (review forms are short; no multi-page need)
// and plus Description.
type ReviewQuestion struct {
	ID           string          `json:"id" gorm:"primaryKey;type:uuid;default:gen_random_uuid()"`
	CycleID      string          `json:"cycle_id" gorm:"type:uuid;not null;index:idx_review_questions_cycle_role,priority:1"`
	RoleID       *string         `json:"role_id,omitempty" gorm:"type:uuid;index:idx_review_questions_cycle_role,priority:2"`
	QuestionText string          `json:"question_text" gorm:"not null"`
	QuestionType QuestionType    `json:"question_type" gorm:"type:question_type;not null;default:long_answer"`
	IsRequired   bool            `json:"is_required" gorm:"not null;default:true"`
	DisplayOrder int             `json:"display_order" gorm:"type:integer;not null;default:0"`
	Options      json.RawMessage `json:"options,omitempty" gorm:"serializer:jsonb;type:jsonb"`
	Description  *string         `json:"description,omitempty"`
	ScoreMin     *int            `json:"score_min,omitempty" gorm:"type:integer;check:review_questions_score_scale_check,CASE WHEN question_type = 'score' THEN score_min IS NOT NULL AND score_max IS NOT NULL AND score_min < score_max ELSE score_min IS NULL AND score_max IS NULL END"`
	ScoreMax     *int            `json:"score_max,omitempty" gorm:"type:integer"`
	Ranked       bool            `json:"ranked" doc:"Whether a score question counts toward the review ranking" gorm:"not null;default:true"`
	CreatedAt    time.Time       `json:"created_at" gorm:"not null;default:now()"`
	Cycle        Cycle           `json:"-" gorm:"foreignKey:CycleID;references:ID;constraint:OnDelete:CASCADE"`
	Role         *Role           `json:"-" gorm:"foreignKey:RoleID;references:ID;constraint:OnDelete:RESTRICT"`
}

// WrittenReviewAnswer: a reviewer's answer to one ReviewQuestion within a
// written review — replaces the old fixed overall_score/reasoning columns.
type WrittenReviewAnswer struct {
	ID               string          `json:"id" gorm:"primaryKey;type:uuid;default:gen_random_uuid()"`
	ReviewID         string          `json:"review_id" gorm:"type:uuid;not null;uniqueIndex:written_review_answers_review_id_review_question_id_key,priority:1"`
	ReviewQuestionID string          `json:"review_question_id" gorm:"type:uuid;not null;uniqueIndex:written_review_answers_review_id_review_question_id_key,priority:2"`
	AnswerText       *string         `json:"answer_text,omitempty"`
	AnswerOptions    json.RawMessage `json:"answer_options,omitempty" gorm:"serializer:jsonb;type:jsonb"`
	Score            *int            `json:"score,omitempty" doc:"Within the question's score_min..score_max" gorm:"type:integer"`
	SubmittedAt      time.Time       `json:"submitted_at" gorm:"not null;default:now()"`
	Review           WrittenReview   `json:"-" gorm:"foreignKey:ReviewID;references:ID;constraint:OnDelete:CASCADE"`
	ReviewQuestion   ReviewQuestion  `json:"-" gorm:"foreignKey:ReviewQuestionID;references:ID"`
}

// WrittenReviewDetail bundles a review with its answers to the cycle/role's
// review questions (not a table). ReviewerName is resolved separately (not a
// join on written_reviews) so callers can display who wrote each review
// without needing the chief-only user-directory endpoints.
type StepRef struct {
	Step      Step   `json:"step" gorm:"-"`
	StepLabel string `json:"step_label" gorm:"-"`
}

type WrittenReviewDetail struct {
	WrittenReview
	StepRef
	Answers      []WrittenReviewAnswer `json:"answers"`
	ReviewerName string                `json:"reviewer_name,omitempty"`
}

// ReviewGate reports the blind-review state of one review kind for one applicant
// role across a whole cycle (not a table). AssignedCount/SubmittedCount let
// chiefs track progress at any point; Released is true once a chief has ungated
// everyone's reviews for all reviewers. Releasing/hiding is per cycle × role,
// not per application.
type ReviewGate struct {
	CycleID        string     `json:"cycle_id"`
	RoleID         string     `json:"role_id"`
	Kind           ReviewKind `json:"kind"`
	AssignedCount  int        `json:"assigned_count"`
	SubmittedCount int        `json:"submitted_count"`
	Released       bool       `json:"released"`
	ReleasedBy     *string    `json:"released_by,omitempty"`
	ReleasedAt     *time.Time `json:"released_at,omitempty"`
}

// ReviewerProgress reports one lead's write-review queue for a cycle × role:
// every application they're assigned, and whether each is submitted (not a
// table — built by joining lead_assignments with written_reviews).
type ReviewerProgress struct {
	LeadNUID string                 `json:"lead_nuid"`
	FullName string                 `json:"full_name"`
	Items    []ReviewerProgressItem `json:"items"`
}

// ReviewerProgressItem is one application within a ReviewerProgress queue.
type ReviewerProgressItem struct {
	ApplicationID string     `json:"application_id"`
	RoleID        string     `json:"role_id"`
	ApplicantNUID string     `json:"applicant_nuid"`
	FullName      string     `json:"full_name"`
	Email         string     `json:"email"`
	AssignedAt    time.Time  `json:"assigned_at"`
	SubmittedAt   *time.Time `json:"submitted_at,omitempty"`
}

// ReviewQuestionAverage reports one lead's average score on each of a
// cycle × role's score-type review questions — a calibration check for
// whether a lead scores certain questions systematically higher or lower
// than their peers (not a table — aggregated from written_review_answers).
type ReviewQuestionAverage struct {
	LeadNUID string                 `json:"lead_nuid"`
	FullName string                 `json:"full_name"`
	Scores   []QuestionAverageScore `json:"scores"`
}

// QuestionAverageScore is one review question's average within a
// ReviewQuestionAverage.
type QuestionAverageScore struct {
	ReviewQuestionID string  `json:"review_question_id"`
	AvgScore         float64 `json:"avg_score"`
	Count            int     `json:"count"`
}

// ChiefReview: a chief's individual vote on an application, after the lead
// written reviews are in. One row per chief per application — see ChiefVote
// for what each chief's vote means; the final advance/reject call is made
// separately (by changing the application's stage) after discussing
// everyone's votes. Discussion itself happens as ChiefReviewComments.
type ChiefReview struct {
	ID            string      `json:"id" gorm:"primaryKey;type:uuid;default:gen_random_uuid()"`
	ApplicationID string      `json:"application_id" gorm:"type:uuid;not null;index:idx_chief_reviews_app;uniqueIndex:chief_reviews_application_id_reviewer_nuid_key,priority:1"`
	ReviewerNUID  string      `json:"reviewer_nuid" gorm:"not null;uniqueIndex:chief_reviews_application_id_reviewer_nuid_key,priority:2"`
	Vote          *ChiefVote  `json:"vote,omitempty" gorm:"check:chief_reviews_vote_check,vote IN ('strong_interview','interview','neutral','no_interview','strong_no_interview')"`
	DecidedAt     *time.Time  `json:"decided_at,omitempty"`
	CreatedAt     time.Time   `json:"created_at" gorm:"not null;default:now()"`
	UpdatedAt     time.Time   `json:"updated_at" gorm:"not null;default:now()"`
	Application   Application `json:"-" gorm:"foreignKey:ApplicationID;references:ID;constraint:OnDelete:CASCADE"`
	Reviewer      User        `json:"-" gorm:"foreignKey:ReviewerNUID;references:NUID"`
}

// ChiefReviewDetail bundles a chief review with the chief's resolved display
// name (not a table column — see WrittenReviewDetail.ReviewerName).
type ChiefReviewDetail struct {
	ChiefReview
	StepRef
	ReviewerName string `json:"reviewer_name,omitempty"`
}

// ChiefReviewComment is one comment a chief left on an application, separate
// from their vote. A chief may leave any number of these and edit their own.
type ChiefReviewComment struct {
	ID            string      `json:"id" gorm:"primaryKey;type:uuid;default:gen_random_uuid()"`
	ApplicationID string      `json:"application_id" gorm:"type:uuid;not null;index:idx_chief_review_comments_app"`
	AuthorNUID    string      `json:"author_nuid" gorm:"not null"`
	Body          string      `json:"body" gorm:"not null"`
	CreatedAt     time.Time   `json:"created_at" gorm:"not null;default:now()"`
	UpdatedAt     time.Time   `json:"updated_at" gorm:"not null;default:now()"`
	Application   Application `json:"-" gorm:"foreignKey:ApplicationID;references:ID;constraint:OnDelete:CASCADE"`
	Author        User        `json:"-" gorm:"foreignKey:AuthorNUID;references:NUID"`
}

// ChiefReviewCommentDetail bundles a comment with the author's resolved
// display name (not a table column).
type ChiefReviewCommentDetail struct {
	ChiefReviewComment
	AuthorName string `json:"author_name,omitempty"`
}

// Interview: filled out by the interviewer after conducting the interview.
type Interview struct {
	ID            string `json:"id" gorm:"primaryKey;type:uuid;default:gen_random_uuid()"`
	ApplicationID string `json:"application_id" gorm:"type:uuid;not null;index:idx_interviews_app;uniqueIndex:interviews_application_id_route_option_key,priority:1"`
	// RouteOption is the discipline this interview is for; empty when the applicant has one interview.
	RouteOption  string     `json:"route_option" gorm:"type:text;not null;default:'';uniqueIndex:interviews_application_id_route_option_key,priority:2"`
	ScriptID     *string    `json:"script_id,omitempty" gorm:"type:uuid" doc:"The script to use; empty means the opening's main script"`
	RequestedAt  *time.Time `json:"requested_at,omitempty" doc:"When the interviewer sent the applicant an interview request"`
	ScheduledAt  *time.Time `json:"scheduled_at,omitempty"`
	ConductedAt  *time.Time `json:"conducted_at,omitempty"`
	RecordingURL *string    `json:"recording_url,omitempty"`
	// NotesURL links to the interviewer's notes doc (e.g. a Granola summary),
	// alongside RecordingURL.
	NotesURL    *string          `json:"notes_url,omitempty" gorm:"comment:link to the interviewer's notes doc (e.g. Granola)"`
	Rating      *InterviewRating `json:"rating,omitempty" gorm:"type:interview_rating"`
	Writeup     *string          `json:"writeup,omitempty"`
	Notes       *string          `json:"notes,omitempty" doc:"The interviewers' shared notes, in Markdown"`
	SubmittedAt *time.Time       `json:"submitted_at,omitempty"`
	CreatedAt   time.Time        `json:"created_at" gorm:"not null;default:now()"`
	UpdatedAt   time.Time        `json:"updated_at" gorm:"not null;default:now()"`
	Application Application      `json:"-" gorm:"foreignKey:ApplicationID;references:ID;constraint:OnDelete:CASCADE"`
	Script      *InterviewScript `json:"-" gorm:"foreignKey:ScriptID;references:ID;constraint:OnDelete:SET NULL"`
}

type Interviewer struct {
	ID              string    `json:"id" gorm:"primaryKey;type:uuid;default:gen_random_uuid()"`
	InterviewID     string    `json:"interview_id" gorm:"type:uuid;not null;uniqueIndex:interviewers_interview_id_interviewer_nuid_key,priority:1"`
	InterviewerNUID string    `json:"interviewer_nuid" gorm:"not null;index:idx_interviewers_interviewer;uniqueIndex:interviewers_interview_id_interviewer_nuid_key,priority:2"`
	AssignedBy      string    `json:"assigned_by" gorm:"not null"`
	AssignedAt      time.Time `json:"assigned_at" gorm:"not null;default:now()"`
	Interview       Interview `json:"-" gorm:"foreignKey:InterviewID;references:ID;constraint:OnDelete:CASCADE"`
	User            User      `json:"-" gorm:"foreignKey:InterviewerNUID;references:NUID"`
	Assigner        User      `json:"-" gorm:"foreignKey:AssignedBy;references:NUID"`
}

type InterviewReviewer struct {
	ID                 string     `json:"id" gorm:"primaryKey;type:uuid;default:gen_random_uuid()"`
	InterviewID        string     `json:"interview_id" gorm:"type:uuid;not null;uniqueIndex:interview_reviewers_interview_id_reviewer_nuid_key,priority:1"`
	ReviewerNUID       string     `json:"reviewer_nuid" gorm:"not null;index:idx_interview_reviewers_reviewer;uniqueIndex:interview_reviewers_interview_id_reviewer_nuid_key,priority:2"`
	AssignedBy         string     `json:"assigned_by" gorm:"not null"`
	AssignedAt         time.Time  `json:"assigned_at" gorm:"not null;default:now()"`
	Writeup            *string    `json:"writeup,omitempty"`
	WriteupSubmittedAt *time.Time `json:"writeup_submitted_at,omitempty"`
	Interview          Interview  `json:"-" gorm:"foreignKey:InterviewID;references:ID;constraint:OnDelete:CASCADE"`
	Reviewer           User       `json:"-" gorm:"foreignKey:ReviewerNUID;references:NUID"`
	Assigner           User       `json:"-" gorm:"foreignKey:AssignedBy;references:NUID"`
}

type InterviewerDetail struct {
	Interviewer
	ApplicationID   string `json:"application_id"`
	RouteOption     string `json:"route_option"`
	InterviewerName string `json:"interviewer_name,omitempty"`
}

type InterviewReviewerDetail struct {
	InterviewReviewer
	StepRef
	ApplicationID string `json:"application_id"`
	RouteOption   string `json:"route_option"`
	ReviewerName  string `json:"reviewer_name,omitempty"`
}

type InterviewDetail struct {
	Interview
	StepRef
	Interviewers []InterviewerDetail `json:"interviewers" gorm:"-"`
	Answers      []InterviewAnswer   `json:"answers" gorm:"-"`
}

type ApplicationComment struct {
	ID            string      `json:"id" gorm:"primaryKey;type:uuid;default:gen_random_uuid()"`
	ApplicationID string      `json:"application_id" gorm:"type:uuid;not null;index:idx_application_comments_app"`
	AuthorNUID    string      `json:"author_nuid" gorm:"not null"`
	Body          string      `json:"body" gorm:"not null"`
	CreatedAt     time.Time   `json:"created_at" gorm:"not null;default:now()"`
	UpdatedAt     time.Time   `json:"updated_at" gorm:"not null;default:now()"`
	Application   Application `json:"-" gorm:"foreignKey:ApplicationID;references:ID;constraint:OnDelete:CASCADE"`
	Author        User        `json:"-" gorm:"foreignKey:AuthorNUID;references:NUID"`
}

type ApplicationCommentDetail struct {
	ApplicationComment
	AuthorName string `json:"author_name,omitempty"`
}

// ApplicationNote is a short note any staff member leaves on an application, apart from reviews and interview comments.
type ApplicationNote struct {
	ID            string      `json:"id" gorm:"primaryKey;type:uuid;default:gen_random_uuid()"`
	ApplicationID string      `json:"application_id" gorm:"type:uuid;not null;index:idx_application_notes_app"`
	AuthorNUID    string      `json:"author_nuid" gorm:"not null"`
	Body          string      `json:"body" gorm:"not null;check:application_notes_body_len,char_length(body) BETWEEN 1 AND 500"`
	CreatedAt     time.Time   `json:"created_at" gorm:"not null;default:now()"`
	UpdatedAt     time.Time   `json:"updated_at" gorm:"not null;default:now()"`
	Application   Application `json:"-" gorm:"foreignKey:ApplicationID;references:ID;constraint:OnDelete:CASCADE"`
	Author        User        `json:"-" gorm:"foreignKey:AuthorNUID;references:NUID"`
}

type WrittenAnswerVersion struct {
	ID             string          `json:"id" gorm:"primaryKey;type:uuid;default:gen_random_uuid()"`
	ApplicationID  string          `json:"application_id" gorm:"type:uuid;not null;index:idx_written_answer_versions_app_question,priority:1"`
	QuestionID     string          `json:"question_id" gorm:"type:uuid;not null;index:idx_written_answer_versions_app_question,priority:2"`
	AnswerText     *string         `json:"answer_text,omitempty"`
	AnswerOptions  json.RawMessage `json:"answer_options,omitempty" gorm:"serializer:jsonb;type:jsonb"`
	AnswerFilePath *string         `json:"answer_file_path,omitempty"`
	AnswerFileName *string         `json:"answer_file_name,omitempty"`
	EditedByNUID   string          `json:"edited_by_nuid" gorm:"not null"`
	CreatedAt      time.Time       `json:"created_at" gorm:"not null;default:now();index:idx_written_answer_versions_app_question,priority:3"`
	Application    Application     `json:"-" gorm:"foreignKey:ApplicationID;references:ID;constraint:OnDelete:CASCADE"`
	Question       Question        `json:"-" gorm:"foreignKey:QuestionID;references:ID"`
	EditedBy       User            `json:"-" gorm:"foreignKey:EditedByNUID;references:NUID"`
}

type ApplicationNoteDetail struct {
	ApplicationNote
	AuthorName string `json:"author_name,omitempty"`
}

// LeadSelection: a lead marking an application as wanted for their team.
type LeadSelection struct {
	ID            string      `json:"id" gorm:"primaryKey;type:uuid;default:gen_random_uuid()"`
	CycleID       string      `json:"cycle_id" gorm:"type:uuid;not null;index:idx_lead_selections_cycle_lead,priority:1;uniqueIndex:tl_selections_cycle_id_tl_nuid_application_id_key,priority:1"`
	LeadNUID      string      `json:"lead_nuid" gorm:"not null;index:idx_lead_selections_cycle_lead,priority:2;uniqueIndex:tl_selections_cycle_id_tl_nuid_application_id_key,priority:2"`
	ApplicationID string      `json:"application_id" gorm:"type:uuid;not null;index:idx_lead_selections_app;uniqueIndex:tl_selections_cycle_id_tl_nuid_application_id_key,priority:3"`
	Note          *string     `json:"note,omitempty"`
	CreatedAt     time.Time   `json:"created_at" gorm:"not null;default:now()"`
	UpdatedAt     time.Time   `json:"updated_at" gorm:"not null;default:now()"`
	Cycle         Cycle       `json:"-" gorm:"foreignKey:CycleID;references:ID"`
	Lead          User        `json:"-" gorm:"foreignKey:LeadNUID;references:NUID"`
	Application   Application `json:"-" gorm:"foreignKey:ApplicationID;references:ID;constraint:OnDelete:CASCADE"`
}

type ReviewRelease struct {
	CycleID    string     `json:"cycle_id" gorm:"primaryKey;type:uuid"`
	RoleID     string     `json:"role_id" gorm:"primaryKey;type:uuid"`
	ReviewKind ReviewKind `json:"review_kind" gorm:"primaryKey;type:text;check:review_releases_review_kind_check,review_kind IN ('written','recording')"`
	ReleasedBy string     `json:"released_by" gorm:"not null"`
	ReleasedAt time.Time  `json:"released_at" gorm:"not null;default:now()"`
	Cycle      Cycle      `json:"-" gorm:"foreignKey:CycleID;references:ID;constraint:OnDelete:CASCADE"`
	Releaser   User       `json:"-" gorm:"foreignKey:ReleasedBy;references:NUID"`
	Role       Role       `json:"-" gorm:"foreignKey:RoleID;references:ID;constraint:OnDelete:RESTRICT"`
}

type ReviewConflict struct {
	CycleID       string    `json:"cycle_id" gorm:"primaryKey;type:uuid"`
	LeadNUID      string    `json:"lead_nuid" gorm:"primaryKey"`
	ApplicantNUID string    `json:"applicant_nuid" gorm:"primaryKey"`
	CreatedAt     time.Time `json:"created_at" gorm:"not null;default:now()"`
	Cycle         Cycle     `json:"-" gorm:"foreignKey:CycleID;references:ID;constraint:OnDelete:CASCADE"`
	Lead          User      `json:"-" gorm:"foreignKey:LeadNUID;references:NUID;constraint:OnDelete:CASCADE"`
	Applicant     User      `json:"-" gorm:"foreignKey:ApplicantNUID;references:NUID;constraint:OnDelete:CASCADE"`
}

// ReviewCutoff is the saved shortlist rule for one opening (cycle × role).
type ReviewCutoff struct {
	CycleID   string     `json:"cycle_id" gorm:"primaryKey;type:uuid"`
	RoleID    string     `json:"role_id" gorm:"primaryKey;type:uuid"`
	Option    string     `json:"option" doc:"The routed option this cutoff ranks; empty for the opening's unsplit ranking" gorm:"primaryKey;type:text;not null;default:''"`
	Mode      CutoffMode `json:"mode" gorm:"type:text;not null;check:review_cutoffs_mode_check,mode IN ('min_score','top_n','chief_votes')"`
	Value     float64    `json:"value" doc:"Minimum normalized score for min_score; how many to take for top_n; minimum votes for an interview for chief_votes" gorm:"type:double precision;not null"`
	UpdatedBy string     `json:"updated_by" gorm:"not null"`
	UpdatedAt time.Time  `json:"updated_at" gorm:"not null;default:now()"`
	Cycle     Cycle      `json:"-" gorm:"foreignKey:CycleID;references:ID;constraint:OnDelete:CASCADE"`
	Role      Role       `json:"-" gorm:"foreignKey:RoleID;references:ID;constraint:OnDelete:RESTRICT"`
	Updater   User       `json:"-" gorm:"foreignKey:UpdatedBy;references:NUID"`
}

// ReviewCutoffOverride is a hand-pick that beats the cutoff for one application.
type ReviewCutoffOverride struct {
	ApplicationID string      `json:"application_id" gorm:"primaryKey;type:uuid"`
	Included      bool        `json:"included" gorm:"not null"`
	SetBy         string      `json:"set_by" gorm:"not null"`
	UpdatedAt     time.Time   `json:"updated_at" gorm:"not null;default:now()"`
	Application   Application `json:"-" gorm:"foreignKey:ApplicationID;references:ID;constraint:OnDelete:CASCADE"`
	Setter        User        `json:"-" gorm:"foreignKey:SetBy;references:NUID"`
}

// InterviewRoute is one routed option an applicant interviews for; each gets its own interview.
type InterviewRoute struct {
	ApplicationID string      `json:"application_id" gorm:"primaryKey;type:uuid"`
	Option        string      `json:"option" gorm:"primaryKey;type:text;not null"`
	SetBy         string      `json:"set_by" gorm:"not null"`
	UpdatedAt     time.Time   `json:"updated_at" gorm:"not null;default:now()"`
	Application   Application `json:"-" gorm:"foreignKey:ApplicationID;references:ID;constraint:OnDelete:CASCADE"`
	Setter        User        `json:"-" gorm:"foreignKey:SetBy;references:NUID"`
}

type ReviewRanking struct {
	Cutoff    *ReviewCutoff        `json:"cutoff" doc:"The unsplit ranking's cutoff; when split, the cutoff for applicants with no routed option"`
	Options   []string             `json:"options,omitempty" doc:"The routed options scores are split by; empty when the opening isn't routed"`
	Cutoffs   []ReviewCutoff       `json:"cutoffs" doc:"Every saved cutoff, one per option"`
	ReviewsIn bool                 `json:"reviews_in" doc:"Every assigned review is submitted or the review due date has passed; until then only applicants with every review in can advance, and the rest stay in review"`
	Entries   []ReviewRankingEntry `json:"entries"`
}

type ReviewRankingEntry struct {
	ApplicationID    string           `json:"application_id"`
	Stage            ApplicationStage `json:"stage"`
	ReviewCount      int              `json:"review_count" doc:"Submitted written reviews with at least one ranked score"`
	NormalizedScore  *float64         `json:"normalized_score,omitempty" doc:"Mean of per-reviewer z-scores; 0 is an average review"`
	ScaledAverage    *float64         `json:"scaled_average,omitempty" doc:"Raw scores mapped onto 0-1 by each question's scale, then averaged"`
	Rank             *int             `json:"rank,omitempty" doc:"1-based; omitted until the application has a score"`
	AboveCutoff      bool             `json:"above_cutoff"`
	Override         *bool            `json:"override,omitempty" doc:"A manual include (true) or exclude (false)"`
	Included         bool             `json:"included" doc:"The override if set, otherwise above_cutoff"`
	ReviewsComplete  bool             `json:"reviews_complete" doc:"Every review it needs is in, or reviews are over for the opening; only these can advance"`
	OptionScores     []OptionScore    `json:"option_scores,omitempty" doc:"When split: a score per routed option the applicant picked, from that option's reviews; option \"\" for applicants with none"`
	InterviewOptions []string         `json:"interview_options,omitempty" doc:"The options they interview for, one interview each, once chosen"`
	ChiefVotesFor    int              `json:"chief_votes_for" doc:"Chief votes for an interview or a strong interview"`
}

type OptionScore struct {
	Option          string   `json:"option"`
	ReviewCount     int      `json:"review_count"`
	NormalizedScore *float64 `json:"normalized_score,omitempty"`
	ScaledAverage   *float64 `json:"scaled_average,omitempty"`
	Rank            *int     `json:"rank,omitempty" doc:"1-based within this option"`
	AboveCutoff     bool     `json:"above_cutoff" doc:"Passes this option's cutoff"`
}
