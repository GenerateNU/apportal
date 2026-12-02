package question

import (
	"net/http"
	"testing"

	"github.com/google/uuid"

	"github.com/GenerateNU/apportal/backend/internal/access"
	"github.com/GenerateNU/apportal/backend/internal/handlers/role"
	"github.com/GenerateNU/apportal/backend/internal/middleware"
	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/testutil"
	"github.com/GenerateNU/apportal/backend/internal/workflow"
)

func TestAnsweredLinkQuestionCanOnlyWidenToLinkOrFile(t *testing.T) {
	db := testutil.TestDB(t)
	exec := func(sql string, args ...any) {
		t.Helper()
		if err := db.Exec(sql, args...).Error; err != nil {
			t.Fatal(err)
		}
	}
	id := uuid.NewString
	branch, cycle, roleID, q, app, chief, nuid := id(), id(), id(), id(), id(), "c"+id()[:12], "a"+id()[:12]
	exec("INSERT INTO branches (id, name) VALUES (?, ?)", branch, "test-"+branch)
	exec("INSERT INTO cycles (id, branch_id, name, status, application_type) VALUES (?, ?, 'Test', 'open', 'member')", cycle, branch)
	exec("INSERT INTO roles (id, cycle_id, name) VALUES (?, ?, 'Engineer')", roleID, cycle)
	exec("INSERT INTO users (nuid, email, full_name) VALUES (?, ?, 'Chief'), (?, ?, 'Applicant')", chief, chief+"@test.example", nuid, nuid+"@test.example")
	exec("INSERT INTO cycle_staff (cycle_id, user_nuid, role) VALUES (?, ?, 'chief')", cycle, chief)
	exec("INSERT INTO questions (id, cycle_id, role_id, question_text, question_type) VALUES (?, ?, ?, 'Portfolio', 'url')", q, cycle, roleID)
	exec("INSERT INTO applications (id, cycle_id, user_nuid, role_id, stage) VALUES (?, ?, ?, ?, 'draft')", app, cycle, nuid, roleID)
	exec("INSERT INTO written_answers (application_id, question_id, answer_text) VALUES (?, ?, 'https://site.example')", app, q)

	s := &questionService{access: access.NewChecker(db), questionDB: NewQuestionDB(db), roleDB: role.NewRoleDB(db), workflow: workflow.NewService(db)}
	ctx := testutil.WithActor(middleware.Actor{NUID: chief, Roles: []models.UserRole{models.UserRoleApplicant}})
	change := func(to models.QuestionType) error {
		in := &UpdateQuestionInput{ID: q}
		in.Body.QuestionType = &to
		_, err := s.update(ctx, in)
		return err
	}

	testutil.WantStatus(t, change(models.QuestionFile), http.StatusConflict)
	if err := change(models.QuestionURLOrFile); err != nil {
		t.Fatalf("widening an answered link question to link-or-file keeps every answer valid: %v", err)
	}
	testutil.WantStatus(t, change(models.QuestionURL), http.StatusConflict)
}
