package cycleworkflow

import (
	"context"
	"net/http"
	"strings"
	"testing"
	"time"

	"gorm.io/gorm"

	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/staffing"
	"github.com/GenerateNU/apportal/backend/internal/workflow"
)

func TestAdminReleasesBeforeAnyoneIsAssigned(t *testing.T) {
	f := newFixture(t)
	f.openApplications()
	f.deadline(f.roleA, models.StepReviews, models.KindReviewer, f.now.Add(time.Hour))

	_, err := f.s.workflow.Release(f.confirmed(f.chiefA), f.cycleA, f.roleA, models.StepReviews)
	hardRefusal(t, err, http.StatusConflict)
	if !strings.Contains(err.Error(), "assign reviewers") {
		t.Fatalf("a chief is told to assign reviewers first: %v", err)
	}

	_, err = f.s.workflow.Release(f.as(f.admin), f.cycleA, f.roleA, models.StepReviews)
	needsConfirm(t, err)

	before := len(f.overrides(workflow.OpRelease))
	if _, err := f.s.workflow.Release(f.confirmed(f.admin), f.cycleA, f.roleA, models.StepReviews); err != nil {
		t.Fatalf("confirmed admin release: %v", err)
	}
	if len(f.overrides(workflow.OpRelease)) <= before {
		t.Error("the admin override is audited")
	}
}

func TestAdminAssignsPastTheLimit(t *testing.T) {
	f := newFixture(t)
	f.openApplications()
	one := 1
	f.applied(f.s.workflow.SetAssignment(f.confirmed(f.admin), f.cycleA, models.StepReviews, models.KindReviewer, &one))
	f.assignReviewer(f.apps[0])

	guard := staffing.NewGuard()
	try := func(ctx context.Context) error {
		return f.db.Transaction(func(tx *gorm.DB) error {
			return guard.CheckAdd(ctx, tx, f.apps[0], f.chiefA.NUID, models.KindReviewer)
		})
	}
	err := try(f.confirmed(f.chiefA))
	hardRefusal(t, err, http.StatusConflict)
	if !strings.Contains(err.Error(), "enough people") {
		t.Fatalf("a chief can't go past the limit: %v", err)
	}
	needsConfirm(t, try(f.as(f.admin)))
	if err := try(f.confirmed(f.admin)); err != nil {
		t.Fatalf("confirmed admin add past the limit: %v", err)
	}
	if len(f.overrides(workflow.OpAdminOverride)) == 0 {
		t.Error("the admin override is audited")
	}
}
