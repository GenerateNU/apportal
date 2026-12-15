package cycleworkflow

import (
	"context"
	"errors"
	"testing"

	"gorm.io/gorm"

	"github.com/GenerateNU/apportal/backend/internal/handlers/leadassignment"
	"github.com/GenerateNU/apportal/backend/internal/utils"
)

func TestSubmittedReviewerCantBeRemoved(t *testing.T) {
	f := newFixture(t)
	f.assignReviewer(f.apps[0])
	f.assignReviewer(f.apps[1])
	f.submitReviews(f.apps[0])
	id := func(app string) string {
		var s string
		f.must(f.db.Raw("SELECT id FROM lead_assignments WHERE application_id = ?", app).Scan(&s).Error)
		return s
	}
	db := leadassignment.NewLeadAssignmentDB(f.db)
	pass := func(*gorm.DB, string) error { return nil }

	if err := db.Unassign(context.Background(), id(f.apps[0]), pass); !errors.Is(err, utils.ErrConflict) {
		t.Fatalf("submitted reviewer stays: %v", err)
	}
	if err := db.Unassign(context.Background(), id(f.apps[1]), pass); err != nil {
		t.Fatalf("unsubmitted reviewer goes: %v", err)
	}
}
