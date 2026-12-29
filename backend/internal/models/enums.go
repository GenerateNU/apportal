package models

import "slices"

// Enum types mirror the Postgres ENUMs defined in the init migration.
// They are plain strings so they encode/decode cleanly to JSON and SQL.

type ApplicationStage string

const (
	StageDraft       ApplicationStage = "draft"
	StageSubmitted   ApplicationStage = "submitted"
	StageLeadReview  ApplicationStage = "lead_review"
	StageChiefReview ApplicationStage = "chief_review"
	// StageInterview is a generic manual "Interview" bucket, distinct from the
	// granular interview_scheduled/conducted/review stages that the interview
	// assignment/recording-review flows drive automatically.
	StageInterview          ApplicationStage = "interview"
	StageInterviewScheduled ApplicationStage = "interview_scheduled"
	StageInterviewConducted ApplicationStage = "interview_conducted"
	StageInterviewReview    ApplicationStage = "interview_review"
	StageSelection          ApplicationStage = "selection"
	StageAccepted           ApplicationStage = "accepted"
	StageRejected           ApplicationStage = "rejected"
	StageWithdrawn          ApplicationStage = "withdrawn"
)

func (s ApplicationStage) Valid() bool {
	switch s {
	case StageDraft, StageSubmitted, StageLeadReview, StageChiefReview, StageInterview, StageInterviewScheduled,
		StageInterviewConducted, StageInterviewReview, StageSelection,
		StageAccepted, StageRejected, StageWithdrawn:
		return true
	}
	return false
}

// UserRole is a global role. Lead and chief are per cycle (CycleStaffRole).
type UserRole string

const (
	UserRoleApplicant UserRole = "applicant"
	UserRoleAdmin     UserRole = "admin"
)

func (r UserRole) Valid() bool {
	switch r {
	case UserRoleApplicant, UserRoleAdmin:
		return true
	}
	return false
}

// CycleStaffRole is a user's role on one cycle's staff.
type CycleStaffRole string

const (
	CycleStaffLead  CycleStaffRole = "lead"
	CycleStaffChief CycleStaffRole = "chief"
)

func (r CycleStaffRole) Valid() bool {
	return r == CycleStaffLead || r == CycleStaffChief
}

// InterviewRating is the qualitative verdict interviewers and recording
// reviewers give. Written reviews use numeric scores instead.
type InterviewRating string

const (
	RatingDoNotHire InterviewRating = "do_not_hire"
	RatingNeutral   InterviewRating = "neutral"
	RatingGood      InterviewRating = "good"
	RatingGreat     InterviewRating = "great"
	RatingMustHire  InterviewRating = "must_hire"
)

// Rank orders ratings worst to best; 0 for none.
func (r InterviewRating) Rank() int {
	return slices.Index([]InterviewRating{RatingDoNotHire, RatingNeutral, RatingGood, RatingGreat, RatingMustHire}, r) + 1
}

func (r InterviewRating) Valid() bool {
	switch r {
	case RatingDoNotHire, RatingNeutral, RatingGood, RatingGreat, RatingMustHire:
		return true
	}
	return false
}

// ChiefVote is a chief's individual read on whether an application should
// advance to interview — each chief on an application casts their own; the
// final advance/reject call is a separate step (changing the application's
// stage) made after discussing the votes.
type ChiefVote string

const (
	VoteStrongInterview   ChiefVote = "strong_interview"
	VoteInterview         ChiefVote = "interview"
	VoteNeutral           ChiefVote = "neutral"
	VoteNoInterview       ChiefVote = "no_interview"
	VoteStrongNoInterview ChiefVote = "strong_no_interview"
)

func (v ChiefVote) Valid() bool {
	switch v {
	case VoteStrongInterview, VoteInterview, VoteNeutral, VoteNoInterview, VoteStrongNoInterview:
		return true
	}
	return false
}

// ApplicationType is what a cycle is recruiting for.
type ApplicationType string

const (
	ApplicationTypeMember ApplicationType = "member"
	ApplicationTypeLead   ApplicationType = "lead"
	ApplicationTypeChief  ApplicationType = "chief"
)

func (t ApplicationType) Valid() bool {
	switch t {
	case ApplicationTypeMember, ApplicationTypeLead, ApplicationTypeChief:
		return true
	}
	return false
}

type QuestionType string

const (
	QuestionShortAnswer    QuestionType = "short_answer"
	QuestionLongAnswer     QuestionType = "long_answer"
	QuestionMultipleChoice QuestionType = "multiple_choice"
	QuestionCheckbox       QuestionType = "checkbox"
	QuestionDropdown       QuestionType = "dropdown"
	QuestionURL            QuestionType = "url"
	QuestionFile           QuestionType = "file"
	QuestionURLOrFile      QuestionType = "url_or_file"
	// QuestionScore is a numeric rating on the review question's own scale.
	QuestionScore QuestionType = "score"
)

func (q QuestionType) Valid() bool {
	switch q {
	case QuestionShortAnswer, QuestionLongAnswer, QuestionMultipleChoice,
		QuestionCheckbox, QuestionDropdown, QuestionURL, QuestionFile, QuestionURLOrFile, QuestionScore:
		return true
	}
	return false
}

func (q QuestionType) TakesLink() bool {
	return q == QuestionURL || q == QuestionURLOrFile
}

func (q QuestionType) TakesFile() bool {
	return q == QuestionFile || q == QuestionURLOrFile
}

func (q QuestionType) ApplicationOnly() bool {
	return q == QuestionFile || q == QuestionURLOrFile
}

// ReviewKind identifies which stage's reviews a chief releases/hides. It is the
// discriminator on the review_releases table (not a Postgres ENUM; the table
// uses a CHECK constraint).
type ReviewKind string

const (
	ReviewKindWritten   ReviewKind = "written"   // lead written reviews
	ReviewKindRecording ReviewKind = "recording" // interview recording reviews
)

func (k ReviewKind) Valid() bool {
	switch k {
	case ReviewKindWritten, ReviewKindRecording:
		return true
	}
	return false
}

type CycleStatus string

const (
	CycleDraft    CycleStatus = "draft"
	CycleOpen     CycleStatus = "open"
	CycleClosed   CycleStatus = "closed"
	CycleArchived CycleStatus = "archived"
)

func (c CycleStatus) Valid() bool {
	switch c {
	case CycleDraft, CycleOpen, CycleClosed, CycleArchived:
		return true
	}
	return false
}

// CutoffMode is how a review cutoff picks the shortlist.
type CutoffMode string

const (
	CutoffMinScore CutoffMode = "min_score"
	CutoffTopN     CutoffMode = "top_n"
	// CutoffChiefVotes passes anyone with at least Value chief votes for an interview.
	CutoffChiefVotes CutoffMode = "chief_votes"
)

func (m CutoffMode) Valid() bool {
	return m == CutoffMinScore || m == CutoffTopN || m == CutoffChiefVotes
}

type ReturnerKind string

const (
	Returner         ReturnerKind = "generate"
	ReturnerSoftware ReturnerKind = "software"
	ReturnerData     ReturnerKind = "data"
	ReturnerGames    ReturnerKind = "games"
	ReturnerHardware ReturnerKind = "hardware"
	ReturnerOrgStrat ReturnerKind = "orgstrat"
)

func (k ReturnerKind) Valid() bool {
	switch k {
	case Returner, ReturnerSoftware, ReturnerData, ReturnerGames, ReturnerHardware, ReturnerOrgStrat:
		return true
	}
	return false
}
