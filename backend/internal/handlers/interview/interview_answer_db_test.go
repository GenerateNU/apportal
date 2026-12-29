package interview

import (
	"context"
	"net/http"
	"testing"

	"github.com/google/uuid"
	"gorm.io/gorm"

	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/testutil"
)

type answerFixture struct {
	store                  *InterviewDB
	app                    string
	first, second          string
	score, notes, optional string
}

func newAnswerFixture(t *testing.T) answerFixture {
	t.Helper()
	db := testutil.TestDB(t)
	exec := func(sql string, args ...any) {
		t.Helper()
		if err := db.Exec(sql, args...).Error; err != nil {
			t.Fatal(err)
		}
	}
	branch, cycle, role, app := uuid.NewString(), uuid.NewString(), uuid.NewString(), uuid.NewString()
	f := answerFixture{store: NewInterviewDB(db), app: app, first: "iv1-" + app[:8], second: "iv2-" + app[:8],
		score: uuid.NewString(), notes: uuid.NewString(), optional: uuid.NewString()}
	applicant := "ap-" + app[:8]
	exec("INSERT INTO branches (id, name) VALUES (?, ?)", branch, "test-"+branch)
	exec("INSERT INTO cycles (id, branch_id, name, status, application_type) VALUES (?, ?, 'Test', 'draft', 'member')", cycle, branch)
	exec("INSERT INTO roles (id, cycle_id, name) VALUES (?, ?, 'Engineer')", role, cycle)
	for _, nuid := range []string{applicant, f.first, f.second} {
		exec("INSERT INTO users (nuid, email, full_name) VALUES (?, ?, ?)", nuid, nuid+"@test.example", nuid)
	}
	exec("INSERT INTO applications (id, cycle_id, user_nuid, role_id, stage, submitted_at) VALUES (?, ?, ?, ?, 'interview', now())", app, cycle, applicant, role)
	exec(`INSERT INTO interview_questions (id, cycle_id, role_id, question_text, question_type, is_required, score_min, score_max) VALUES
		(?, ?, ?, 'Problem solving', 'score', true, 1, 5),
		(?, ?, ?, 'Notes', 'long_answer', true, NULL, NULL),
		(?, ?, ?, 'Anything else', 'long_answer', false, NULL, NULL)`,
		f.score, cycle, role, f.notes, cycle, role, f.optional, cycle, role)
	return f
}

func (f answerFixture) save(t *testing.T, by string, submit bool, answers ...InterviewAnswerSubmission) error {
	t.Helper()
	_, err := f.store.SaveInterview(context.Background(), InterviewUpsert{
		ApplicationID: f.app, InterviewerNUID: by, Submit: submit, Answers: answers,
	}, func(*gorm.DB, *models.Interview) error { return nil }, func(*gorm.DB) error { return nil })
	return err
}

func (f answerFixture) answers(t *testing.T) map[string]models.InterviewAnswer {
	t.Helper()
	list, err := f.store.ListInterviewDetails(context.Background(), []string{f.app})
	if err != nil {
		t.Fatal(err)
	}
	out := map[string]models.InterviewAnswer{}
	for _, iv := range list {
		for _, a := range iv.Answers {
			out[a.QuestionID] = a
		}
	}
	return out
}

func ptr[T any](v T) *T { return &v }

func TestSaveAnswersSharedAcrossInterviewers(t *testing.T) {
	f := newAnswerFixture(t)
	if err := f.save(t, f.first, false,
		InterviewAnswerSubmission{QuestionID: f.score, Score: ptr(3)},
		InterviewAnswerSubmission{QuestionID: f.notes, AnswerText: ptr("Solid")}); err != nil {
		t.Fatal(err)
	}
	if err := f.save(t, f.second, false, InterviewAnswerSubmission{QuestionID: f.score, Score: ptr(4)}); err != nil {
		t.Fatal(err)
	}

	got := f.answers(t)
	if len(got) != 2 {
		t.Fatalf("got %d answers, want one shared set of 2", len(got))
	}
	if s := got[f.score]; *s.Score != 4 || s.AnsweredBy != f.second {
		t.Fatalf("score answer = %+v, want 4 by the second interviewer", s)
	}
	if n := got[f.notes]; *n.AnswerText != "Solid" || n.AnsweredBy != f.first {
		t.Fatalf("notes answer = %+v, want the first interviewer's", n)
	}
}

func TestSaveAnswersRejectsBadInput(t *testing.T) {
	f := newAnswerFixture(t)
	cases := map[string]InterviewAnswerSubmission{
		"out of range":     {QuestionID: f.score, Score: ptr(6)},
		"score on text":    {QuestionID: f.notes, Score: ptr(3)},
		"unknown question": {QuestionID: uuid.NewString(), AnswerText: ptr("x")},
	}
	for name, a := range cases {
		t.Run(name, func(t *testing.T) {
			testutil.WantStatus(t, f.save(t, f.first, false, a), http.StatusUnprocessableEntity)
		})
	}
}

func TestEmptyAnswerClearsIt(t *testing.T) {
	f := newAnswerFixture(t)
	if err := f.save(t, f.first, false, InterviewAnswerSubmission{QuestionID: f.notes, AnswerText: ptr("Solid")}); err != nil {
		t.Fatal(err)
	}
	if err := f.save(t, f.first, false, InterviewAnswerSubmission{QuestionID: f.notes, AnswerText: ptr("  ")}); err != nil {
		t.Fatal(err)
	}
	if got := f.answers(t); len(got) != 0 {
		t.Fatalf("got %+v, want the cleared answer gone", got)
	}
}

func TestSubmitRequiresRequiredAnswers(t *testing.T) {
	f := newAnswerFixture(t)
	err := f.save(t, f.first, true, InterviewAnswerSubmission{QuestionID: f.score, Score: ptr(5)})
	testutil.WantStatus(t, err, http.StatusUnprocessableEntity)
	if got := f.answers(t); len(got) != 0 {
		t.Fatalf("a refused submit saved %+v", got)
	}

	if err := f.save(t, f.first, true,
		InterviewAnswerSubmission{QuestionID: f.score, Score: ptr(5)},
		InterviewAnswerSubmission{QuestionID: f.notes, AnswerText: ptr("Great")}); err != nil {
		t.Fatal(err)
	}
}

func TestSubmitWithAnswersFromEarlierSaves(t *testing.T) {
	f := newAnswerFixture(t)
	if err := f.save(t, f.first, false,
		InterviewAnswerSubmission{QuestionID: f.score, Score: ptr(2)},
		InterviewAnswerSubmission{QuestionID: f.notes, AnswerText: ptr("Ok")}); err != nil {
		t.Fatal(err)
	}
	if err := f.save(t, f.second, true); err != nil {
		t.Fatal(err)
	}
}
