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

func TestSubmitChecksWordLimits(t *testing.T) {
	db := testutil.TestDB(t)
	exec := func(sql string, args ...any) {
		t.Helper()
		if err := db.Exec(sql, args...).Error; err != nil {
			t.Fatal(err)
		}
	}
	branch, cycle, role, limited, open, app, nuid := uuid.NewString(), uuid.NewString(), uuid.NewString(), uuid.NewString(), uuid.NewString(), uuid.NewString(), "w"+uuid.NewString()[:12]
	exec("INSERT INTO branches (id, name) VALUES (?, ?)", branch, "test-"+branch)
	exec("INSERT INTO cycles (id, branch_id, name, status, application_type) VALUES (?, ?, 'Test', 'open', 'member')", cycle, branch)
	exec("INSERT INTO roles (id, cycle_id, name) VALUES (?, ?, 'Engineer')", role, cycle)
	exec("INSERT INTO questions (id, cycle_id, role_id, question_text, question_type, max_words) VALUES (?, ?, ?, 'Why Generate', 'long_answer', 5), (?, ?, ?, 'Anything else', 'long_answer', NULL)",
		limited, cycle, role, open, cycle, role)
	exec("INSERT INTO users (nuid, email, full_name) VALUES (?, ?, 'Applicant')", nuid, nuid+"@test.example")
	exec("INSERT INTO applications (id, cycle_id, user_nuid, role_id, stage) VALUES (?, ?, ?, ?, 'draft')", app, cycle, nuid, role)
	exec("INSERT INTO written_answers (application_id, question_id, answer_text) VALUES (?, ?, ?), (?, ?, ?)",
		app, limited, "one two three four five six", app, open, strings.Repeat("word ", 400))

	s := &applicationService{answers: answer.NewAnswerDB(db), challengeDB: challenge.NewChallengeDB(db),
		codeSubmissionDB: codesubmission.NewCodeSubmissionDB(db), questionDB: question.NewQuestionDB(db)}
	a := models.Application{ID: app, CycleID: cycle, RoleID: role}

	err := s.requireComplete(context.Background(), a)
	testutil.WantStatus(t, err, http.StatusUnprocessableEntity)
	if !strings.Contains(err.Error(), "6 words; keep it to 5") {
		t.Fatalf("the error names the count and the limit: %v", err)
	}

	exec("UPDATE written_answers SET answer_text = '  one two\nthree   four five ' WHERE question_id = ?", limited)
	if err := s.requireComplete(context.Background(), a); err != nil {
		t.Fatalf("exactly at the limit, whitespace aside, submits; a question with no limit takes any length: %v", err)
	}
}

func TestOnlyTextQuestionsTakeWordLimits(t *testing.T) {
	for qt, want := range map[models.QuestionType]bool{
		models.QuestionShortAnswer: true, models.QuestionLongAnswer: true,
		models.QuestionCheckbox: false, models.QuestionDropdown: false, models.QuestionURL: false, models.QuestionMultipleChoice: false,
	} {
		if got := (models.Question{QuestionType: qt}).TakesWordLimit(); got != want {
			t.Errorf("%s takes a word limit = %v, want %v", qt, got, want)
		}
	}
}
