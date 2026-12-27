package interviewboard

import (
	"testing"

	"github.com/google/uuid"

	"github.com/GenerateNU/apportal/backend/internal/access"
	"github.com/GenerateNU/apportal/backend/internal/handlers/application"
	"github.com/GenerateNU/apportal/backend/internal/middleware"
	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/testutil"
	"github.com/GenerateNU/apportal/backend/internal/workflow"
)

func TestWithdrawTakesScheduledInterviewOffBoard(t *testing.T) {
	db := testutil.TestDB(t)
	exec := func(sql string, args ...any) {
		t.Helper()
		if err := db.Exec(sql, args...).Error; err != nil {
			t.Fatal(err)
		}
	}
	nuid := func() string { return "t" + uuid.NewString()[:12] }
	admin := middleware.Actor{NUID: nuid(), Roles: []models.UserRole{models.UserRoleAdmin}}
	interviewer, applicant := nuid(), nuid()
	exec("INSERT INTO users (nuid, email, full_name, roles) VALUES (?, ?, ?, '{admin}')", admin.NUID, admin.NUID+"@test.example", admin.NUID)
	for _, n := range []string{interviewer, applicant} {
		exec("INSERT INTO users (nuid, email, full_name) VALUES (?, ?, ?)", n, n+"@test.example", n)
	}
	branch, cycle, role, app := uuid.NewString(), uuid.NewString(), uuid.NewString(), uuid.NewString()
	exec("INSERT INTO branches (id, name) VALUES (?, ?)", branch, "test-"+branch)
	exec("INSERT INTO cycles (id, branch_id, name, status, application_type) VALUES (?, ?, 'Test', 'open', 'member')", cycle, branch)
	if err := workflow.EnsureSteps(db, cycle); err != nil {
		t.Fatal(err)
	}
	exec("INSERT INTO roles (id, cycle_id, name) VALUES (?, ?, 'Engineer')", role, cycle)
	exec("INSERT INTO cycle_staff (cycle_id, user_nuid, role) VALUES (?, ?, 'lead')", cycle, interviewer)
	exec("INSERT INTO applications (id, cycle_id, user_nuid, role_id, stage) VALUES (?, ?, ?, ?, 'interview_scheduled')", app, cycle, applicant, role)
	var interview string
	if err := db.Raw("INSERT INTO interviews (application_id, scheduled_at) VALUES (?, now() + interval '1 day') RETURNING id", app).Scan(&interview).Error; err != nil {
		t.Fatal(err)
	}
	exec("INSERT INTO interviewers (interview_id, interviewer_nuid, assigned_by) VALUES (?, ?, ?)", interview, interviewer, admin.NUID)

	s := newService(access.NewChecker(db), db)
	ctx := testutil.WithActor(admin)
	onBoard := func() *InterviewBoardRow {
		t.Helper()
		out, err := s.board(ctx, &BoardInput{ID: cycle, History: true})
		if err != nil {
			t.Fatal(err)
		}
		for i, r := range out.Body.Rows {
			if r.ApplicationID == app {
				return &out.Body.Rows[i]
			}
		}
		return nil
	}

	before := onBoard()
	if before == nil || len(before.Interviewers) != 1 || before.Interviewers[0].NUID != interviewer {
		t.Fatalf("before withdrawing, the board shows the applicant with their interviewer: %+v", before)
	}

	withdrawn := models.StageWithdrawn
	confirmed := middleware.WithIntent(ctx, middleware.Intent{Confirm: true})
	if _, err := application.NewApplicationDB(db).UpdateApplication(confirmed, app, application.ApplicationUpdate{Stage: &withdrawn}); err != nil {
		t.Fatalf("withdraw: %v", err)
	}

	var left int64
	if err := db.Raw("SELECT count(*) FROM interviewers WHERE interview_id = ?", interview).Scan(&left).Error; err != nil {
		t.Fatal(err)
	}
	if left != 0 {
		t.Errorf("interviewer unassigned, %d left", left)
	}
	if after := onBoard(); after != nil {
		t.Errorf("withdrawn applicant still on the interview board: %+v", after)
	}
}
