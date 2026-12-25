package models

import "github.com/danielgtaylor/huma/v2"

// The enum types implement huma.SchemaProvider so that, wherever they appear in
// request/response bodies, the generated OpenAPI renders them as a string with
// an explicit `enum` list rather than a plain string.

func enumSchema(values ...string) *huma.Schema {
	enum := make([]any, len(values))
	for i, v := range values {
		enum[i] = v
	}
	return &huma.Schema{Type: huma.TypeString, Enum: enum}
}

func (ApplicationStage) Schema(huma.Registry) *huma.Schema {
	return enumSchema(
		string(StageDraft), string(StageSubmitted), string(StageLeadReview), string(StageChiefReview),
		string(StageInterview), string(StageInterviewScheduled), string(StageInterviewConducted),
		string(StageInterviewReview), string(StageSelection),
		string(StageAccepted), string(StageRejected), string(StageWithdrawn),
	)
}

func (UserRole) Schema(huma.Registry) *huma.Schema {
	return enumSchema(string(UserRoleApplicant), string(UserRoleAdmin))
}

func (CycleStaffRole) Schema(huma.Registry) *huma.Schema {
	return enumSchema(string(CycleStaffLead), string(CycleStaffChief))
}

func (ApplicationType) Schema(huma.Registry) *huma.Schema {
	return enumSchema(
		string(ApplicationTypeMember), string(ApplicationTypeLead), string(ApplicationTypeChief),
	)
}

func (InterviewRating) Schema(huma.Registry) *huma.Schema {
	return enumSchema(
		string(RatingDoNotHire), string(RatingNeutral), string(RatingGood), string(RatingGreat), string(RatingMustHire),
	)
}

func (ChiefVote) Schema(huma.Registry) *huma.Schema {
	return enumSchema(
		string(VoteStrongInterview), string(VoteInterview), string(VoteNeutral),
		string(VoteNoInterview), string(VoteStrongNoInterview),
	)
}

func (QuestionType) Schema(huma.Registry) *huma.Schema {
	return enumSchema(
		string(QuestionShortAnswer), string(QuestionLongAnswer),
		string(QuestionMultipleChoice), string(QuestionCheckbox),
		string(QuestionDropdown), string(QuestionURL), string(QuestionFile),
		string(QuestionURLOrFile), string(QuestionScore),
	)
}

func (CycleStatus) Schema(huma.Registry) *huma.Schema {
	return enumSchema(
		string(CycleDraft), string(CycleOpen), string(CycleClosed), string(CycleArchived),
	)
}

func (DecisionKind) Schema(huma.Registry) *huma.Schema {
	return enumSchema(
		string(DecisionRejectionPostInterview), string(DecisionRejectionGeneric),
	)
}

func (DecisionStatus) Schema(huma.Registry) *huma.Schema {
	return enumSchema(
		string(DecisionPending), string(DecisionReady), string(DecisionSent),
	)
}

func (CutoffMode) Schema(huma.Registry) *huma.Schema {
	return enumSchema(string(CutoffMinScore), string(CutoffTopN), string(CutoffChiefVotes))
}

func (ReturnerKind) Schema(huma.Registry) *huma.Schema {
	return enumSchema(
		string(Returner), string(ReturnerSoftware), string(ReturnerData), string(ReturnerGames),
		string(ReturnerHardware), string(ReturnerOrgStrat),
	)
}
