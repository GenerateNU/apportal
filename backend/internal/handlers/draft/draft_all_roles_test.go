package draft

import (
	"testing"

	"github.com/google/uuid"

	"github.com/GenerateNU/apportal/backend/internal/access"
	"github.com/GenerateNU/apportal/backend/internal/handlers/role"
	"github.com/GenerateNU/apportal/backend/internal/middleware"
	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/testutil"
	"github.com/GenerateNU/apportal/backend/internal/workflow"
)

func TestFinishAllPositionsBoardDecidesEveryRole(t *testing.T) {
	db := testutil.TestDB(t)
	exec := func(sql string, args ...any) {
		t.Helper()
		if err := db.Exec(sql, args...).Error; err != nil {
			t.Fatal(err)
		}
	}
	chief := "t" + uuid.NewString()[:12]
	exec("INSERT INTO users (nuid, email, full_name, roles) VALUES (?, ?, ?, '{applicant}'::user_role[])", chief, chief+"@test.example", chief)
	branch, cycle, newbie, returner := uuid.NewString(), uuid.NewString(), uuid.NewString(), uuid.NewString()
	exec("INSERT INTO branches (id, name) VALUES (?, ?)", branch, "test-"+branch)
	exec("INSERT INTO cycles (id, branch_id, name, status, application_type) VALUES (?, ?, 'Test', 'open', 'member')", cycle, branch)
	if err := workflow.EnsureSteps(db, cycle); err != nil {
		t.Fatal(err)
	}
	exec("INSERT INTO roles (id, cycle_id, name) VALUES (?, ?, 'New'), (?, ?, 'Returner')", newbie, cycle, returner, cycle)
	exec("INSERT INTO cycle_staff (cycle_id, user_nuid, role) VALUES (?, ?, 'chief')", cycle, chief)
	app := func(roleID string, stage models.ApplicationStage) string {
		applicant := "t" + uuid.NewString()[:12]
		exec("INSERT INTO users (nuid, email, full_name) VALUES (?, ?, ?)", applicant, applicant+"@test.example", applicant)
		id := uuid.NewString()
		exec("INSERT INTO applications (id, cycle_id, user_nuid, role_id, stage, submitted_at) VALUES (?, ?, ?, ?, ?, now())", id, cycle, applicant, roleID, stage)
		return id
	}
	app(newbie, models.StageSelection)
	app(returner, models.StageSelection)
	app(returner, models.StageSelection)
	var board string
	if err := db.Raw("INSERT INTO drafts (cycle_id, status, created_by) VALUES (?, 'complete', ?) RETURNING id", cycle, chief).Scan(&board).Error; err != nil {
		t.Fatal(err)
	}

	s := &draftService{access: access.NewChecker(db), draftDB: NewDraftDB(db), roleDB: role.NewRoleDB(db), workflow: workflow.NewService(db)}
	ctx := middleware.WithIntent(testutil.WithActor(middleware.Actor{NUID: chief, Roles: []models.UserRole{models.UserRoleApplicant}}), middleware.Intent{Confirm: true})

	if err := s.requireDraftEditable(ctx, board); err != nil {
		t.Fatalf("a complete board with applicants left in both roles should be editable: %v", err)
	}
	out, err := s.finish(ctx, &DraftIDInput{ID: board})
	if err != nil {
		t.Fatal(err)
	}
	if out.Body.Rejected != 3 {
		t.Fatalf("rejected %d, want all 3 across both roles", out.Body.Rejected)
	}
	again, err := s.finish(ctx, &DraftIDInput{ID: board})
	if err != nil {
		t.Fatalf("finishing twice should be safe: %v", err)
	}
	if again.Body.Rejected != 0 {
		t.Fatalf("second finish rejected %d, want 0", again.Body.Rejected)
	}
}
