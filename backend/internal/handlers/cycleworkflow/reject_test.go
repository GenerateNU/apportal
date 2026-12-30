package cycleworkflow

import (
	"net/http"
	"testing"

	"github.com/GenerateNU/apportal/backend/internal/handlers/decision"
	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/testutil"
)

func TestRejectDropsOpenWorkAndUndoes(t *testing.T) {
	f := newFixture(t)
	f.openApplications()
	app := f.apps[0]
	f.exec("UPDATE applications SET stage = 'lead_review' WHERE id = ?", app)
	f.assignReviewer(app)
	f.exec("INSERT INTO lead_assignments (application_id, lead_nuid, assigned_by) VALUES (?, ?, ?)", app, f.leadB.NUID, f.chiefA.NUID)
	f.exec("INSERT INTO written_reviews (application_id, reviewer_nuid, submitted_at) VALUES (?, ?, now())", app, f.leadB.NUID)
	f.interview(app, f.leadA.NUID, f.leadB.NUID)
	db := decision.NewDecisionDB(f.db)

	if err := db.Reject(f.confirmed(f.chiefA), app); err != nil {
		t.Fatalf("reject: %v", err)
	}
	f.wantStage(app, models.StageRejected)
	count := func(sql string) int64 {
		var n int64
		f.must(f.db.Raw(sql, app).Scan(&n).Error)
		return n
	}
	if n := count("SELECT count(*) FROM lead_assignments WHERE application_id = ?"); n != 1 {
		t.Errorf("only the submitted reviewer stays assigned, got %d", n)
	}
	if n := count("SELECT count(*) FROM interviewers x JOIN interviews i ON i.id = x.interview_id WHERE i.application_id = ?"); n != 0 {
		t.Errorf("unconducted interviewer dropped, got %d", n)
	}
	if n := count("SELECT count(*) FROM interview_reviewers x JOIN interviews i ON i.id = x.interview_id WHERE i.application_id = ?"); n != 0 {
		t.Errorf("unsubmitted recording reviewer dropped, got %d", n)
	}
	var kind models.DecisionKind
	f.must(f.db.Raw("SELECT kind FROM decision_drafts WHERE application_id = ? AND sent_at IS NULL", app).Scan(&kind).Error)
	if kind != models.DecisionRejectionGeneric {
		t.Errorf("no interview happened, so the letter is generic: %q", kind)
	}

	testutil.WantStatus(t, db.Reject(f.confirmed(f.chiefA), app), http.StatusConflict)

	if err := db.Unreject(f.confirmed(f.chiefA), app); err != nil {
		t.Fatalf("unreject: %v", err)
	}
	f.wantStage(app, models.StageLeadReview)
	testutil.WantStatus(t, db.Unreject(f.confirmed(f.chiefA), app), http.StatusConflict)

	f.must(db.Reject(f.confirmed(f.chiefA), app))
	f.exec("UPDATE decision_drafts SET sent_at = now() WHERE application_id = ?", app)
	testutil.WantStatus(t, db.Unreject(f.confirmed(f.chiefA), app), http.StatusConflict)
}

func TestRejectManyIsAllOrNothing(t *testing.T) {
	f := newFixture(t)
	f.openApplications()
	a, b := f.apps[0], f.apps[1]
	c := f.application(f.cycleA, f.roleA, models.StageAccepted)
	f.exec("UPDATE applications SET stage = 'lead_review' WHERE id IN (?, ?)", a, b)
	db := decision.NewDecisionDB(f.db)

	testutil.WantStatus(t, db.RejectMany(f.confirmed(f.chiefA), []string{a, b, c}), http.StatusConflict)
	f.wantStage(a, models.StageLeadReview)

	if err := db.RejectMany(f.confirmed(f.chiefA), []string{a, b}); err != nil {
		t.Fatalf("reject many: %v", err)
	}
	f.wantStage(a, models.StageRejected)
	f.wantStage(b, models.StageRejected)
}

func TestRejectWithdrawnAndUndo(t *testing.T) {
	f := newFixture(t)
	f.openApplications()
	app := f.application(f.cycleA, f.roleA, models.StageWithdrawn)
	db := decision.NewDecisionDB(f.db)

	if err := db.Reject(f.confirmed(f.chiefA), app); err != nil {
		t.Fatalf("reject withdrawn: %v", err)
	}
	f.wantStage(app, models.StageRejected)
	var kind models.DecisionKind
	f.must(f.db.Raw("SELECT kind FROM decision_drafts WHERE application_id = ?", app).Scan(&kind).Error)
	if kind != models.DecisionRejectionGeneric {
		t.Errorf("letter kind %q", kind)
	}
	f.must(db.Unreject(f.confirmed(f.chiefA), app))
	f.wantStage(app, models.StageWithdrawn)
}

func TestSetStageByHand(t *testing.T) {
	f := newFixture(t)
	f.openApplications()
	app := f.apps[0]
	f.exec("UPDATE applications SET stage = 'lead_review' WHERE id = ?", app)
	db := decision.NewDecisionDB(f.db)
	ctx := f.confirmed(f.chiefA)

	f.must(db.SetStage(ctx, app, models.StageInterview))
	f.wantStage(app, models.StageInterview)

	f.must(db.SetStage(ctx, app, models.StageWithdrawn))
	f.wantStage(app, models.StageWithdrawn)

	f.must(db.SetStage(ctx, app, models.StageRejected))
	f.wantStage(app, models.StageRejected)
	var drafts int64
	f.must(f.db.Raw("SELECT count(*) FROM decision_drafts WHERE application_id = ?", app).Scan(&drafts).Error)
	if drafts != 1 {
		t.Errorf("rejecting by hand leaves a letter, got %d drafts", drafts)
	}

	f.must(db.SetStage(ctx, app, models.StageLeadReview))
	f.wantStage(app, models.StageLeadReview)

	testutil.WantStatus(t, db.SetStage(ctx, app, models.StageAccepted), http.StatusUnprocessableEntity)
	f.must(db.SetStage(ctx, app, models.StageRejected))
	f.exec("UPDATE decision_drafts SET sent_at = now() WHERE application_id = ?", app)
	testutil.WantStatus(t, db.SetStage(ctx, app, models.StageLeadReview), http.StatusConflict)
}
