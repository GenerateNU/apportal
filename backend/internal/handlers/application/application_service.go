package application

import (
	"context"
	"encoding/json"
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

	"gorm.io/gorm"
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
	}
	return &ApplicationOutput{Body: app}, nil
}

func (s *applicationService) list(ctx context.Context, in *ListApplicationsInput) (*ApplicationsOutput, error) {
	// Anyone may list their own applications by passing their user_nuid;
	// everything else is the staff queue, limited to the caller's cycles.
	if err := access.RequireActor(ctx); err != nil {
		return nil, err
	}
	actor, _ := middleware.ActorFrom(ctx)
	own := in.UserNUID == actor.NUID
	var visible *gorm.DB
	if own {
		if err := staffOnlyFilters(in); err != nil {
			return nil, err
		}
	} else {
		if err := s.access.RequireAnyCycle(ctx, access.Review); err != nil {
			return nil, err
		}
		visible = s.access.VisibleCycleIDs(ctx, access.Review)
	}
	answerFilters, err := parseAnswerFilters(in.AnswerFilters)
	if err != nil {
		return nil, err
	}
	ratingFilters, err := parseRatingFilters(in.RatingFilters)
	if err != nil {
		return nil, err
	}
	scoreFilters, err := parseScoreFilters(in.ScoreFilters)
	if err != nil {
		return nil, err
	}
	interviewAnswers, err := parseInterviewAnswerFilters(in.InterviewAnswerFilters)
	if err != nil {
		return nil, err
	}
	if err := s.applicationDB.ResolveInterviewAnswerFilters(ctx, interviewAnswers); err != nil {
		return nil, utils.StoreErr(err)
	}
	if err := s.applicationDB.ResolveScoreFilters(ctx, in.CycleID, scoreFilters); err != nil {
		return nil, utils.StoreErr(err)
	}
	stages, err := parseStages(in.Stages)
	if err != nil {
		return nil, err
	}
	roleIDs, err := parseRoleIDs(in.RoleIDs)
	if err != nil {
		return nil, err
	}
	returner, err := parseReturner(in.Returner)
	if err != nil {
		return nil, err
	}
	tagIDs, err := parseTagIDs(in.TagIDs)
	if err != nil {
		return nil, err
	}

	filter := ApplicationFilter{
		CycleID:               in.CycleID,
		UserNUID:              in.UserNUID,
		AssignedTo:            in.AssignedTo,
		InterviewerNUID:       in.InterviewerNUID,
		RecordingReviewerNUID: in.RecordingReviewerNUID,
		AnswerFilters:         answerFilters,
		InterviewRatings:      ratingFilters,
		ScoreFilters:          scoreFilters,
		InterviewAnswers:      interviewAnswers,
		RoleIDs:               roleIDs,
		Stages:                stages,
		Returner:              returner,
		TagIDs:                tagIDs,
		Search:                in.Search,
		VisibleCycles:         visible,
		// Only a user listing their own applications by their own identity
		// ever sees their own draft — the reviewer queue and lookups of
		// someone else's user_nuid never do.
		IncludeDraft: own,
	}
	if in.RoleID != "" {
		if err := role.ParseRoleID(in.RoleID); err != nil {
			return nil, err
		}
		filter.RoleID = &in.RoleID
	}
	if in.Stage != "" {
		parsed := models.ApplicationStage(in.Stage)
		if !parsed.Valid() {
			return nil, huma.Error422UnprocessableEntity("invalid stage")
		}
		filter.Stage = &parsed
	}

	if in.Limit > 0 {
		filter.Limit = &in.Limit
	}
	after, err := utils.ParseCursor(in.Cursor)
	if err != nil {
		return nil, err
	}
	filter.After = after

	// The totals cost a full scan each and are invariant for a given filter, so
	// only the first page pays for them; later pages reuse what it returned.
	page, err := s.applicationDB.ListApplicationsPage(ctx, filter, after == nil)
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
		return out, nil
	}
	for stage, n := range page.StageCounts {
		out.Body.StageCounts[string(stage)] = n
	}
	return out, nil
}

// parseReturner decodes the returner filter; empty means "don't filter".
func parseReturner(raw string) (*bool, error) {
	switch strings.TrimSpace(raw) {
	case "":
		return nil, nil
	case "true":
		v := true
		return &v, nil
	case "false":
		v := false
		return &v, nil
	default:
		return nil, huma.Error422UnprocessableEntity("invalid returner: " + raw)
	}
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
	for _, a := range answers {
		hasText := a.AnswerText != nil && strings.TrimSpace(*a.AnswerText) != ""
		hasFilePath := a.AnswerFilePath != nil && strings.TrimSpace(*a.AnswerFilePath) != ""
		var opts []string
		hasOptions := len(a.AnswerOptions) > 0 &&
			json.Unmarshal(a.AnswerOptions, &opts) == nil && len(opts) > 0
		if hasText || hasFilePath || hasOptions {
			answered[a.QuestionID] = true
		}
	}
	for _, q := range questions {
		if q.IsRequired && !answered[q.ID] {
			return huma.Error422UnprocessableEntity("all required questions must be answered before submitting")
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
