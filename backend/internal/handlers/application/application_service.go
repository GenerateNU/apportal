package application

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strings"

	"github.com/GenerateNU/apportal/backend/internal/handlers/answer"

	"github.com/danielgtaylor/huma/v2"
	"github.com/google/uuid"

	"github.com/GenerateNU/apportal/backend/internal/handlers/applicationtemplate"
	"github.com/GenerateNU/apportal/backend/internal/handlers/challenge"
	"github.com/GenerateNU/apportal/backend/internal/handlers/codesubmission"
	"github.com/GenerateNU/apportal/backend/internal/handlers/question"
	"github.com/GenerateNU/apportal/backend/internal/handlers/role"
	"github.com/GenerateNU/apportal/backend/internal/middleware"
	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/utils"
	"github.com/GenerateNU/apportal/backend/internal/workflow"

	"github.com/GenerateNU/apportal/backend/internal/access"
)

type applicationService struct {
	answers               *answer.AnswerDB
	access                *access.Checker
	applicationDB         *ApplicationDB
	applicationTemplateDB *applicationtemplate.ApplicationTemplateDB
	challengeDB           *challenge.ChallengeDB
	codeSubmissionDB      *codesubmission.CodeSubmissionDB
	questionDB            *question.QuestionDB
	roleDB                *role.RoleDB
	workflow              *workflow.Service
}

func (s *applicationService) create(ctx context.Context, in *CreateApplicationInput) (*ApplicationOutput, error) {
	actor, ok := middleware.ActorFrom(ctx)
	if !ok || actor.NUID == "" {
		return nil, huma.Error401Unauthorized("authentication required")
	}
	if err := role.RequireCycleRole(ctx, s.roleDB, in.Body.CycleID, in.Body.RoleID); err != nil {
		return nil, err
	}
	if err := s.access.RequireOpenForm(ctx, in.Body.CycleID, in.Body.RoleID); err != nil {
		return nil, err
	}

	if _, err := s.applicationTemplateDB.GetOrCreateApplicationTemplate(ctx, in.Body.CycleID, in.Body.RoleID); err != nil {
		return nil, utils.StoreErr(err)
	}
	if err := s.workflow.RequireOpeningWorkEditable(ctx, in.Body.CycleID, in.Body.RoleID, workflow.WorkApplication); err != nil {
		return nil, err
	}

	app, err := s.applicationDB.CreateApplication(ctx, ApplicationCreate{
		CycleID:      in.Body.CycleID,
		UserNUID:     actor.NUID,
		RoleID:       in.Body.RoleID,
		Availability: in.Body.Availability,
		ResumeURL:    in.Body.ResumeURL,
	})
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	return &ApplicationOutput{Body: app}, nil
}

func (s *applicationService) get(ctx context.Context, in *ApplicationIDInput) (*ApplicationOutput, error) {
	if err := s.access.CanApplication(ctx, access.ViewApplication, in.ID); err != nil {
		return nil, err
	}
	app, err := s.applicationDB.GetApplication(ctx, in.ID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	if actor, ok := middleware.ActorFrom(ctx); ok && actor.NUID == app.UserNUID {
		if err := s.ownerView(ctx, &app); err != nil {
			return nil, utils.StoreErr(err)
		}
	} else if err := s.applicationDB.FillReturner(ctx, &app); err != nil {
		return nil, utils.StoreErr(err)
	}
	return &ApplicationOutput{Body: app}, nil
}

func (s *applicationService) dropLockedColumns(ctx context.Context, cycle access.CycleAccess, cycleID string, filter *ApplicationFilter, columns []ListColumn) ([]ListColumn, []string, error) {
	sortLocked := filter.Sort != nil && preferenceListColumn(filter.Sort.Column)
	if !sortLocked && !slices.ContainsFunc(columns, preferenceListColumn) {
		return columns, nil, nil
	}
	r, err := s.access.ReadablePreferenceLists(ctx, cycle, cycleID)
	if err != nil {
		return nil, nil, err
	}
	kept := make([]ListColumn, 0, len(columns))
	locked := []string{}
	for _, c := range columns {
		if lockedColumn(c, r) {
			locked = append(locked, c.Key)
		} else {
			kept = append(kept, c)
		}
	}
	if sortLocked && lockedColumn(filter.Sort.Column, r) {
		if !slices.Contains(locked, filter.Sort.Column.Key) {
			locked = append(locked, filter.Sort.Column.Key)
		}
		filter.Sort = nil
	}
	return kept, locked, nil
}

func (s *applicationService) listCycle(ctx context.Context, in *ListCycleApplicationsInput) (*ApplicationsOutput, error) {
	cycle, err := s.access.Cycle(ctx, in.ID)
	if err != nil {
		return nil, err
	}
	if err := cycle.Can(access.ReviewCycle); err != nil {
		return nil, err
	}
	filter, columns, err := s.applicationDB.cycleListFilter(ctx, in.ID, in.CycleListQuery)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	columns, locked, err := s.dropLockedColumns(ctx, cycle, in.ID, &filter, columns)
	if err != nil {
		return nil, err
	}
	out, err := s.listPage(ctx, filter, false)
	if err != nil {
		return nil, err
	}
	if len(locked) > 0 {
		out.Body.LockedColumns = locked
	}
	if len(columns) == 0 {
		return out, nil
	}
	ids := make([]string, len(out.Body.Applications))
	for i, a := range out.Body.Applications {
		ids[i] = a.ID
	}
	if out.Body.Columns, err = s.applicationDB.ColumnValues(ctx, ids, columns); err != nil {
		return nil, utils.StoreErr(err)
	}
	return out, nil
}

func (s *applicationService) listAssignments(ctx context.Context, in *ListAssignmentsInput) (*ApplicationsOutput, error) {
	if err := s.access.CanCycle(ctx, access.ReviewCycle, in.ID); err != nil {
		return nil, err
	}
	actor, _ := middleware.ActorFrom(ctx)
	nuid := in.NUID
	if nuid == "" {
		nuid = actor.NUID
	}
	if nuid != actor.NUID {
		if err := s.access.CanCycle(ctx, access.ManageCycle, in.ID); err != nil {
			return nil, err
		}
	}
	filter, err := listFilter(in.ID, in.ApplicationListQuery)
	if err != nil {
		return nil, err
	}
	switch in.Kind {
	case "review":
		filter.AssignedTo = nuid
	case "interview":
		filter.InterviewerNUID = nuid
	case "recording_review":
		filter.RecordingReviewerNUID = nuid
	default:
		return nil, huma.Error422UnprocessableEntity("kind must be review, interview, or recording_review")
	}
	return s.listPage(ctx, filter, false)
}

func (s *applicationService) listMine(ctx context.Context, in *ListMyApplicationsInput) (*ApplicationsOutput, error) {
	if err := access.RequireActor(ctx); err != nil {
		return nil, err
	}
	actor, _ := middleware.ActorFrom(ctx)
	filter := ApplicationFilter{CycleID: in.CycleID, UserNUID: actor.NUID, IncludeDraft: true}
	if in.RoleID != "" {
		if err := role.ParseRoleID(in.RoleID); err != nil {
			return nil, err
		}
		filter.RoleID = &in.RoleID
	}
	return s.listPage(ctx, filter, true)
}

func listFilter(cycleID string, q ApplicationListQuery) (ApplicationFilter, error) {
	filter := ApplicationFilter{CycleID: cycleID, Search: q.Search}
	var err error
	if filter.AnswerFilters, err = parseAnswerFilters(q.AnswerFilters); err != nil {
		return filter, err
	}
	if filter.InterviewRatings, err = parseRatingFilters(q.RatingFilters); err != nil {
		return filter, err
	}
	if filter.Stages, err = parseStages(q.Stages); err != nil {
		return filter, err
	}
	if filter.RoleIDs, err = parseRoleIDs(q.RoleIDs); err != nil {
		return filter, err
	}
	if filter.Returner, err = parseReturner(q.Returner); err != nil {
		return filter, err
	}
	if filter.TagIDs, err = parseTagIDs(q.TagIDs); err != nil {
		return filter, err
	}
	if q.RoleID != "" {
		if err := role.ParseRoleID(q.RoleID); err != nil {
			return filter, err
		}
		filter.RoleID = &q.RoleID
	}
	if q.Stage != "" {
		parsed := models.ApplicationStage(q.Stage)
		if !parsed.Valid() {
			return filter, huma.Error422UnprocessableEntity("invalid stage")
		}
		filter.Stage = &parsed
	}
	if q.Limit > 0 {
		filter.Limit = &q.Limit
	}
	if filter.After, err = utils.ParseCursor(q.Cursor); err != nil {
		return filter, err
	}
	return filter, nil
}

func (s *applicationService) listPage(ctx context.Context, filter ApplicationFilter, own bool) (*ApplicationsOutput, error) {
	page, err := s.applicationDB.ListApplicationsPage(ctx, filter, filter.After == nil)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	out := &ApplicationsOutput{}
	out.Body.Applications = page.Items
	out.Body.Total = page.Total
	out.Body.NextCursor = page.NextCursor
	out.Body.StageCounts = make(map[string]int, len(page.StageCounts))
	if own {
		mine := make([]*models.Application, len(out.Body.Applications))
		for i := range out.Body.Applications {
			mine[i] = &out.Body.Applications[i].Application
		}
		if err := s.ownerView(ctx, mine...); err != nil {
			return nil, utils.StoreErr(err)
		}
		if err := s.fillClosesAt(ctx, mine); err != nil {
			return nil, utils.StoreErr(err)
		}
		return out, nil
	}
	for stage, n := range page.StageCounts {
		out.Body.StageCounts[string(stage)] = n
	}
	return out, nil
}

func parseReturner(raw string) (ReturnerFilter, error) {
	switch f := ReturnerFilter(strings.TrimSpace(raw)); f {
	case "", ReturnerAny, ReturnerNone, ReturnerSameRole:
		return f, nil
	}
	return "", huma.Error422UnprocessableEntity("invalid returner: " + raw)
}

// parseTagIDs decodes a comma-separated list of tag UUIDs; empty means "don't filter".
func parseTagIDs(raw string) ([]string, error) {
	ids := utils.SplitIDs(raw)
	if len(ids) > utils.MaxBulkApplications {
		return nil, huma.Error422UnprocessableEntity("too many tag_ids")
	}
	for i, id := range ids {
		parsed, err := uuid.Parse(id)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity("invalid tag id in tag_ids: " + id)
		}
		ids[i] = parsed.String()
	}
	return ids, nil
}

// parseRoleIDs decodes a comma-separated list of applicant role IDs.
func parseRoleIDs(raw string) ([]string, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return nil, nil
	}
	parts := strings.Split(raw, ",")
	roles := make([]string, 0, len(parts))
	for _, part := range parts {
		part = strings.TrimSpace(part)
		if part == "" {
			continue
		}
		if err := role.ParseRoleID(part); err != nil {
			return nil, huma.Error422UnprocessableEntity("invalid role in role_ids: " + part)
		}
		roles = append(roles, part)
	}
	return roles, nil
}

// parseStages decodes a comma-separated list of application stages.
func parseStages(raw string) ([]models.ApplicationStage, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return nil, nil
	}
	parts := strings.Split(raw, ",")
	stages := make([]models.ApplicationStage, 0, len(parts))
	for _, part := range parts {
		part = strings.TrimSpace(part)
		if part == "" {
			continue
		}
		stage := models.ApplicationStage(part)
		if !stage.Valid() {
			return nil, huma.Error422UnprocessableEntity("invalid stage in stages: " + part)
		}
		stages = append(stages, stage)
	}
	return stages, nil
}

// parseRatingFilters decodes a comma-separated list of interview ratings.
func parseRatingFilters(raw string) ([]models.InterviewRating, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return nil, nil
	}
	parts := strings.Split(raw, ",")
	ratings := make([]models.InterviewRating, 0, len(parts))
	for _, part := range parts {
		part = strings.TrimSpace(part)
		if part == "" {
			continue
		}
		rating := models.InterviewRating(part)
		if !rating.Valid() {
			return nil, huma.Error422UnprocessableEntity("invalid rating in rating_filters: " + part)
		}
		ratings = append(ratings, rating)
	}
	return ratings, nil
}

func (s *applicationService) update(ctx context.Context, in *UpdateApplicationInput) (*ApplicationOutput, error) {
	if in.Body.Stage != nil && !in.Body.Stage.Valid() {
		return nil, huma.Error422UnprocessableEntity("invalid stage")
	}

	app, err := s.access.Application(ctx, in.ID)
	if err != nil {
		return nil, err
	}
	if err := app.Can(access.ViewApplication); err != nil {
		return nil, err
	}
	if in.Body.Availability != nil || in.Body.ResumeURL != nil {
		if err := app.Can(access.EditOwnApplication); err != nil {
			return nil, err
		}
	}

	current, err := s.applicationDB.GetApplication(ctx, in.ID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}

	if current.Stage == models.StageDraft {
		if err := s.workflow.RequireOpeningWorkEditable(ctx, current.CycleID, current.RoleID, workflow.WorkApplication); err != nil {
			return nil, err
		}
	}

	markSubmitted := false
	if in.Body.Stage != nil {
		// Applicants may only submit their own draft; every other stage change
		// is a chief decision.
		submitting := current.Stage == models.StageDraft && *in.Body.Stage == models.StageSubmitted
		switch {
		case submitting:
			if err := app.Can(access.EditOwnApplication); err != nil {
				return nil, err
			}
			if err := s.requireComplete(ctx, current); err != nil {
				return nil, err
			}
			markSubmitted = true
		case app.Allows(access.EditOwnApplication) && !app.Allows(access.ChangeStage):
			return nil, huma.Error403Forbidden("applicants may only submit their own draft")
		default:
			if err := app.Can(access.ChangeStage); err != nil {
				return nil, err
			}
		}
	}

	updated, err := s.applicationDB.UpdateApplication(ctx, in.ID, ApplicationUpdate{
		Stage:         in.Body.Stage,
		Availability:  in.Body.Availability,
		ResumeURL:     in.Body.ResumeURL,
		MarkSubmitted: markSubmitted,
	})
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	if markSubmitted {
		if err := s.workflow.EnterReleasedStep(ctx, in.ID); err != nil {
			return nil, err
		}
		if updated, err = s.applicationDB.GetApplication(ctx, in.ID); err != nil {
			return nil, utils.StoreErr(err)
		}
	}
	return &ApplicationOutput{Body: updated}, nil
}

func (s *applicationService) updateStages(ctx context.Context, in *UpdateApplicationStagesInput) (*ApplicationStagesOutput, error) {
	if !in.Body.Stage.Valid() || in.Body.Stage == models.StageDraft || in.Body.Stage == models.StageSubmitted {
		return nil, huma.Error422UnprocessableEntity("invalid stage")
	}
	ids := slices.Compact(slices.Sorted(slices.Values(in.Body.ApplicationIDs)))
	managed, err := s.access.VisibleApplicationIDs(ctx, ids, access.Manage)
	if err != nil {
		return nil, err
	}
	if len(managed) != len(ids) {
		return nil, huma.Error403Forbidden("chief role required to change an application's stage")
	}
	apps, err := s.applicationDB.SetStages(ctx, ids, in.Body.Stage)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	return &ApplicationStagesOutput{Body: apps}, nil
}

// requireComplete checks, server-side, that an application is actually ready
// to submit: every required question answered, and a code submission on
// file if the role has a challenge. This backs the draft->submitted
// transition so completeness isn't only enforced by the client.
func (s *applicationService) requireComplete(ctx context.Context, app models.Application) error {
	questions, err := s.questionDB.ListQuestions(ctx, app.CycleID, &app.RoleID)
	if err != nil {
		return utils.StoreErr(err)
	}
	answers, err := s.answers.ListAnswers(ctx, app.ID)
	if err != nil {
		return utils.StoreErr(err)
	}
	answered := make(map[string]bool, len(answers))
	text := make(map[string]string, len(answers))
	linked := make(map[string]bool, len(answers))
	filed := make(map[string]bool, len(answers))
	for _, a := range answers {
		if a.AnswerText != nil {
			text[a.QuestionID] = *a.AnswerText
		}
		hasText := a.AnswerText != nil && strings.TrimSpace(*a.AnswerText) != ""
		hasFilePath := a.AnswerFilePath != nil && strings.TrimSpace(*a.AnswerFilePath) != ""
		var opts []string
		hasOptions := len(a.AnswerOptions) > 0 &&
			json.Unmarshal(a.AnswerOptions, &opts) == nil && len(opts) > 0
		if hasText || hasFilePath || hasOptions {
			answered[a.QuestionID] = true
		}
		linked[a.QuestionID] = hasText
		filed[a.QuestionID] = hasFilePath
	}
	for _, q := range questions {
		if q.IsRequired && !answered[q.ID] {
			return huma.Error422UnprocessableEntity("all required questions must be answered before submitting")
		}
		if q.QuestionType == models.QuestionFile && linked[q.ID] {
			return huma.Error422UnprocessableEntity(fmt.Sprintf("%q takes a PDF upload, not a link", q.QuestionText))
		}
		if filed[q.ID] && !q.QuestionType.TakesFile() {
			return huma.Error422UnprocessableEntity(fmt.Sprintf("%q doesn't take a file upload", q.QuestionText))
		}
		if q.MaxWords != nil && q.TakesWordLimit() {
			if n := len(strings.Fields(text[q.ID])); n > *q.MaxWords {
				return huma.Error422UnprocessableEntity(fmt.Sprintf("%q is %d words; keep it to %d or fewer", q.QuestionText, n, *q.MaxWords))
			}
		}
	}

	challenges, err := s.challengeDB.ListChallenges(ctx, app.CycleID, &app.RoleID)
	if err != nil {
		return utils.StoreErr(err)
	}
	if len(challenges) > 0 {
		submissions, err := s.codeSubmissionDB.ListCodeSubmissions(ctx, app.ID)
		if err != nil {
			return utils.StoreErr(err)
		}
		if len(submissions) == 0 {
			return huma.Error422UnprocessableEntity("a code challenge submission is required before submitting")
		}
	}
	return nil
}

func (s *applicationService) delete(ctx context.Context, in *ApplicationIDInput) (*struct{}, error) {
	actor, ok := middleware.ActorFrom(ctx)
	if !ok || actor.NUID == "" {
		return nil, huma.Error401Unauthorized("authentication required")
	}
	if err := s.applicationDB.DeleteDraftApplication(ctx, in.ID, actor.NUID); err != nil {
		return nil, utils.StoreErr(err)
	}
	return nil, nil
}

func (s *applicationService) setReturner(ctx context.Context, in *SetReturnerInput) (*ApplicationOutput, error) {
	if err := utils.RequireUUIDs("application id", in.ID); err != nil {
		return nil, err
	}
	if k := in.Body.ReturnerKind; k != nil && !k.Valid() {
		return nil, huma.Error422UnprocessableEntity("invalid returner_kind: " + string(*k))
	}
	if err := s.access.CanApplication(ctx, access.ChangeStage, in.ID); err != nil {
		return nil, err
	}
	app, err := s.applicationDB.SetReturner(ctx, in.ID, in.Body.ReturnerKind)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	return &ApplicationOutput{Body: app}, nil
}
