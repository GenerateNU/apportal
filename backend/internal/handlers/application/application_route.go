package application

import (
	"net/http"

	"github.com/danielgtaylor/huma/v2"
	"gorm.io/gorm"

	"github.com/GenerateNU/apportal/backend/internal/handlers/answer"
	"github.com/GenerateNU/apportal/backend/internal/handlers/applicationtemplate"
	"github.com/GenerateNU/apportal/backend/internal/handlers/challenge"
	"github.com/GenerateNU/apportal/backend/internal/handlers/codesubmission"
	"github.com/GenerateNU/apportal/backend/internal/handlers/question"
	"github.com/GenerateNU/apportal/backend/internal/handlers/role"
	"github.com/GenerateNU/apportal/backend/internal/workflow"

	"github.com/GenerateNU/apportal/backend/internal/access"
)

func Route(api huma.API, db *gorm.DB) {
	applicationDB := NewApplicationDB(db)
	applicationTemplateDB := applicationtemplate.NewApplicationTemplateDB(db)
	challengeDB := challenge.NewChallengeDB(db)
	codeSubmissionDB := codesubmission.NewCodeSubmissionDB(db)
	questionDB := question.NewQuestionDB(db)

	registerApplication(api, &applicationService{access: access.NewChecker(db), applicationDB: applicationDB, applicationTemplateDB: applicationTemplateDB, answers: answer.NewAnswerDB(db), workflow: workflow.NewService(db), challengeDB: challengeDB, codeSubmissionDB: codeSubmissionDB, questionDB: questionDB, roleDB: role.NewRoleDB(db)})
}

func registerApplication(api huma.API, s *applicationService) {
	huma.Register(api, huma.Operation{
		OperationID:   "create-application",
		Method:        http.MethodPost,
		Path:          "/applications",
		Summary:       "Submit an application",
		Description:   "One application per applicant, role, and cycle.",
		Tags:          []string{"Applications"},
		DefaultStatus: http.StatusCreated,
		Errors:        []int{http.StatusConflict, http.StatusForbidden},
	}, s.create)

	huma.Register(api, huma.Operation{
		OperationID: "get-application",
		Method:      http.MethodGet,
		Path:        "/applications/{id}",
		Summary:     "Get an application",
		Tags:        []string{"Applications"},
		Errors:      []int{http.StatusNotFound},
	}, s.get)

	huma.Register(api, huma.Operation{
		OperationID: "list-cycle-applications",
		Method:      http.MethodGet,
		Path:        "/cycles/{id}/applications",
		Summary:     "List a cycle's applications",
		Description: "Reviewer only. Filter by position, stage, answers, ratings, tags, returner, search, interview form answers and interview scores.",
		Tags:        []string{"Applications"},
		Errors:      []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusUnprocessableEntity},
	}, s.listCycle)

	huma.Register(api, huma.Operation{
		OperationID: "list-assignments",
		Method:      http.MethodGet,
		Path:        "/cycles/{id}/assignments",
		Summary:     "List someone's assignments in a cycle",
		Description: "Your own written reviews, interviews, or recording reviews in the cycle. Chiefs and admins may pass nuid to see someone else's.",
		Tags:        []string{"Applications"},
		Errors:      []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusUnprocessableEntity},
	}, s.listAssignments)

	huma.Register(api, huma.Operation{
		OperationID: "list-my-applications",
		Method:      http.MethodGet,
		Path:        "/my-applications",
		Summary:     "List your own applications",
		Description: "Across every cycle, drafts included, with the outcome and tags hidden until they're released to you.",
		Tags:        []string{"Applications"},
		Errors:      []int{http.StatusUnauthorized, http.StatusUnprocessableEntity},
	}, s.listMine)

	huma.Register(api, huma.Operation{
		OperationID: "update-application",
		Method:      http.MethodPatch,
		Path:        "/applications/{id}",
		Summary:     "Update an application",
		Description: "Set resume_url or availability, submit a draft, or change the stage within its workflow step or to an outcome (accepted, rejected, withdrawn). Withdrawing also drops unfinished review and interview assignments. Moving into another step goes through the workflow advance; changes in a frozen step are an override chiefs and admins confirm with confirm_override=true.",
		Tags:        []string{"Applications"},
		Errors:      []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusConflict, http.StatusUnprocessableEntity},
	}, s.update)

	huma.Register(api, huma.Operation{
		OperationID: "update-application-stages",
		Method:      http.MethodPatch,
		Path:        "/applications",
		Summary:     "Move applications to a stage",
		Description: "Moves several submitted applications at once, all or none, under the same workflow rules as a single stage change.",
		Tags:        []string{"Applications"},
		Errors:      []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusConflict, http.StatusUnprocessableEntity},
	}, s.updateStages)

	huma.Register(api, huma.Operation{
		OperationID:   "delete-application",
		Method:        http.MethodDelete,
		Path:          "/applications/{id}",
		Summary:       "Discard a draft application",
		Description:   "Applicant only, and only while still a draft.",
		Tags:          []string{"Applications"},
		DefaultStatus: http.StatusNoContent,
		Errors:        []int{http.StatusUnauthorized, http.StatusNotFound},
	}, s.delete)

	huma.Register(api, huma.Operation{
		OperationID: "set-applicant-returner",
		Method:      http.MethodPut,
		Path:        "/applications/{id}/returner",
		Summary:     "Set how an applicant has been in Generate, for this application",
		Description: "Chief only. Sets the returner kind on this application only (null clears it); each of a person's applications has its own. History from earlier cycles still counts as a returner when it's cleared.",
		Tags:        []string{"Applications"},
		Errors:      []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusUnprocessableEntity},
	}, s.setReturner)
}
