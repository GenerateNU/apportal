package models

import (
	"encoding/json"
	"time"
)

// Structs map to the tables in the init migration. Nullable columns use
// pointers; JSONB columns use json.RawMessage so they pass through untouched.

type User struct {
	NUID           string     `json:"nuid" gorm:"primaryKey"`
	Email          string     `json:"email" gorm:"not null;uniqueIndex:users_email_key"`
	FullName       string     `json:"full_name" gorm:"not null"`
	Roles          []UserRole `json:"roles" gorm:"serializer:pgarray;type:user_role[];not null;default:'{applicant}';index:idx_users_roles,type:gin"`
	GraduationYear *int       `json:"graduation_year,omitempty" gorm:"type:integer"`
	Major          *string    `json:"major,omitempty"`
	GithubUsername *string    `json:"github_username,omitempty"`
	CreatedAt      time.Time  `json:"created_at" gorm:"not null;default:now()"`
	UpdatedAt      time.Time  `json:"updated_at" gorm:"not null;default:now()"`
	// Returner marks someone who has worked on a Generate project before.
	// Set by a chief/admin, and deliberately on the person rather than an
	// application so it carries across cycles.
	Returner     bool          `json:"returner" gorm:"not null;default:false"`
	ReturnerKind *ReturnerKind `json:"returner_kind,omitempty" gorm:"type:returner_kind"`
}

// CycleStaff makes a user a lead or chief on one cycle.
type CycleStaff struct {
	CycleID   string         `json:"cycle_id" gorm:"primaryKey;type:uuid"`
	UserNUID  string         `json:"user_nuid" gorm:"primaryKey;index:idx_cycle_staff_user"`
	Role      CycleStaffRole `json:"role" gorm:"type:cycle_staff_role;not null"`
	CreatedAt time.Time      `json:"created_at" gorm:"not null;default:now()"`
	Cycle     Cycle          `json:"-" gorm:"foreignKey:CycleID;references:ID;constraint:OnDelete:RESTRICT"`
	User      User           `json:"-" gorm:"foreignKey:UserNUID;references:NUID;constraint:OnDelete:CASCADE"`
}

func (CycleStaff) TableName() string { return "cycle_staff" }

// CycleStaffMember is a staff row with the person's name, for listing.
type CycleStaffMember struct {
	UserNUID  string         `json:"user_nuid"`
	FullName  string         `json:"full_name"`
	Email     string         `json:"email"`
	Role      CycleStaffRole `json:"role"`
	CreatedAt time.Time      `json:"created_at"`
}

// Branch is a Generate branch (e.g. Software); every cycle recruits for one.
type Branch struct {
	ID        string    `json:"id" gorm:"primaryKey;type:uuid;default:gen_random_uuid()"`
	Name      string    `json:"name" gorm:"not null;uniqueIndex:branches_name_key"`
	CreatedAt time.Time `json:"created_at" gorm:"not null;default:now()"`
}

// Role is a position a branch recruits for (e.g. Software Engineer). Applications
// and per-role cycle config point at one by ID.
type Role struct {
	ID        string    `json:"id" gorm:"primaryKey;type:uuid;default:gen_random_uuid()"`
	CycleID   string    `json:"cycle_id" gorm:"type:uuid;not null;uniqueIndex:roles_cycle_id_name_key,priority:1"`
	Name      string    `json:"name" gorm:"not null;uniqueIndex:roles_cycle_id_name_key,priority:2"`
	CreatedAt time.Time `json:"created_at" gorm:"not null;default:now()"`
	Cycle     Cycle     `json:"-" gorm:"foreignKey:CycleID;references:ID;constraint:OnDelete:RESTRICT"`
}

type Cycle struct {
	ID              string          `json:"id" gorm:"primaryKey;type:uuid;default:gen_random_uuid()"`
	BranchID        string          `json:"branch_id" gorm:"type:uuid;not null;index:idx_cycles_branch"`
	Name            string          `json:"name" gorm:"not null"`
	Status          CycleStatus     `json:"status" gorm:"type:cycle_status;not null;default:draft"`
	ApplicationType ApplicationType `json:"application_type" gorm:"type:application_type;not null;default:member"`
	OpensAt         *time.Time      `json:"opens_at,omitempty"`
	ClosesAt        *time.Time      `json:"closes_at,omitempty"`
	MatchBySlot     bool            `json:"match_by_slot" gorm:"not null;default:false"`
	CreatedAt       time.Time       `json:"created_at" gorm:"not null;default:now()"`
	Branch          Branch          `json:"-" gorm:"foreignKey:BranchID;references:ID;constraint:OnDelete:RESTRICT"`
}

type ApplicationTemplate struct {
	ID             string      `json:"id" gorm:"primaryKey;type:uuid;default:gen_random_uuid()"`
	CycleID        string      `json:"cycle_id" gorm:"type:uuid;not null;uniqueIndex:application_templates_cycle_id_role_id_key,priority:1"`
	RoleID         string      `json:"role_id" gorm:"type:uuid;not null;uniqueIndex:application_templates_cycle_id_role_id_key,priority:2"`
	Title          string      `json:"title" gorm:"not null"`
	Description    *string     `json:"description,omitempty"`
	Instructions   *string     `json:"instructions,omitempty"`
	CreatedAt      time.Time   `json:"created_at" gorm:"not null;default:now()"`
	UpdatedAt      time.Time   `json:"updated_at" gorm:"not null;default:now()"`
	Status         CycleStatus `json:"status" gorm:"-"`
	ClosesAt       *time.Time  `json:"closes_at,omitempty" gorm:"-"`
	ReviewStatus   CycleStatus `json:"review_status" gorm:"-"`
	ReviewClosesAt *time.Time  `json:"review_closes_at,omitempty" gorm:"-"`
	QuestionCount  *int        `json:"question_count,omitempty" gorm:"-"`
	Cycle          Cycle       `json:"-" gorm:"foreignKey:CycleID;references:ID;constraint:OnDelete:CASCADE"`
	Role           Role        `json:"-" gorm:"foreignKey:RoleID;references:ID;constraint:OnDelete:RESTRICT"`
}

type Question struct {
	ID           string          `json:"id" gorm:"primaryKey;type:uuid;default:gen_random_uuid()"`
	CycleID      string          `json:"cycle_id" gorm:"type:uuid;not null;index:idx_questions_cycle_role,priority:1"`
	RoleID       *string         `json:"role_id,omitempty" gorm:"type:uuid;index:idx_questions_cycle_role,priority:2"`
	QuestionText string          `json:"question_text" gorm:"not null"`
	QuestionType QuestionType    `json:"question_type" gorm:"type:question_type;not null;default:long_answer"`
	IsRequired   bool            `json:"is_required" gorm:"not null;default:true"`
	DisplayOrder int             `json:"display_order" gorm:"type:integer;not null;default:0"`
	Options      json.RawMessage `json:"options,omitempty" gorm:"serializer:jsonb;type:jsonb"`
	// PageTitle, when set, means a new page starts at this question, titled
	// PageTitle. Only role-specific questions may carry one — a global
	// question (RoleID == nil) is shared across every role's form at
	// potentially different relative positions, so a page boundary on one
	// wouldn't mean the same thing for another.
	PageTitle *string   `json:"page_title,omitempty"`
	MaxWords  *int      `json:"max_words,omitempty" doc:"Word limit for a short or long answer" gorm:"type:integer;check:questions_max_words_check,max_words IS NULL OR max_words > 0"`
	ShowAsTag bool      `json:"show_as_tag" doc:"Show the applicant's answer as a tag next to their name" gorm:"not null;default:false"`
	CreatedAt time.Time `json:"created_at" gorm:"not null;default:now()"`
	Cycle     Cycle     `json:"-" gorm:"foreignKey:CycleID;references:ID;constraint:OnDelete:CASCADE"`
	Role      *Role     `json:"-" gorm:"foreignKey:RoleID;references:ID;constraint:OnDelete:RESTRICT"`
}

func (q Question) TakesWordLimit() bool {
	return q.QuestionType == QuestionShortAnswer || q.QuestionType == QuestionLongAnswer
}

type CodeChallenge struct {
	ID           string     `json:"id" gorm:"primaryKey;type:uuid;default:gen_random_uuid()"`
	CycleID      string     `json:"cycle_id" gorm:"type:uuid;not null;index:idx_code_challenges_cycle_role,priority:1"`
	RoleID       string     `json:"role_id" gorm:"type:uuid;not null;index:idx_code_challenges_cycle_role,priority:2"`
	Name         string     `json:"name" gorm:"not null"`
	ChallengeURL *string    `json:"challenge_url,omitempty"`
	Instructions *string    `json:"instructions,omitempty"`
	DueAt        *time.Time `json:"due_at,omitempty"`
	CreatedAt    time.Time  `json:"created_at" gorm:"not null;default:now()"`
	Cycle        Cycle      `json:"-" gorm:"foreignKey:CycleID;references:ID"`
	Role         Role       `json:"-" gorm:"foreignKey:RoleID;references:ID;constraint:OnDelete:RESTRICT"`
}

// CycleRoleSummary reports one applicant role's template counts within a
// cycle: how many questions apply to it (role-specific plus global,
// role IS NULL), how many code challenges, and how many applications have
// been submitted. Computed via COUNT queries rather than requiring callers to
// fetch the full row sets just to take their length.
type CycleRoleSummary struct {
	CycleID         string      `json:"cycle_id"`
	RoleID          string      `json:"role_id"`
	Title           string      `json:"title" doc:"The application form's title"`
	Status          CycleStatus `json:"status" doc:"Whether the role's applications are open"`
	QuestionCount   int         `json:"question_count"`
	ChallengeCount  int         `json:"challenge_count"`
	SubmissionCount int         `json:"submission_count"`
	ScriptQuestions int         `json:"script_questions"`
	ScriptWritten   bool        `json:"script_written" doc:"A chief has saved the interview script, and it has an opening or a question"`
}

type Applicant struct {
	NUID           string        `json:"nuid"`
	Email          string        `json:"email"`
	FullName       string        `json:"full_name"`
	GithubUsername *string       `json:"github_username,omitempty"`
	GraduationYear *int          `json:"graduation_year,omitempty"`
	Major          *string       `json:"major,omitempty"`
	CreatedAt      time.Time     `json:"created_at"`
	UpdatedAt      time.Time     `json:"updated_at"`
	Returner       bool          `json:"returner"`
	ReturnerKind   *ReturnerKind `json:"returner_kind,omitempty"`
}

// Applicants were merged into the users table.
func (Applicant) TableName() string { return "users" }

type Application struct {
	ID           string           `json:"id" gorm:"primaryKey;type:uuid;default:gen_random_uuid()"`
	CycleID      string           `json:"cycle_id" gorm:"type:uuid;not null;index:idx_applications_cycle;uniqueIndex:applications_cycle_id_user_nuid_role_key,priority:1;index:idx_applications_cycle_role_stage,priority:1"`
	UserNUID     string           `json:"user_nuid" gorm:"not null;index:idx_applications_user;uniqueIndex:applications_cycle_id_user_nuid_role_key,priority:2"`
	RoleID       string           `json:"role_id" gorm:"type:uuid;not null;uniqueIndex:applications_cycle_id_user_nuid_role_key,priority:3;index:idx_applications_cycle_role_stage,priority:2"`
	Stage        ApplicationStage `json:"stage" gorm:"type:application_stage;not null;default:draft;index:idx_applications_stage;index:idx_applications_cycle_role_stage,priority:3"`
	Availability json.RawMessage  `json:"availability,omitempty" gorm:"serializer:jsonb;type:jsonb"`
	ResumeURL    *string          `json:"resume_url,omitempty"`
	// SubmittedAt is nil until the applicant actually submits (draft ->
	// submitted); it is not the row's creation time.
	SubmittedAt *time.Time `json:"submitted_at,omitempty"`
	UpdatedAt   time.Time  `json:"updated_at" gorm:"not null;default:now()"`
	// TagIDs reference cycle_tags in this application's cycle. A uuid[] has no
	// foreign key, so the tag handlers keep it consistent.
	TagIDs   []string   `json:"tag_ids" gorm:"serializer:pgarray;type:uuid[];not null;default:'{}';index:idx_applications_tag_ids,type:gin;check:applications_tag_ids_max,cardinality(tag_ids) <= 3"`
	ClosesAt *time.Time `json:"closes_at,omitempty" gorm:"-"`
	// Read-only: lists select them, GET fills them for staff. Never stored.
	Returner     bool          `json:"returner" gorm:"->;-:migration" doc:"Been in Generate: flagged by hand or accepted in an earlier cycle"`
	RoleReturner bool          `json:"role_returner" gorm:"->;-:migration" doc:"Accepted for a role of the same name in an earlier cycle of this branch"`
	ReturnerKind *ReturnerKind `json:"returner_kind" gorm:"->;-:migration" nullable:"true" doc:"Hand-set kind, else generate for anyone accepted in an earlier cycle"`
	Cycle        Cycle         `json:"-" gorm:"foreignKey:CycleID;references:ID"`
	User         User          `json:"-" gorm:"foreignKey:UserNUID;references:NUID"`
	Role         Role          `json:"-" gorm:"foreignKey:RoleID;references:ID;constraint:OnDelete:RESTRICT"`
}

// CycleTag is one entry in a cycle's tag catalog, attachable to applications.
type CycleTag struct {
	ID        string    `json:"id" gorm:"primaryKey;type:uuid;default:gen_random_uuid()"`
	CycleID   string    `json:"cycle_id" gorm:"type:uuid;not null;uniqueIndex:cycle_tags_cycle_id_name_key,priority:1"`
	Name      string    `json:"name" gorm:"not null;uniqueIndex:cycle_tags_cycle_id_name_key,priority:2"`
	Color     string    `json:"color" gorm:"not null"`
	CreatedAt time.Time `json:"created_at" gorm:"not null;default:now()"`
	Cycle     Cycle     `json:"-" gorm:"foreignKey:CycleID;references:ID;constraint:OnDelete:CASCADE"`
}

// ApplicationSummary bundles an application with its applicant's display name
// and email (not a table) — spares reviewer-facing list views a separate
// per-application lookup against /applicants just to show who applied.
type ApplicationSummary struct {
	Application
	FullName string `json:"full_name"`
	Email    string `json:"email"`
}

type WrittenAnswer struct {
	ID            string          `json:"id" gorm:"primaryKey;type:uuid;default:gen_random_uuid()"`
	ApplicationID string          `json:"application_id" gorm:"type:uuid;not null;index:idx_written_answers_app;uniqueIndex:written_answers_application_id_question_id_key,priority:1"`
	QuestionID    string          `json:"question_id" gorm:"type:uuid;not null;uniqueIndex:written_answers_application_id_question_id_key,priority:2;index:idx_written_answers_question"`
	AnswerText    *string         `json:"answer_text,omitempty"`
	AnswerOptions json.RawMessage `json:"answer_options,omitempty" gorm:"serializer:jsonb;type:jsonb"`
	// AnswerFilePath/AnswerFileName let a `url`-type question be answered by
	// uploading a PDF instead of typing a link. AnswerFilePath is the opaque
	// Supabase Storage object key; AnswerFileName is the original filename,
	// kept separately for display since the storage path doesn't encode it.
	AnswerFilePath *string     `json:"answer_file_path,omitempty"`
	AnswerFileName *string     `json:"answer_file_name,omitempty"`
	SubmittedAt    time.Time   `json:"submitted_at" gorm:"not null;default:now()"`
	Application    Application `json:"-" gorm:"foreignKey:ApplicationID;references:ID;constraint:OnDelete:CASCADE"`
	Question       Question    `json:"-" gorm:"foreignKey:QuestionID;references:ID"`
}

type CodeSubmission struct {
	ID             string          `json:"id" gorm:"primaryKey;type:uuid;default:gen_random_uuid()"`
	ApplicationID  string          `json:"application_id" gorm:"type:uuid;not null;index:idx_code_submissions_app;uniqueIndex:code_submissions_application_id_challenge_id_key,priority:1"`
	ChallengeID    string          `json:"challenge_id" gorm:"type:uuid;not null;uniqueIndex:code_submissions_application_id_challenge_id_key,priority:2"`
	SubmissionURL  string          `json:"submission_url" gorm:"not null"`
	SubmittedAt    time.Time       `json:"submitted_at" gorm:"not null;default:now()"`
	RawScore       *float64        `json:"raw_score,omitempty" gorm:"type:numeric"`
	ScoreDetails   json.RawMessage `json:"score_details,omitempty" gorm:"serializer:jsonb;type:jsonb"`
	ScoreUpdatedAt *time.Time      `json:"score_updated_at,omitempty"`
	Application    Application     `json:"-" gorm:"foreignKey:ApplicationID;references:ID;constraint:OnDelete:CASCADE"`
	Challenge      CodeChallenge   `json:"-" gorm:"foreignKey:ChallengeID;references:ID"`
}
