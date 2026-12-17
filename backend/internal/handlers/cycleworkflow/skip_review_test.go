package cycleworkflow

import (
	"context"
	"net/http"
	"testing"

	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/testutil"
	"github.com/GenerateNU/apportal/backend/internal/workflow"
)

func TestSkipReviewNeedsConfirmAndJumpsToInterviews(t *testing.T) {
	f := newFixture(t)
	f.openApplications()
	skip := func(as context.Context, ids ...string) ([]string, error) {
		moved, _, err := f.s.workflow.Advance(as, workflow.AdvanceInput{CycleID: f.cycleA, Step: models.StepReviews, ApplicationIDs: ids, Skip: true})
		return moved, err
	}

	_, err := skip(f.as(f.chiefA), f.apps[0])
	testutil.WantStatus(t, err, http.StatusConflict)
	if got := f.stage(f.apps[0]); got != models.StageSubmitted {
		t.Fatalf("an unconfirmed skip changes nothing: %s", got)
	}

	if _, err := skip(f.confirmed(f.chiefA), f.apps[0]); err != nil {
		t.Fatalf("confirmed skip with reviews never released: %v", err)
	}
	if got := f.stage(f.apps[0]); got != models.StageInterview {
		t.Errorf("submitted applicant goes straight to interviews: %s", got)
	}
	if got := f.stage(f.apps[1]); got != models.StageSubmitted {
		t.Errorf("only the skipped applicant moves: %s", got)
	}

	f.exec("UPDATE applications SET stage = 'lead_review' WHERE id = ?", f.apps[1])
	f.assignReviewer(f.apps[1])
	if _, err := skip(f.confirmed(f.chiefA), f.apps[1]); err != nil {
		t.Fatalf("skip with a review still pending: %v", err)
	}
	if got := f.stage(f.apps[1]); got != models.StageInterview {
		t.Errorf("pending reviews don't hold them back: %s", got)
	}
	var done int64
	f.must(f.db.Model(&models.CycleStep{}).Where("cycle_id = ? AND step = 'reviews' AND completed_at IS NOT NULL", f.cycleA).Count(&done).Error)
	if done != 0 {
		t.Error("skipping the last applicant out of review doesn't complete the step")
	}
}
