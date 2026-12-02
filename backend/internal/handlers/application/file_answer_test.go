package application

import (
	"context"
	"net/http"
	"strings"
	"testing"

	"github.com/google/uuid"

	"github.com/GenerateNU/apportal/backend/internal/handlers/answer"
	"github.com/GenerateNU/apportal/backend/internal/handlers/challenge"
	"github.com/GenerateNU/apportal/backend/internal/handlers/codesubmission"
	"github.com/GenerateNU/apportal/backend/internal/handlers/question"
	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/testutil"
)

func TestSubmitChecksLinkAndFileAnswers(t *testing.T) {
	db := testutil.TestDB(t)
	exec := func(sql string, args ...any) {
		t.Helper()
		if err := db.Exec(sql, args...).Error; err != nil {
			t.Fatal(err)
		}
	}
	id := uuid.NewString
	branch, cycle, role, resume, either, essay, app, nuid := id(), id(), id(), id(), id(), id(), id(), "f"+id()[:12]
	exec("INSERT INTO branches (id, name) VALUES (?, ?)", branch, "test-"+branch)
	exec("INSERT INTO cycles (id, branch_id, name, status, application_type) VALUES (?, ?, 'Test', 'open', 'member')", cycle, branch)
	exec("INSERT INTO roles (id, cycle_id, name) VALUES (?, ?, 'Engineer')", role, cycle)
	exec(`INSERT INTO questions (id, cycle_id, role_id, question_text, question_type) VALUES
		(?, ?, ?, 'Resume', 'file'), (?, ?, ?, 'Portfolio', 'url_or_file'), (?, ?, ?, 'Why us', 'long_answer')`,
		resume, cycle, role, either, cycle, role, essay, cycle, role)
	exec("INSERT INTO users (nuid, email, full_name) VALUES (?, ?, 'Applicant')", nuid, nuid+"@test.example")
	exec("INSERT INTO applications (id, cycle_id, user_nuid, role_id, stage) VALUES (?, ?, ?, ?, 'draft')", app, cycle, nuid, role)
	exec(`INSERT INTO written_answers (application_id, question_id, answer_text, answer_file_path) VALUES
		(?, ?, 'https://drive.example/resume', NULL), (?, ?, 'https://site.example', NULL), (?, ?, 'Because', NULL)`,
		app, resume, app, either, app, essay)

	s := &applicationService{answers: answer.NewAnswerDB(db), challengeDB: challenge.NewChallengeDB(db),
		codeSubmissionDB: codesubmission.NewCodeSubmissionDB(db), questionDB: question.NewQuestionDB(db)}
	a := models.Application{ID: app, CycleID: cycle, RoleID: role}
	submit := func() error { return s.requireComplete(context.Background(), a) }

	err := submit()
	testutil.WantStatus(t, err, http.StatusUnprocessableEntity)
	if !strings.Contains(err.Error(), "takes a PDF upload") {
		t.Fatalf("a link on an upload-only question is refused: %v", err)
	}

	exec("UPDATE written_answers SET answer_text = NULL, answer_file_path = 'applications/a/resume.pdf' WHERE question_id = ?", resume)
	exec("UPDATE written_answers SET answer_text = NULL, answer_file_path = 'applications/a/site.pdf' WHERE question_id = ?", either)
	if err := submit(); err != nil {
		t.Fatalf("a PDF on the upload question, and either kind on link-or-file, submits: %v", err)
	}

	exec("UPDATE written_answers SET answer_file_path = 'applications/a/essay.pdf' WHERE question_id = ?", essay)
	err = submit()
	testutil.WantStatus(t, err, http.StatusUnprocessableEntity)
	if !strings.Contains(err.Error(), "doesn't take a file upload") {
		t.Fatalf("a file on a text question is refused: %v", err)
	}
}

func TestQuestionTypesThatTakeLinksAndFiles(t *testing.T) {
	cases := map[models.QuestionType][3]bool{
		models.QuestionURL:        {true, false, false},
		models.QuestionFile:       {false, true, true},
		models.QuestionURLOrFile:  {true, true, true},
		models.QuestionLongAnswer: {false, false, false},
		models.QuestionScore:      {false, false, false},
	}
	for qt, want := range cases {
		got := [3]bool{qt.TakesLink(), qt.TakesFile(), qt.ApplicationOnly()}
		if got != want {
			t.Errorf("%s: link/file/application-only = %v, want %v", qt, got, want)
		}
	}
}
