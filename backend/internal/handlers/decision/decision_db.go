package decision

import (
	"context"
	"fmt"
	"slices"
	"time"

	"github.com/danielgtaylor/huma/v2"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/utils"
	"github.com/GenerateNU/apportal/backend/internal/workflow"
)

type DecisionDB struct {
	db *gorm.DB
}

func NewDecisionDB(db *gorm.DB) *DecisionDB {
	return &DecisionDB{db: db}
}

// Seed content for a cycle's letters, copied from the one chiefs have been
// sending by hand. {{placeholders}} are filled in by the frontend's
// renderDecision; the trailing signature is left as a bracket for the admin to
// replace once per cycle.
const defaultDecisionSubject = `Generate {{branch}} Branch: {{cycle}} {{role}} Application Update`

const defaultPostInterviewBody = `Dear {{applicant_name}},

Thank you for your continued interest and investment in Generate's {{branch}} Branch and for taking the time to apply for the {{role}} position for {{cycle}}. Although you had a strong application after careful review, we have decided to move forward with other candidates.

To shed some light on this decision, {{feedback}} That being said, I really loved talking to you about {{compliments}}

I would also like to take this opportunity to **strongly encourage** you to re-apply as a **{{role}}** for this upcoming semester, and even put my name down as a referral, if you'd like to! Applications are currently projected to be out late July!

Thanking You,

[Signature — set once per cycle]`

const defaultGenericBody = `Dear {{applicant_name}},

Thank you for your continued interest and investment in Generate's {{branch}} Branch and for taking the time to apply for the {{role}} position for {{cycle}}. After careful review, we have decided to move forward with other candidates.

We received an exceptional number of strong applications this cycle and were only able to move a small portion of them forward to interviews, so this decision says far more about how competitive the pool was than it does about your application.

I would also like to take this opportunity to **strongly encourage** you to re-apply as a **{{role}}** for this upcoming semester, and even put my name down as a referral, if you'd like to! Applications are currently projected to be out late July!

Thanking You,

[Signature — set once per cycle]`

type decisionDraft struct{}

func (decisionDraft) TableName() string { return "decision_drafts" }

// decisionRow is the list query's shape; Status is computed in Go.
type decisionRow struct {
	ApplicationID    string
	CycleID          string
	RoleID           string
	ApplicantNUID    string
	FullName         string
	Email            string
	Stage            models.ApplicationStage
	Kind             models.DecisionKind
	Status           models.DecisionStatus
	InterviewerNUIDs []string `gorm:"serializer:pgarray"`
	InterviewerNames []string `gorm:"serializer:pgarray"`
	Feedback         *string
	Compliments      *string
	BodyOverride     *string
	AuthorNUID       *string
	AuthorName       *string
	SentAt           *time.Time
	SentBy           *string
	UpdatedAt        *time.Time
	SubmittedAt      *time.Time
}

// GetOrCreateDecisionTemplates returns both of a (cycle, role)'s letters,
// seeding missing ones. Both go in one insert, so a concurrent first access
// can't leave a caller with half a set.
func (d *DecisionDB) GetOrCreateDecisionTemplates(ctx context.Context, cycleID string, role string) ([]models.DecisionTemplate, error) {
	db := d.db.WithContext(ctx)
	seeds := []models.DecisionTemplate{
		{CycleID: cycleID, RoleID: role, Kind: models.DecisionRejectionPostInterview, Subject: defaultDecisionSubject, Body: defaultPostInterviewBody},
		{CycleID: cycleID, RoleID: role, Kind: models.DecisionRejectionGeneric, Subject: defaultDecisionSubject, Body: defaultGenericBody},
	}
	err := db.Select("cycle_id", "role_id", "kind", "subject", "body").
		Clauses(clause.OnConflict{DoNothing: true}).Create(&seeds).Error
	if err != nil {
		return nil, err
	}

	templates := []models.DecisionTemplate{}
	err = db.Where("cycle_id = ? AND role_id = ?", cycleID, role).Order("kind").Find(&templates).Error
	return templates, err
}

// UpdateDecisionTemplate replaces one (cycle, role, kind) letter.
func (d *DecisionDB) UpdateDecisionTemplate(ctx context.Context, cycleID string, role string, kind models.DecisionKind, in DecisionTemplateUpdate) (models.DecisionTemplate, error) {
	return utils.UpdateReturning[models.DecisionTemplate](d.db.WithContext(ctx),
		map[string]any{"subject": in.Subject, "body": in.Body, "updated_by": in.UpdatedBy},
		"cycle_id = ? AND role_id = ? AND kind = ?", cycleID, role, kind)
}

// Withdrawn applicants get the plain letter: no one owes them feedback.
const decisionKindExpr = `CASE WHEN a.stage = 'withdrawn' THEN 'rejection_generic'::decision_kind ELSE COALESCE(dd.kind, CASE
		WHEN ivs.nuids IS NOT NULL
		THEN 'rejection_post_interview'::decision_kind
		ELSE 'rejection_generic'::decision_kind
	END) END`

// decisionStatusExpr: a generic rejection is ready as soon as it exists; a post-interview one waits on both paragraphs unless a chief rewrote it.
const decisionStatusExpr = `CASE
		WHEN dd.sent_at IS NOT NULL THEN 'sent'
		WHEN COALESCE(dd.body_override, '') <> '' THEN 'ready'
		WHEN ` + decisionKindExpr + ` = 'rejection_generic' THEN 'ready'
		WHEN COALESCE(dd.feedback, '') <> '' AND COALESCE(dd.compliments, '') <> '' THEN 'ready'
		ELSE 'pending'
	END`

const decisionWrittenExpr = `CASE WHEN COALESCE(dd.feedback, '') = '' THEN 0 ELSE 1 END`

const decisionWaitingExpr = `COALESCE(a.submitted_at, 'infinity')`

const decisionRowColumns = `a.id AS application_id, a.cycle_id, a.role_id, a.user_nuid AS applicant_nuid, a.submitted_at,
	u.full_name, u.email, a.stage, ` + decisionKindExpr + ` AS kind, ` + decisionStatusExpr + ` AS status,
	ivs.nuids AS interviewer_nuids, ivs.names AS interviewer_names,
	dd.feedback, dd.compliments, dd.body_override, dd.author_nuid, au.full_name AS author_name,
	dd.sent_at, dd.sent_by, dd.updated_at`

const decisionInterviewersJoin = `LEFT JOIN LATERAL (
		SELECT array_agg(x.interviewer_nuid ORDER BY x.assigned_at, x.id) AS nuids,
		       array_agg(xu.full_name ORDER BY x.assigned_at, x.id) AS names
		FROM interviews i
		JOIN interviewers x ON x.interview_id = i.id
		JOIN users xu ON xu.nuid = x.interviewer_nuid
		WHERE i.application_id = a.id
	) ivs ON true`

func decisionsFrom(db *gorm.DB, f DecisionFilter, applicationID string) *gorm.DB {
	q := db.Table("applications a").Select(decisionRowColumns).
		Joins("JOIN users u ON u.nuid = a.user_nuid").
		Joins("LEFT JOIN decision_drafts dd ON dd.application_id = a.id").
		Joins(decisionInterviewersJoin).
		Joins("LEFT JOIN users au ON au.nuid = dd.author_nuid").
		// Acceptances are handwritten, withdrawals get nothing, and drafts were
		// never submitted, so none of them belong on this page.
		Where("a.stage NOT IN ?", []models.ApplicationStage{models.StageDraft, models.StageAccepted})

	if applicationID != "" {
		q = q.Where("a.id = ?", applicationID)
	}
	if len(f.ApplicationIDs) > 0 {
		q = q.Where("a.id IN ?", f.ApplicationIDs)
	}
	if f.CycleID != "" {
		q = q.Where("a.cycle_id = ?", f.CycleID)
	}
	if f.RoleID != nil {
		q = q.Where("a.role_id = ?", *f.RoleID)
	}
	if f.Kind != nil {
		q = q.Where(decisionKindExpr+" = ?", *f.Kind)
	}
	if f.InterviewerNUID != "" {
		q = q.Where("? = ANY(ivs.nuids) AND a.stage <> 'withdrawn'", f.InterviewerNUID)
	}
	if f.Search != "" {
		q = q.Where(`u.full_name ILIKE @p ESCAPE '\' OR a.user_nuid ILIKE @p ESCAPE '\' OR u.email ILIKE @p ESCAPE '\'`,
			map[string]any{"p": "%" + utils.EscapeLike(f.Search) + "%"})
	}
	return q
}

// ListDecisions returns the matching applicants getting a rejection, a page at a time when f.Limit is set,
// with every match counted by status ignoring f.Status.
func (d *DecisionDB) ListDecisions(ctx context.Context, f DecisionFilter) (DecisionPage, error) {
	db := d.db.WithContext(ctx)
	page := DecisionPage{Rows: []models.DecisionRow{}, StatusCounts: map[models.DecisionStatus]int{}}
	var counts []struct {
		Status models.DecisionStatus
		N      int
	}
	if err := db.Table("(?) AS m", decisionsFrom(db, f, "")).Select("m.status, count(*) AS n").Group("m.status").Scan(&counts).Error; err != nil {
		return page, err
	}
	for _, c := range counts {
		page.StatusCounts[c.Status] = c.N
		if f.Status == nil || *f.Status == c.Status {
			page.Total += c.N
		}
	}
	q := decisionsFrom(db, f, "")
	if f.Status != nil {
		q = q.Where(decisionStatusExpr+" = ?", *f.Status)
	}
	// Unwritten feedback first, then the longest-waiting applicants.
	q = q.Order(decisionWrittenExpr).
		Order(decisionWaitingExpr).
		Order("u.full_name ASC").
		Order("a.id")
	if f.Limit > 0 {
		if c := f.After; c != nil {
			q = q.Where("("+decisionWrittenExpr+", "+decisionWaitingExpr+", u.full_name, a.id) > (?, COALESCE(?::timestamptz, 'infinity'), ?, ?::uuid)",
				c.Rank, c.At, c.Text, c.ID)
		}
		q = q.Limit(f.Limit + 1)
	}
	var rows []decisionRow
	if err := q.Scan(&rows).Error; err != nil {
		return page, err
	}
	rows, more := utils.TrimPage(rows, f.Limit)
	for _, r := range rows {
		page.Rows = append(page.Rows, toDecisionRow(r))
	}
	if more {
		last := rows[len(rows)-1]
		c := utils.Cursor{At: last.SubmittedAt, Text: last.FullName, ID: last.ApplicationID}
		if last.Feedback != nil && *last.Feedback != "" {
			c.Rank = 1
		}
		page.NextCursor = c.Encode()
	}
	return page, nil
}

// GetDecisionRow reads one application's row, so a write knows who owes the
// feedback and which kind applies.
func (d *DecisionDB) GetDecisionRow(ctx context.Context, applicationID string) (models.DecisionRow, error) {
	var row decisionRow
	err := decisionsFrom(d.db.WithContext(ctx), DecisionFilter{}, applicationID).Take(&row).Error
	if err != nil {
		return models.DecisionRow{}, utils.DBErr(err)
	}
	return toDecisionRow(row), nil
}

// UpsertDecisionDraft writes the per-applicant parts and returns the whole row.
// Marking sent also rejects the applicant and unmarking restores their stage:
// the email going out is the decision, so both happen in one transaction.
func (d *DecisionDB) UpsertDecisionDraft(ctx context.Context, applicationID string, in DecisionDraftUpdate) (models.DecisionRow, error) {
	var author, sentBy any
	if in.AuthorNUID != "" {
		author = in.AuthorNUID
	}
	if in.SentBy != "" {
		sentBy = in.SentBy
	}

	err := d.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		// Read before the upsert, so marking sent records the stage being left.
		if in.MarkSent != nil && *in.MarkSent {
			var app models.Application
			if err := tx.Select("stage").Where("id = ?", applicationID).Take(&app).Error; err != nil {
				return utils.DBErr(err)
			}
			// Re-marking must not stamp 'rejected', or unmarking becomes a no-op.
			if !outOfProcess(app.Stage) {
				in.PreviousStage = &app.Stage
			}
		}

		// A NULL argument leaves a column alone and "" clears it, which
		// COALESCE alone can't express.
		keepOrClear := func(col string, v *string) clause.Assignment {
			return clause.Assignment{Column: clause.Column{Name: col}, Value: gorm.Expr(
				"CASE WHEN ?::text IS NULL THEN decision_drafts."+col+" ELSE NULLIF(?::text, '') END", v, v)}
		}
		sent := in.MarkSent != nil && *in.MarkSent
		insert := map[string]any{
			"application_id": applicationID,
			"kind":           in.Kind,
			"feedback":       gorm.Expr("NULLIF(?::text, '')", in.Feedback),
			"compliments":    gorm.Expr("NULLIF(?::text, '')", in.Compliments),
			"body_override":  gorm.Expr("NULLIF(?::text, '')", in.BodyOverride),
			"author_nuid":    author,
			"sent_at":        nil,
			"sent_by":        nil,
			"previous_stage": in.PreviousStage,
		}
		if sent {
			insert["sent_at"] = gorm.Expr("NOW()")
			insert["sent_by"] = sentBy
		}
		err := tx.Model(&decisionDraft{}).Clauses(clause.OnConflict{
			Columns: []clause.Column{{Name: "application_id"}},
			DoUpdates: clause.Set{
				{Column: clause.Column{Name: "kind"}, Value: clause.Column{Table: "excluded", Name: "kind"}},
				keepOrClear("feedback", in.Feedback),
				keepOrClear("compliments", in.Compliments),
				keepOrClear("body_override", in.BodyOverride),
				{Column: clause.Column{Name: "author_nuid"}, Value: gorm.Expr("COALESCE(?::text, decision_drafts.author_nuid)", author)},
				{Column: clause.Column{Name: "sent_at"}, Value: gorm.Expr(
					"CASE WHEN ?::boolean IS NULL THEN decision_drafts.sent_at WHEN ?::boolean THEN COALESCE(decision_drafts.sent_at, NOW()) END",
					in.MarkSent, in.MarkSent)},
				{Column: clause.Column{Name: "sent_by"}, Value: gorm.Expr(
					"CASE WHEN ?::boolean IS NULL THEN decision_drafts.sent_by WHEN ?::boolean THEN COALESCE(decision_drafts.sent_by, ?::text) END",
					in.MarkSent, in.MarkSent, sentBy)},
				{Column: clause.Column{Name: "previous_stage"}, Value: gorm.Expr(
					"COALESCE(EXCLUDED.previous_stage, decision_drafts.previous_stage)")},
			},
		}).Create(insert).Error
		if err != nil {
			return err
		}

		if in.MarkSent != nil {
			return applyDecisionStage(ctx, tx, applicationID, *in.MarkSent)
		}
		return nil
	})
	if err != nil {
		return models.DecisionRow{}, err
	}
	return d.GetDecisionRow(ctx, applicationID)
}

func applyDecisionStage(ctx context.Context, tx *gorm.DB, applicationID string, sent bool) error {
	apps := tx.Model(&models.Application{}).Where("id = ?", applicationID)
	if sent {
		var app models.Application
		if err := tx.Select("stage").Where("id = ?", applicationID).Take(&app).Error; err != nil {
			return utils.DBErr(err)
		}
		if outOfProcess(app.Stage) {
			return nil
		}
		if err := workflow.GuardMoves(ctx, tx, workflow.Move{ApplicationID: applicationID, To: models.StageRejected}); err != nil {
			return err
		}
		return apps.UpdateColumn("stage", models.StageRejected).Error
	}
	var rows []struct {
		Stage         models.ApplicationStage
		PreviousStage *models.ApplicationStage
	}
	if err := tx.Table("applications a").Select("a.stage, d.previous_stage").
		Joins("JOIN decision_drafts d ON d.application_id = a.id").
		Where("a.id = ?", applicationID).Scan(&rows).Error; err != nil {
		return err
	}
	if len(rows) == 0 || rows[0].Stage != models.StageRejected || rows[0].PreviousStage == nil {
		return nil
	}
	prev := *rows[0].PreviousStage
	if err := workflow.GuardMoves(ctx, tx, workflow.Move{ApplicationID: applicationID, To: prev, Restore: true}); err != nil {
		return err
	}
	return apps.UpdateColumn("stage", prev).Error
}

func toDecisionRow(r decisionRow) models.DecisionRow {
	return models.DecisionRow{
		ApplicationID: r.ApplicationID,
		CycleID:       r.CycleID,
		RoleID:        r.RoleID,
		ApplicantNUID: r.ApplicantNUID,
		FullName:      r.FullName,
		Email:         r.Email,
		Stage:         r.Stage,
		Kind:          r.Kind,
		Status:        r.Status,
		Interviewers:  interviewersOf(r),
		Feedback:      r.Feedback,
		Compliments:   r.Compliments,
		BodyOverride:  r.BodyOverride,
		AuthorNUID:    r.AuthorNUID,
		AuthorName:    r.AuthorName,
		SentAt:        r.SentAt,
		SentBy:        r.SentBy,
		UpdatedAt:     r.UpdatedAt,
	}
}

func interviewersOf(r decisionRow) []models.DecisionInterviewer {
	out := make([]models.DecisionInterviewer, len(r.InterviewerNUIDs))
	for i, nuid := range r.InterviewerNUIDs {
		out[i] = models.DecisionInterviewer{NUID: nuid}
		if i < len(r.InterviewerNames) {
			out[i].Name = r.InterviewerNames[i]
		}
	}
	return out
}

// outOfProcess stages keep their stage when a letter is marked sent; anyone else is rejected by it.
func outOfProcess(s models.ApplicationStage) bool {
	return s == models.StageRejected || s == models.StageWithdrawn
}

// MarkGenericSent marks unsent no-interview letters sent and rejects their applicants.
func (d *DecisionDB) MarkGenericSent(ctx context.Context, cycleID string, applicationIDs []string, sentBy string) (int, error) {
	generic := models.DecisionRejectionGeneric
	var rows []struct {
		ApplicationID string
		Stage         models.ApplicationStage
	}
	err := d.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := decisionsFrom(tx, DecisionFilter{CycleID: cycleID, ApplicationIDs: applicationIDs, Kind: &generic}, "").
			Where("dd.sent_at IS NULL").Scan(&rows).Error; err != nil {
			return err
		}
		if len(rows) == 0 {
			return nil
		}
		ids := make([]string, len(rows))
		moves := []workflow.Move{}
		drafts := make([]map[string]any, len(rows))
		for i, r := range rows {
			ids[i] = r.ApplicationID
			var prev any
			if !outOfProcess(r.Stage) {
				moves = append(moves, workflow.Move{ApplicationID: r.ApplicationID, To: models.StageRejected})
				prev = r.Stage
			}
			drafts[i] = map[string]any{
				"application_id": r.ApplicationID,
				"kind":           generic,
				"sent_at":        gorm.Expr("NOW()"),
				"sent_by":        sentBy,
				"previous_stage": prev,
			}
		}
		if err := workflow.GuardMoves(ctx, tx, moves...); err != nil {
			return err
		}
		if err := tx.Model(&decisionDraft{}).Clauses(clause.OnConflict{
			Columns: []clause.Column{{Name: "application_id"}},
			DoUpdates: clause.Set{
				{Column: clause.Column{Name: "sent_at"}, Value: gorm.Expr("COALESCE(decision_drafts.sent_at, NOW())")},
				{Column: clause.Column{Name: "sent_by"}, Value: gorm.Expr("COALESCE(decision_drafts.sent_by, EXCLUDED.sent_by)")},
				{Column: clause.Column{Name: "previous_stage"}, Value: gorm.Expr("COALESCE(EXCLUDED.previous_stage, decision_drafts.previous_stage)")},
			},
		}).Create(drafts).Error; err != nil {
			return err
		}
		return tx.Model(&models.Application{}).Where("id IN ? AND stage NOT IN ?", ids, []models.ApplicationStage{models.StageRejected, models.StageWithdrawn}).
			UpdateColumn("stage", models.StageRejected).Error
	})
	return len(rows), err
}

// Reject rejects one applicant now and drops their unfinished assignments; the letter stays unsent.
func (d *DecisionDB) Reject(ctx context.Context, applicationID string) error {
	return d.RejectMany(ctx, []string{applicationID})
}

// RejectMany rejects every applicant in one transaction, so one that can't be rejected stops them all.
// Queries don't scale with the count: one per applicant ran past the request deadline on big batches.
func (d *DecisionDB) RejectMany(ctx context.Context, applicationIDs []string) error {
	ids := slices.Compact(slices.Sorted(slices.Values(applicationIDs)))
	if len(ids) == 0 {
		return nil
	}
	return d.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error { return rejectIn(ctx, tx, ids) })
}

func rejectIn(ctx context.Context, tx *gorm.DB, ids []string) error {
	var apps []models.Application
	if err := tx.Select("id, stage").Where("id IN ?", ids).Find(&apps).Error; err != nil {
		return err
	}
	if len(apps) != len(ids) {
		return utils.ErrNotFound
	}
	moves := make([]workflow.Move, 0, len(apps))
	previous := make(map[string]models.ApplicationStage, len(apps))
	for _, a := range apps {
		switch a.Stage {
		case models.StageDraft, models.StageAccepted, models.StageRejected:
			return huma.Error409Conflict(fmt.Sprintf("can't reject an applicant who is %s", a.Stage))
		}
		moves = append(moves, workflow.Move{ApplicationID: a.ID, To: models.StageRejected})
		previous[a.ID] = a.Stage
	}
	if err := workflow.GuardMoves(ctx, tx, moves...); err != nil {
		return err
	}
	if err := workflow.DropUnfinishedWork(tx, ids...); err != nil {
		return err
	}
	if err := tx.Model(&models.Application{}).Where("id IN ?", ids).UpdateColumn("stage", models.StageRejected).Error; err != nil {
		return err
	}
	// After the drop, so an interviewer who never met them doesn't make it a post-interview letter.
	var rows []decisionRow
	if err := decisionsFrom(tx, DecisionFilter{ApplicationIDs: ids}, "").Scan(&rows).Error; err != nil {
		return err
	}
	if len(rows) != len(ids) {
		return utils.ErrNotFound
	}
	drafts := make([]map[string]any, 0, len(rows))
	for _, r := range rows {
		drafts = append(drafts, map[string]any{"application_id": r.ApplicationID, "kind": r.Kind, "previous_stage": previous[r.ApplicationID]})
	}
	return tx.Model(&decisionDraft{}).Clauses(clause.OnConflict{
		Columns:   []clause.Column{{Name: "application_id"}},
		DoUpdates: clause.AssignmentColumns([]string{"previous_stage"}),
	}).Create(drafts).Error
}

// SetStage moves one applicant to any stage by hand. Rejecting goes through rejectIn so the letter waits on
// the Feedback page; leaving rejected is refused once that letter is sent. Accepted belongs to the draft.
func (d *DecisionDB) SetStage(ctx context.Context, applicationID string, to models.ApplicationStage) error {
	if to == models.StageDraft || to == models.StageAccepted {
		return huma.Error422UnprocessableEntity(fmt.Sprintf("can't set the stage to %s by hand", to))
	}
	return d.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var app models.Application
		if err := tx.Select("stage").Where("id = ?", applicationID).Take(&app).Error; err != nil {
			return utils.DBErr(err)
		}
		switch {
		case app.Stage == to:
			return nil
		case app.Stage == models.StageDraft:
			return huma.Error409Conflict("a draft moves only when its applicant submits it")
		case app.Stage == models.StageAccepted:
			return huma.Error409Conflict("accepted applicants move by undoing their pick in the draft")
		case to == models.StageRejected:
			return rejectIn(ctx, tx, []string{applicationID})
		}
		if app.Stage == models.StageRejected {
			var sent int64
			if err := tx.Model(&decisionDraft{}).Where("application_id = ? AND sent_at IS NOT NULL", applicationID).Count(&sent).Error; err != nil {
				return err
			}
			if sent > 0 {
				return huma.Error409Conflict("their rejection letter is marked sent; unmark it on the Feedback page first")
			}
			if err := tx.Model(&decisionDraft{}).Where("application_id = ?", applicationID).UpdateColumn("previous_stage", nil).Error; err != nil {
				return err
			}
		}
		if err := workflow.GuardMoves(ctx, tx, workflow.Move{ApplicationID: applicationID, To: to, Force: true}); err != nil {
			return err
		}
		if to == models.StageWithdrawn {
			if err := workflow.DropUnfinishedWork(tx, applicationID); err != nil {
				return err
			}
		}
		return tx.Model(&models.Application{}).Where("id = ?", applicationID).UpdateColumn("stage", to).Error
	})
}

// Unreject puts back an applicant rejected but not yet sent a letter. Dropped assignments stay dropped.
func (d *DecisionDB) Unreject(ctx context.Context, applicationID string) error {
	return d.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var rows []struct {
			Stage         models.ApplicationStage
			PreviousStage *models.ApplicationStage
			SentAt        *time.Time
		}
		if err := tx.Table("applications a").Select("a.stage, d.previous_stage, d.sent_at").
			Joins("LEFT JOIN decision_drafts d ON d.application_id = a.id").
			Where("a.id = ?", applicationID).Scan(&rows).Error; err != nil {
			return err
		}
		if len(rows) == 0 {
			return utils.ErrNotFound
		}
		r := rows[0]
		switch {
		case r.Stage != models.StageRejected || r.PreviousStage == nil:
			return huma.Error409Conflict("this applicant isn't rejected, or was rejected some other way")
		case r.SentAt != nil:
			return huma.Error409Conflict("their letter is marked sent; unmark it on the Feedback page instead")
		}
		if err := workflow.GuardMoves(ctx, tx, workflow.Move{ApplicationID: applicationID, To: *r.PreviousStage, Restore: true}); err != nil {
			return err
		}
		if err := tx.Model(&decisionDraft{}).Where("application_id = ?", applicationID).UpdateColumn("previous_stage", nil).Error; err != nil {
			return err
		}
		return tx.Model(&models.Application{}).Where("id = ?", applicationID).UpdateColumn("stage", *r.PreviousStage).Error
	})
}
