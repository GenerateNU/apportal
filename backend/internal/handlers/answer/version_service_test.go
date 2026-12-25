package answer

import (
	"context"
	"encoding/json"
	"net/http"
	"testing"

	"github.com/google/uuid"

	"github.com/GenerateNU/apportal/backend/internal/handlers/question"
	"github.com/GenerateNU/apportal/backend/internal/middleware"
	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/testutil"
)

func TestAdminEditRequiresAdmin(t *testing.T) {
	s := &versionService{}
	_, err := s.edit(context.Background(), &AdminEditAnswerInput{ID: uuid.NewString(), QuestionID: uuid.NewString()})
	testutil.WantStatus(t, err, http.StatusUnauthorized)

	applicant := middleware.Actor{NUID: "a1", Roles: []models.UserRole{models.UserRoleApplicant}}
	_, err = s.edit(testutil.WithActor(applicant), &AdminEditAnswerInput{ID: uuid.NewString(), QuestionID: uuid.NewString()})
	testutil.WantStatus(t, err, http.StatusForbidden)
}

func TestAdminEditLogsEveryVersion(t *testing.T) {
	db := testutil.TestDB(t)
	exec := func(sql string, args ...any) {
		t.Helper()
		if err := db.Exec(sql, args...).Error; err != nil {
			t.Fatal(err)
		}
	}
	nuid := func() string { return "t" + uuid.NewString()[:12] }
	admin, applicant := nuid(), nuid()
	for _, n := range []string{admin, applicant} {
		exec("INSERT INTO users (nuid, email, full_name) VALUES (?, ?, ?)", n, n+"@test.example", n)
	}
	branch, cycle, role, draft, submitted, q, fileQ := uuid.NewString(), uuid.NewString(), uuid.NewString(), uuid.NewString(), uuid.NewString(), uuid.NewString(), uuid.NewString()
	exec("INSERT INTO branches (id, name) VALUES (?, ?)", branch, "test-"+branch)
	exec("INSERT INTO cycles (id, branch_id, name, status, application_type) VALUES (?, ?, 'Test', 'open', 'member')", cycle, branch)
	exec("INSERT INTO roles (id, cycle_id, name) VALUES (?, ?, 'Engineer')", role, cycle)
	exec("INSERT INTO questions (id, cycle_id, role_id, question_text, question_type) VALUES (?, ?, ?, 'Availability', 'checkbox'), (?, ?, ?, 'Resume', 'file')", q, cycle, role, fileQ, cycle, role)
	exec(`UPDATE questions SET options = '["Mon","Tue","Wed"]', is_required = false WHERE id = ?`, q)
	exec("INSERT INTO applications (id, cycle_id, user_nuid, role_id, stage) VALUES (?, ?, ?, ?, 'draft')", draft, cycle, applicant, role)
	otherApplicant := nuid()
	exec("INSERT INTO users (nuid, email, full_name) VALUES (?, ?, ?)", otherApplicant, otherApplicant+"@test.example", otherApplicant)
	exec("INSERT INTO applications (id, cycle_id, user_nuid, role_id, stage, submitted_at) VALUES (?, ?, ?, ?, 'submitted', now())", submitted, cycle, otherApplicant, role)
	exec(`INSERT INTO written_answers (application_id, question_id, answer_options, submitted_at) VALUES (?, ?, '["Mon"]', now() - interval '1 day')`, submitted, q)

	s := &versionService{answers: NewAnswerDB(db), questionDB: question.NewQuestionDB(db)}
	ctx := testutil.WithActor(middleware.Actor{NUID: admin, Roles: []models.UserRole{models.UserRoleAdmin}})
	edit := func(app string, options string) (*AnswersOutput, error) {
		in := &AdminEditAnswerInput{ID: app, QuestionID: q}
		in.Body.AnswerOptions = json.RawMessage(options)
		return s.edit(ctx, in)
	}

	_, err := edit(draft, `["Tue"]`)
	testutil.WantStatus(t, err, http.StatusForbidden)

	_, err = edit(submitted, `["Fri"]`)
	testutil.WantStatus(t, err, http.StatusUnprocessableEntity)

	out, err := edit(submitted, `["Tue","Wed"]`)
	if err != nil {
		t.Fatalf("admin edits a submitted answer: %v", err)
	}
	if len(out.Body) != 1 || string(out.Body[0].AnswerOptions) != `["Tue", "Wed"]` {
		t.Fatalf("answer updated: %+v", out.Body)
	}

	type logged struct {
		EditedByNUID  string
		AnswerOptions *string
	}
	history := func() []logged {
		t.Helper()
		var rows []logged
		if err := db.Raw("SELECT edited_by_nuid, answer_options::text AS answer_options FROM written_answer_versions WHERE application_id = ? AND question_id = ? ORDER BY created_at", submitted, q).Scan(&rows).Error; err != nil {
			t.Fatal(err)
		}
		return rows
	}
	rows := history()
	if len(rows) != 2 || rows[0].EditedByNUID != otherApplicant || rows[1].EditedByNUID != admin {
		t.Fatalf("original by applicant, then edit by admin: %+v", rows)
	}

	out, err = edit(submitted, `[]`)
	if err != nil {
		t.Fatalf("admin clears an answer: %v", err)
	}
	if len(out.Body) != 0 {
		t.Fatalf("cleared answer deleted: %+v", out.Body)
	}
	rows = history()
	if len(rows) != 3 || rows[2].AnswerOptions != nil {
		t.Fatalf("clear logged as an empty version: %+v", rows)
	}

	bad := &AdminEditAnswerInput{ID: submitted, QuestionID: fileQ}
	elsewhere := "applications/" + draft + "/" + fileQ + "/x.pdf"
	bad.Body.AnswerFilePath = &elsewhere
	_, err = s.edit(ctx, bad)
	testutil.WantStatus(t, err, http.StatusUnprocessableEntity)
}
