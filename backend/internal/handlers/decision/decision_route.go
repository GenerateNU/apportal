package decision

import (
	"net/http"

	"github.com/GenerateNU/apportal/backend/internal/handlers/interview"
	"github.com/GenerateNU/apportal/backend/internal/handlers/interviewassignment"
	"github.com/GenerateNU/apportal/backend/internal/handlers/role"
	"github.com/GenerateNU/apportal/backend/internal/handlers/writtenreview"
	"github.com/danielgtaylor/huma/v2"
	"gorm.io/gorm"

	"github.com/GenerateNU/apportal/backend/internal/access"
	"github.com/GenerateNU/apportal/backend/internal/workflow"
)

func Route(api huma.API, db *gorm.DB) {
	decisionDB := NewDecisionDB(db)
	interviewDB := interview.NewInterviewDB(db)
	interviewAssignmentDB := interviewassignment.NewInterviewAssignmentDB(db)
	writtenReviewDB := writtenreview.NewWrittenReviewDB(db)
	s := &decisionService{workflow: workflow.NewService(db), access: access.NewChecker(db), decisionDB: decisionDB, interviewDB: interviewDB, interviewAssignmentDB: interviewAssignmentDB, writtenReviewDB: writtenReviewDB, roleDB: role.NewRoleDB(db)}

	huma.Register(api, huma.Operation{
		OperationID: "list-decision-templates",
		Method:      http.MethodGet,
		Path:        "/cycles/{id}/decision-templates",
		Summary:     "A cycle's rejection letter templates for one role",
		Description: "Reviewer only. ?role_id= selects the role (required). Returns both kinds, creating default-content rows on first access.",
		Tags:        []string{"Decisions"},
		Errors:      []int{http.StatusUnauthorized, http.StatusUnprocessableEntity},
	}, s.listTemplates)

	huma.Register(api, huma.Operation{
		OperationID: "update-decision-template",
		Method:      http.MethodPut,
		Path:        "/cycles/{id}/decision-templates",
		Summary:     "Replace one rejection letter template",
		Description: "Chief only. ?role_id= and ?kind= select which letter (both required). Replaces subject and body together — there is no partial update.",
		Tags:        []string{"Decisions"},
		Errors:      []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusUnprocessableEntity},
	}, s.updateTemplate)

	huma.Register(api, huma.Operation{
		OperationID: "list-decisions",
		Method:      http.MethodGet,
		Path:        "/cycles/{id}/decisions",
		Summary:     "Every applicant in a cycle who is getting a rejection",
		Description: "Reviewer only. Excludes accepted, withdrawn, and unsubmitted applications. Each row carries the applicant, which letter applies, who owes the feedback, and whatever has been written — the page needs no per-applicant follow-up.",
		Tags:        []string{"Decisions"},
		Errors:      []int{http.StatusUnauthorized, http.StatusUnprocessableEntity},
	}, s.list)

	huma.Register(api, huma.Operation{
		OperationID: "list-decision-context",
		Method:      http.MethodGet,
		Path:        "/decisions/context",
		Summary:     "The review history behind a batch of decisions",
		Description: "Reviewer only. ?application_ids= is comma-separated. Returns each applicant's interview write-up, recording reviews, and lead written reviews — the material an interviewer draws on to write feedback. Blind review still applies: a lead sees only their own written review, and peers' recording comments are withheld, until a chief releases the cycle's reviews. Leads only get applicants they interviewed.",
		Tags:        []string{"Decisions"},
		Errors:      []int{http.StatusUnauthorized, http.StatusUnprocessableEntity},
	}, s.context)

	huma.Register(api, huma.Operation{
		OperationID: "upsert-decision",
		Method:      http.MethodPut,
		Path:        "/applications/{id}/decision",
		Summary:     "Write an applicant's decision feedback",
		Description: "The assigned interviewer may write feedback and compliments for their own applicants. Chiefs may additionally change the kind, override the whole message, and mark it sent.",
		Tags:        []string{"Decisions"},
		Errors:      []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusUnprocessableEntity},
	}, s.upsert)

	huma.Register(api, huma.Operation{
		OperationID: "mark-decisions-sent",
		Method:      http.MethodPost,
		Path:        "/cycles/{id}/decisions/sent",
		Summary:     "Mark no-interview letters sent",
		Description: "Chief only. Marks each listed no-interview letter sent and rejects the applicant, in one transaction. Post-interview letters and ones already sent are skipped.",
		Tags:        []string{"Decisions"},
		Errors:      []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusConflict, http.StatusUnprocessableEntity},
	}, s.markSent)

	huma.Register(api, huma.Operation{
		OperationID:   "reject-application",
		Method:        http.MethodPost,
		Path:          "/applications/{id}/reject",
		Summary:       "Reject one applicant now",
		Description:   "Chief only. Moves the applicant to rejected and drops their unfinished review and interview assignments. Their letter waits on the Feedback page; nothing is sent.",
		Tags:          []string{"Decisions"},
		DefaultStatus: http.StatusNoContent,
		Errors:        []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusConflict, http.StatusUnprocessableEntity},
	}, s.reject)

	huma.Register(api, huma.Operation{
		OperationID:   "set-application-stage",
		Method:        http.MethodPut,
		Path:          "/applications/{id}/stage",
		Summary:       "Set an applicant's stage by hand",
		Description:   "Chief only. Moves to any stage but draft or accepted, across steps and in or out of rejected or withdrawn. Rejecting leaves a letter on the Feedback page; withdrawing drops unfinished assignments. Frozen steps need confirm_override=true.",
		Tags:          []string{"Decisions"},
		DefaultStatus: http.StatusNoContent,
		Errors:        []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusConflict, http.StatusUnprocessableEntity},
	}, s.setStage)

	huma.Register(api, huma.Operation{
		OperationID: "reject-applications",
		Method:      http.MethodPost,
		Path:        "/rejections",
		Summary:     "Reject several applicants now",
		Description: "Chief only. Same as rejecting each one, in a single transaction: all are rejected or none are.",
		Tags:        []string{"Decisions"},
		Errors:      []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusConflict, http.StatusUnprocessableEntity},
	}, s.rejectMany)

	huma.Register(api, huma.Operation{
		OperationID:   "unreject-application",
		Method:        http.MethodDelete,
		Path:          "/applications/{id}/reject",
		Summary:       "Undo rejecting one applicant",
		Description:   "Chief only. Returns the applicant to the stage they were rejected from, if their letter isn't marked sent. Dropped assignments aren't restored.",
		Tags:          []string{"Decisions"},
		DefaultStatus: http.StatusNoContent,
		Errors:        []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusConflict, http.StatusUnprocessableEntity},
	}, s.unreject)
}
