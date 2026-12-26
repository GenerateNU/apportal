package cycleworkflow

import (
	"testing"

	"github.com/GenerateNU/apportal/backend/internal/handlers/application"
	"github.com/GenerateNU/apportal/backend/internal/models"
)

func TestWithdrawDropsOpenWork(t *testing.T) {
	f := newFixture(t)
	f.openApplications()
	one, many := f.apps[0], f.apps[1]
	f.exec("UPDATE applications SET stage = 'lead_review' WHERE id IN (?, ?)", one, many)
	for _, app := range []string{one, many} {
		f.assignReviewer(app)
		f.exec("INSERT INTO lead_assignments (application_id, lead_nuid, assigned_by) VALUES (?, ?, ?)", app, f.leadB.NUID, f.chiefA.NUID)
		f.exec("INSERT INTO written_reviews (application_id, reviewer_nuid, submitted_at) VALUES (?, ?, now())", app, f.leadB.NUID)
		f.interview(app, f.leadA.NUID, f.leadB.NUID)
	}
	db := application.NewApplicationDB(f.db)
	withdrawn := models.StageWithdrawn

	if _, err := db.UpdateApplication(f.confirmed(f.chiefA), one, application.ApplicationUpdate{Stage: &withdrawn}); err != nil {
		t.Fatalf("withdraw: %v", err)
	}
	if _, err := db.SetStages(f.confirmed(f.chiefA), []string{many}, withdrawn); err != nil {
		t.Fatalf("withdraw many: %v", err)
	}

	for _, app := range []string{one, many} {
		f.wantStage(app, models.StageWithdrawn)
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
	}
}
