package application

import (
	"context"
	"fmt"
	"slices"
	"strings"

	"github.com/danielgtaylor/huma/v2"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/utils"
	"github.com/GenerateNU/apportal/backend/internal/workflow"
)

type ApplicationDB struct {
	db *gorm.DB
}

func NewApplicationDB(db *gorm.DB) *ApplicationDB {
	return &ApplicationDB{db: db}
}

func (a *ApplicationDB) CreateApplication(ctx context.Context, in ApplicationCreate) (models.Application, error) {
	app := models.Application{
		CycleID:      in.CycleID,
		UserNUID:     in.UserNUID,
		RoleID:       in.RoleID,
		Availability: in.Availability,
		ResumeURL:    in.ResumeURL,
	}
	err := utils.Insert(a.db.WithContext(ctx), &app,
		"cycle_id", "user_nuid", "role_id", "availability", "resume_url")
	return app, err
}

// DistinctApplicationRoles returns the roles among ids within cycleID, so a
// caller can check a batch shares one role before treating it as a unit.
func (a *ApplicationDB) DistinctApplicationRoles(ctx context.Context, ids []string, cycleID string) ([]string, error) {
	if len(ids) == 0 {
		return nil, nil
	}
	var roles []string
	err := a.db.WithContext(ctx).Model(&models.Application{}).
		Distinct("role_id").
		Where("id IN ? AND cycle_id = ?", ids, cycleID).
		Pluck("role_id", &roles).Error
	return roles, err
}

func (a *ApplicationDB) GetApplication(ctx context.Context, id string) (models.Application, error) {
	var app models.Application
	err := a.db.WithContext(ctx).Where("id = ?", id).Take(&app).Error
	return app, utils.DBErr(err)
}

// SetReturner sets this application's kind (nil clears it) and returns it with its flags rederived.
func (a *ApplicationDB) SetReturner(ctx context.Context, id string, kind *models.ReturnerKind) (models.Application, error) {
	if err := a.db.WithContext(ctx).Model(&models.Application{}).Where("id = ?", id).
		UpdateColumn("returner_kind", kind).Error; err != nil {
		return models.Application{}, err
	}
	app, err := a.GetApplication(ctx, id)
	if err != nil {
		return app, err
	}
	return app, a.FillReturner(ctx, &app)
}

func (a *ApplicationDB) FillReturner(ctx context.Context, app *models.Application) error {
	return a.db.WithContext(ctx).Table("applications a").
		Select(utils.ReturnerSQL("a")+" AS returner, "+utils.RoleReturnerSQL("a")+" AS role_returner, a.returner_kind").
		Where("a.id = ?", app.ID).
		Row().Scan(&app.Returner, &app.RoleReturner, &app.ReturnerKind)
}

// ListApplications returns every match, unpaged, for the queues and planners
// that need the whole set.
func (a *ApplicationDB) ListApplications(ctx context.Context, f ApplicationFilter) ([]models.ApplicationSummary, error) {
	f.Limit, f.After = nil, nil
	items := []models.ApplicationSummary{}
	err := listApplicationsQuery(a.db.WithContext(ctx), f).Find(&items).Error
	return items, err
}

// ListApplicationsPage runs the list and, with withCounts, its total and
// per-stage counts off the same predicate so they can't disagree. The counts
// scan the whole match, so scrolling callers ask for them on the first page only.
func (a *ApplicationDB) ListApplicationsPage(ctx context.Context, f ApplicationFilter, withCounts bool) (ApplicationPage, error) {
	db := a.db.WithContext(ctx)
	page := ApplicationPage{Items: []models.ApplicationSummary{}}
	if err := listApplicationsQuery(db, f).Find(&page.Items).Error; err != nil {
		return page, err
	}
	if f.Limit != nil && len(page.Items) > *f.Limit {
		page.Items = page.Items[:*f.Limit]
		last := page.Items[len(page.Items)-1]
		if f.Sort != nil {
			offset := *f.Limit
			if f.After != nil {
				offset += f.After.Rank
			}
			page.NextCursor = utils.Cursor{Rank: offset, ID: last.ID}.Encode()
		} else {
			page.NextCursor = utils.Cursor{At: last.SubmittedAt, ID: last.ID}.Encode()
		}
	}
	if !withCounts {
		return page, nil
	}

	var total int64
	if err := applicationsFrom(db, f, applicationFilterAll).Distinct("a.id").Count(&total).Error; err != nil {
		return page, err
	}
	page.Total = int(total)

	var stages []struct {
		Stage models.ApplicationStage
		N     int
	}
	err := applicationsFrom(db, f, applicationFilterExceptStage).
		Select("a.stage, COUNT(DISTINCT a.id) AS n").Group("a.stage").Scan(&stages).Error
	page.StageCounts = map[models.ApplicationStage]int{}
	for _, s := range stages {
		page.StageCounts[s.Stage] = s.N
	}
	return page, err
}

var listedColumns = "a.id, a.cycle_id, a.user_nuid, a.role_id, a.stage, a.availability, a.resume_url, a.submitted_at, a.updated_at, a.tag_ids, u.full_name, u.email, " +
	utils.ReturnerSQL("a") + " AS returner, " + utils.RoleReturnerSQL("a") + " AS role_returner, a.returner_kind"

func listApplicationsQuery(db *gorm.DB, f ApplicationFilter) *gorm.DB {
	if f.Sort != nil {
		dir := "ASC"
		if f.Sort.Desc {
			dir = "DESC"
		}
		q := applicationsFrom(db, f, applicationFilterAll).
			Select("DISTINCT "+listedColumns+", (?) AS sort_key", sortExpr(db, f.Sort.Column)).
			Order("sort_key " + dir + " NULLS LAST").Order("a.id DESC")
		if f.Limit == nil {
			return q
		}
		if f.After != nil {
			q = q.Offset(f.After.Rank)
		}
		return q.Limit(*f.Limit + 1)
	}
	q := applicationsFrom(db, f, applicationFilterAll).
		Select("DISTINCT " + listedColumns).
		Order("a.submitted_at DESC NULLS LAST").Order("a.id DESC")
	if f.Limit == nil {
		return q
	}
	if c := f.After; c != nil && c.At != nil {
		q = q.Where("(a.submitted_at < ? OR (a.submitted_at = ? AND a.id < ?) OR a.submitted_at IS NULL)", *c.At, *c.At, c.ID)
	} else if c != nil {
		q = q.Where("a.submitted_at IS NULL AND a.id < ?", c.ID)
	}
	return q.Limit(*f.Limit + 1)
}

type applicationFilterScope int

const (
	applicationFilterAll applicationFilterScope = iota
	// applicationFilterExceptStage omits Stage/Stages, for the per-stage counts.
	applicationFilterExceptStage
)

// applicationsFrom is the FROM/WHERE shared by the list, the total, and the
// stage counts; a predicate on one but not the others would make them disagree.
func applicationsFrom(db *gorm.DB, f ApplicationFilter, scope applicationFilterScope) *gorm.DB {
	// A valueless filter can't narrow anything and would emit an empty OR.
	answerFilters := make([]AnswerFilter, 0, len(f.AnswerFilters))
	for _, af := range f.AnswerFilters {
		if len(af.QuestionIDs) > 0 && len(af.Values) > 0 {
			answerFilters = append(answerFilters, af)
		}
	}

	q := db.Table("applications a").Joins("JOIN users u ON u.nuid = a.user_nuid")
	// The matches below sit in WHERE, which turns these into inner joins.
	for i, af := range answerFilters {
		alias := fmt.Sprintf("wa%d", i)
		q = q.Joins(fmt.Sprintf("LEFT JOIN written_answers %[1]s ON %[1]s.application_id = a.id AND %[1]s.question_id IN ?", alias), af.QuestionIDs)
	}

	if f.CycleID != "" {
		q = q.Where("a.cycle_id = ?", f.CycleID)
	}
	if f.VisibleCycles != nil {
		q = q.Where("a.cycle_id IN (?)", f.VisibleCycles)
	}
	if f.UserNUID != "" {
		q = q.Where("a.user_nuid = ?", f.UserNUID)
	}
	if f.RoleID != nil {
		q = q.Where("a.role_id = ?", *f.RoleID)
	}
	if len(f.RoleIDs) > 0 {
		q = q.Where("a.role_id IN ?", f.RoleIDs)
	}
	if scope != applicationFilterExceptStage {
		if f.Stage != nil {
			q = q.Where("a.stage = ?", *f.Stage)
		}
		if len(f.Stages) > 0 {
			q = q.Where("a.stage IN ?", f.Stages)
		}
	}
	if f.Search != "" {
		pattern := "%" + utils.EscapeLike(f.Search) + "%"
		q = q.Where(`u.full_name ILIKE @p ESCAPE '\' OR a.user_nuid ILIKE @p ESCAPE '\' OR u.email ILIKE @p ESCAPE '\'`,
			map[string]any{"p": pattern})
	}
	if f.AssignedTo != "" {
		q = q.Where("EXISTS (?)", db.Table("lead_assignments la").Select("1").
			Where("la.application_id = a.id AND la.lead_nuid = ?", f.AssignedTo))
	}
	if f.InterviewerNUID != "" {
		q = q.Where("EXISTS (?)", db.Table("interviewers x").Select("1").
			Joins("JOIN interviews i ON i.id = x.interview_id").
			Where("i.application_id = a.id AND x.interviewer_nuid = ?", f.InterviewerNUID))
	}
	if f.RecordingReviewerNUID != "" {
		q = q.Where("EXISTS (?)", db.Table("interview_reviewers r").Select("1").
			Joins("JOIN interviews i ON i.id = r.interview_id").
			Where("i.application_id = a.id AND r.reviewer_nuid = ?", f.RecordingReviewerNUID))
	}
	if len(f.InterviewRatings) > 0 {
		q = q.Where("EXISTS (?)", db.Table("interviews i").Select("1").
			Where("i.application_id = a.id AND i.rating IN ?", f.InterviewRatings))
	}
	switch f.Returner {
	case ReturnerAny:
		q = q.Where(utils.ReturnerSQL("a"))
	case ReturnerNone:
		q = q.Where("NOT " + utils.ReturnerSQL("a"))
	case ReturnerSameRole:
		q = q.Where(utils.RoleReturnerSQL("a"))
	}
	if len(f.TagIDs) > 0 {
		// Ids are UUID-validated by the caller, so the literal is safe to build.
		q = q.Where("a.tag_ids && ?::uuid[]", "{"+strings.Join(f.TagIDs, ",")+"}")
	}
	if !f.IncludeDraft {
		q = q.Where("a.stage != ?", models.StageDraft)
	} else {
		q = q.Where("NOT (a.stage = ? AND EXISTS (?))", models.StageDraft, db.Table("opening_deadlines od").Select("1").
			Where("od.role_id = a.role_id AND od.step = ? AND od.kind = ? AND od.hard AND od.due_at <= now()", models.StepApplications, models.KindApplicant))
	}

	for i, af := range answerFilters {
		alias := fmt.Sprintf("wa%d", i)
		var clauses []string
		var args []any
		switch af.Match {
		case MatchAnyOption:
			// "Other: detail" answers still count as the "Other" option.
			for _, v := range af.Values {
				clauses = append(clauses, "EXISTS (SELECT 1 FROM jsonb_array_elements_text("+alias+`.answer_options) o WHERE o = ? OR o LIKE ? ESCAPE '\')`)
				args = append(args, v, utils.EscapeLike(v)+": %")
			}
		case MatchAnyOf:
			for _, v := range af.Values {
				clauses = append(clauses, alias+".answer_text = ? OR "+alias+`.answer_text LIKE ? ESCAPE '\'`)
				args = append(args, v, utils.EscapeLike(v)+": %")
			}
		default:
			// OR'd substring matches, so more values widen the filter.
			for _, v := range af.Values {
				clauses = append(clauses, alias+`.answer_text ILIKE ? ESCAPE '\'`)
				args = append(args, "%"+utils.EscapeLike(v)+"%")
			}
		}
		q = q.Where(strings.Join(clauses, " OR "), args...)
	}
	for _, af := range f.InterviewAnswers {
		q = applyInterviewAnswerFilter(db, q, af)
	}
	for _, sf := range f.ScoreFilters {
		q = applyScoreFilter(db, q, sf)
	}
	return q
}

// DeleteDraftApplication discards the caller's own draft. Owner and stage are
// in the WHERE so a non-owner and a non-draft fail alike, without leaking which.
func (a *ApplicationDB) DeleteDraftApplication(ctx context.Context, id, userNUID string) error {
	res := a.db.WithContext(ctx).
		Where("id = ? AND user_nuid = ? AND stage = ?", id, userNUID, models.StageDraft).
		Delete(&models.Application{})
	if res.Error != nil {
		return res.Error
	}
	if res.RowsAffected == 0 {
		return utils.ErrNotFound
	}
	return nil
}

func (a *ApplicationDB) AdvanceApplicationToInterviewReview(ctx context.Context, applicationID string) error {
	return a.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		return AdvanceToInterviewReview(ctx, tx, applicationID)
	})
}

func AdvanceToInterviewReview(ctx context.Context, tx *gorm.DB, applicationID string) error {
	var stage []models.ApplicationStage
	if err := tx.Model(&models.Application{}).Where("id = ?", applicationID).Pluck("stage", &stage).Error; err != nil {
		return err
	}
	if len(stage) == 0 || !slices.Contains(preInterviewReview, stage[0]) {
		return nil
	}
	if err := workflow.GuardMoves(ctx, tx, workflow.Move{ApplicationID: applicationID, To: models.StageInterviewReview}); err != nil {
		return err
	}
	var pending int64
	if err := tx.Raw(pendingInterviews, applicationID).Scan(&pending).Error; err != nil {
		return err
	}
	if pending > 0 {
		return nil
	}
	return tx.Model(&models.Application{}).Where("id = ? AND stage IN ?", applicationID, preInterviewReview).
		Update("stage", models.StageInterviewReview).Error
}

// AdvanceToInterviewScheduled moves an applicant still in Interview once one of their interviews has a time.
func AdvanceToInterviewScheduled(ctx context.Context, tx *gorm.DB, applicationID string) error {
	var stage []models.ApplicationStage
	if err := tx.Model(&models.Application{}).Where("id = ?", applicationID).Pluck("stage", &stage).Error; err != nil {
		return err
	}
	if len(stage) == 0 || stage[0] != models.StageInterview {
		return nil
	}
	if err := workflow.GuardMoves(ctx, tx, workflow.Move{ApplicationID: applicationID, To: models.StageInterviewScheduled}); err != nil {
		return err
	}
	return tx.Model(&models.Application{}).
		Where("id = ? AND stage = ? AND EXISTS (SELECT 1 FROM interviews WHERE application_id = ? AND scheduled_at IS NOT NULL)",
			applicationID, models.StageInterview, applicationID).
		Update("stage", models.StageInterviewScheduled).Error
}

const pendingInterviews = `SELECT count(*) FROM applications a, LATERAL ` + workflow.InterviewUnits + `
	WHERE a.id = ? AND NOT EXISTS (SELECT 1 FROM interviews i
		WHERE i.application_id = a.id AND i.route_option = o.option AND i.submitted_at IS NOT NULL)`

var preInterviewReview = []models.ApplicationStage{models.StageInterview, models.StageInterviewScheduled, models.StageInterviewConducted}

func (a *ApplicationDB) UpdateApplication(ctx context.Context, id string, in ApplicationUpdate) (models.Application, error) {
	updates := map[string]any{}
	utils.SetIf(updates, "stage", in.Stage)
	utils.SetIf(updates, "resume_url", in.ResumeURL)
	if len(in.Availability) > 0 {
		updates["availability"] = models.JSONValue(in.Availability)
	}
	if in.MarkSubmitted {
		updates["submitted_at"] = gorm.Expr("NOW()")
	}
	var out models.Application
	err := a.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if in.Stage != nil {
			if err := workflow.GuardMoves(ctx, tx, workflow.Move{ApplicationID: id, To: *in.Stage}); err != nil {
				return err
			}
			if *in.Stage == models.StageWithdrawn {
				if err := workflow.DropUnfinishedWork(tx, id); err != nil {
					return err
				}
			}
		}
		var err error
		out, err = utils.UpdateReturning[models.Application](tx, updates, "id = ?", id)
		return err
	})
	return out, err
}

// SetStages moves submitted applications to stage together: one guard, so at most one override to confirm.
func (a *ApplicationDB) SetStages(ctx context.Context, ids []string, stage models.ApplicationStage) ([]models.Application, error) {
	out := []models.Application{}
	err := a.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var drafts int64
		if err := tx.Model(&models.Application{}).Where("id IN ? AND stage = ?", ids, models.StageDraft).Count(&drafts).Error; err != nil {
			return err
		}
		if drafts > 0 {
			return huma.Error422UnprocessableEntity("drafts can't be moved; only their applicant can submit them")
		}
		moves := make([]workflow.Move, 0, len(ids))
		for _, id := range ids {
			moves = append(moves, workflow.Move{ApplicationID: id, To: stage})
		}
		if err := workflow.GuardMoves(ctx, tx, moves...); err != nil {
			return err
		}
		if stage == models.StageWithdrawn {
			if err := workflow.DropUnfinishedWork(tx, ids...); err != nil {
				return err
			}
		}
		return tx.Model(&out).Clauses(clause.Returning{}).Where("id IN ?", ids).UpdateColumn("stage", stage).Error
	})
	return out, err
}
