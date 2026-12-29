package reviewranking

import "github.com/GenerateNU/apportal/backend/internal/models"

type AppRow struct {
	ID    string
	Stage models.ApplicationStage
}

// ScoreRow is one score from a submitted written review.
type ScoreRow struct {
	ApplicationID    string
	ReviewerNUID     string
	ReviewQuestionID string
	Score            int
	ScoreMin         int
	ScoreMax         int
	Ranked           bool
	Option           string
}

// Routing is an opening's routed options, in question order, and each applicant's picks.
type Routing struct {
	Options   []string
	Picked    map[string][]string
	Interview map[string][]string
}

type OpeningInput struct {
	ID     string `path:"id" doc:"Cycle ID"`
	RoleID string `query:"role_id" required:"true" doc:"Applicant role"`
}

type RankingOutput struct {
	Body models.ReviewRanking
}

type CutoffInput struct {
	ID     string `path:"id" doc:"Cycle ID"`
	RoleID string `query:"role_id" required:"true" doc:"Applicant role"`
	Option string `query:"option" doc:"The routed option's cutoff; empty for the unsplit one"`
}

type PutCutoffInput struct {
	ID     string `path:"id" doc:"Cycle ID"`
	RoleID string `query:"role_id" required:"true" doc:"Applicant role"`
	Option string `query:"option" doc:"The routed option's cutoff; empty for the unsplit one"`
	Body   struct {
		Mode  models.CutoffMode `json:"mode"`
		Value float64           `json:"value" doc:"top_n: a whole number >= 0; min_score: any finite normalized score; chief_votes: a whole number >= 1"`
	}
}

type CutoffOutput struct {
	Body models.ReviewCutoff
}

type PutOverrideInput struct {
	ID   string `path:"id" doc:"Application ID"`
	Body struct {
		Included bool `json:"included" doc:"true adds the application to the shortlist, false removes it"`
	}
}

type OverrideOutput struct {
	Body models.ReviewCutoffOverride
}

type AdvanceInput struct {
	ID     string `path:"id" doc:"Cycle ID"`
	RoleID string `query:"role_id" required:"true" doc:"Applicant role"`
	Body   *AdvanceBody
}

type AdvanceBody struct {
	ApplicationIDs   []string            `json:"application_ids,omitempty" maxItems:"200" doc:"Defaults to everyone on the shortlist; each must be on it"`
	InterviewOptions map[string][]string `json:"interview_options,omitempty" doc:"Application ID to the routed options they interview for, one interview each. Unset: every option they passed"`
	KeepRest         bool                `json:"keep_rest,omitempty" doc:"Leave everyone not advanced in review instead of rejecting them once reviews are in"`
}

type SetInterviewRouteInput struct {
	ID   string `path:"id" doc:"Application ID"`
	Body struct {
		Options []string `json:"options" maxItems:"20" doc:"The applicant's routed options to interview for, one interview each; empty clears them"`
	}
}

type InterviewRouteOutput struct {
	Body struct {
		Options []string `json:"options"`
	}
}

func (in *AdvanceInput) keepRest() bool { return in.Body != nil && in.Body.KeepRest }

func (in *AdvanceInput) interviewOptions() map[string][]string {
	if in.Body == nil {
		return nil
	}
	return in.Body.InterviewOptions
}

func (in *AdvanceInput) applicationIDs() []string {
	if in.Body == nil {
		return nil
	}
	return in.Body.ApplicationIDs
}

type AdvanceOutput struct {
	Body struct {
		Moved []string `json:"moved" doc:"Applications moved forward; anyone already past review is left alone"`
	}
}

type SkipReviewInput struct {
	ID   string `path:"id" doc:"Cycle ID"`
	Body struct {
		ApplicationIDs []string `json:"application_ids" minItems:"1" maxItems:"200" doc:"Applicants still in review, from any opening"`
	}
}
