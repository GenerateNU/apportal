package cycle

import (
	"testing"

	"github.com/google/uuid"

	"github.com/GenerateNU/apportal/backend/internal/access"
	"github.com/GenerateNU/apportal/backend/internal/middleware"
	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/testutil"
	"github.com/GenerateNU/apportal/backend/internal/workflow"
)

func TestAdminReopensAClosedCycle(t *testing.T) {
	db := testutil.TestDB(t)
	exec := func(sql string, args ...any) {
		t.Helper()
		if err := db.Exec(sql, args...).Error; err != nil {
			t.Fatal(err)
		}
	}
	nuid := "t" + uuid.NewString()[:12]
	exec("INSERT INTO users (nuid, email, full_name, roles) VALUES (?, ?, ?, '{admin}')", nuid, nuid+"@test.example", nuid)
	branch, cycle := uuid.NewString(), uuid.NewString()
	exec("INSERT INTO branches (id, name) VALUES (?, ?)", branch, "test-"+branch)
	exec("INSERT INTO cycles (id, branch_id, name, status, application_type) VALUES (?, ?, 'Test', 'closed', 'member')", cycle, branch)

	s := &cycleService{access: access.NewChecker(db), cycleDB: NewCycleDB(db), workflow: workflow.NewService(db)}
	as := testutil.WithActor(middleware.Actor{NUID: nuid, Roles: []models.UserRole{models.UserRoleAdmin}})
	open := models.CycleOpen
	in := &UpdateCycleInput{ID: cycle}
	in.Body.Status = &open

	if _, err := s.update(as, in); err == nil {
		t.Fatal("reopening needs confirmation")
	}
	out, err := s.update(middleware.WithIntent(as, middleware.Intent{Confirm: true}), in)
	if err != nil {
		t.Fatal(err)
	}
	if out.Body.Status != models.CycleOpen {
		t.Errorf("status: %s", out.Body.Status)
	}
}
