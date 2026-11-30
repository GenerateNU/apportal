package application

import (
	"context"
	"net/http"
	"slices"
	"testing"

	"github.com/google/uuid"

	"github.com/GenerateNU/apportal/backend/internal/testutil"
)

func TestParseInterviewAnswerFilters(t *testing.T) {
	got, err := parseInterviewAnswerFilters(`[{"question_id":"` + tagA + `","values":["Backend","Full stack"]},{"question_id":"` + tagB + `","min":4},{"question_id":"` + tagA + `","values":""}]`)
	if err != nil || len(got) != 2 || !slices.Equal(got[0].Values, []string{"Backend", "Full stack"}) || *got[1].Min != 4 {
		t.Fatalf("got %+v, %v", got, err)
	}
	if got, err := parseInterviewAnswerFilters(" "); err != nil || got != nil {
		t.Fatalf("empty: got %v, %v", got, err)
	}
}

func TestParseInterviewAnswerFiltersRejectsMalformed(t *testing.T) {
	for name, raw := range map[string]string{
		"not json":       `{question_id:1}`,
		"bad id":         `[{"question_id":"nope","values":["a"]}]`,
		"min above max":  `[{"question_id":"` + tagA + `","min":5,"max":2}]`,
		"values not str": `[{"question_id":"` + tagA + `","values":[1,2]}]`,
	} {
		t.Run(name, func(t *testing.T) {
			_, err := parseInterviewAnswerFilters(raw)
			testutil.WantStatus(t, err, http.StatusUnprocessableEntity)
		})
	}
}

func TestInterviewAnswerFilterMatchesByQuestionType(t *testing.T) {
	db := testutil.TestDB(t)
	exec := func(sql string, args ...any) {
		t.Helper()
		if err := db.Exec(sql, args...).Error; err != nil {
			t.Fatal(err)
		}
	}
	branch, cycle, role := uuid.NewString(), uuid.NewString(), uuid.NewString()
	track, langs, notes, score := uuid.NewString(), uuid.NewString(), uuid.NewString(), uuid.NewString()
	exec("INSERT INTO branches (id, name) VALUES (?, ?)", branch, "test-"+branch)
	exec("INSERT INTO cycles (id, branch_id, name, status, application_type) VALUES (?, ?, 'Test', 'draft', 'member')", cycle, branch)
	exec("INSERT INTO roles (id, cycle_id, name) VALUES (?, ?, 'Engineer')", role, cycle)
	exec(`INSERT INTO interview_questions (id, cycle_id, role_id, question_text, question_type, options, score_min, score_max) VALUES
		(?, ?, ?, 'Track', 'multiple_choice', '["Frontend","Backend","Other"]', NULL, NULL),
		(?, ?, ?, 'Languages', 'checkbox', '["Go","Rust","TypeScript"]', NULL, NULL),
		(?, ?, ?, 'Notes', 'long_answer', NULL, NULL, NULL),
		(?, ?, ?, 'Problem solving', 'score', NULL, 1, 5)`,
		track, cycle, role, langs, cycle, role, notes, cycle, role, score, cycle, role)

	type answers struct {
		track, notes string
		langs        string
		score        int
	}
	people := map[string]answers{
		"ana":  {"Backend", "Great at systems design", `["Go","Rust"]`, 5},
		"ben":  {"Frontend", "Strong React work", `["TypeScript"]`, 3},
		"cleo": {"Other: Data", "Needs more practice", `["Rust"]`, 2},
	}
	apps := map[string]string{}
	for name, a := range people {
		nuid, app, interview := name+"-"+cycle[:8], uuid.NewString(), uuid.NewString()
		apps[app] = name
		exec("INSERT INTO users (nuid, email, full_name) VALUES (?, ?, ?)", nuid, nuid+"@test.example", name)
		exec("INSERT INTO applications (id, cycle_id, user_nuid, role_id, stage, submitted_at) VALUES (?, ?, ?, ?, 'selection', now())", app, cycle, nuid, role)
		exec("INSERT INTO interviews (id, application_id) VALUES (?, ?)", interview, app)
		exec(`INSERT INTO interview_answers (interview_id, question_id, answer_text, answer_options, score, answered_by) VALUES
			(?, ?, ?, NULL, NULL, ?), (?, ?, NULL, ?::jsonb, NULL, ?), (?, ?, ?, NULL, NULL, ?), (?, ?, NULL, NULL, ?, ?)`,
			interview, track, a.track, nuid, interview, langs, a.langs, nuid, interview, notes, a.notes, nuid, interview, score, a.score, nuid)
	}

	list := func(filters ...InterviewAnswerFilter) []string {
		t.Helper()
		if err := NewApplicationDB(db).ResolveInterviewAnswerFilters(context.Background(), cycle, filters); err != nil {
			t.Fatal(err)
		}
		page, err := NewApplicationDB(db).ListApplicationsPage(context.Background(), ApplicationFilter{CycleID: cycle, InterviewAnswers: filters}, false)
		if err != nil {
			t.Fatal(err)
		}
		var names []string
		for _, a := range page.Items {
			names = append(names, apps[a.ID])
		}
		slices.Sort(names)
		return names
	}
	n := func(v int) *int { return &v }
	want := func(label string, got, want []string) {
		t.Helper()
		if !slices.Equal(got, want) {
			t.Errorf("%s: got %v, want %v", label, got, want)
		}
	}

	want("choice any of", list(InterviewAnswerFilter{QuestionID: track, Values: []string{"Backend", "Frontend"}}), []string{"ana", "ben"})
	want("choice Other with detail", list(InterviewAnswerFilter{QuestionID: track, Values: []string{"Other"}}), []string{"cleo"})
	want("checkbox any option", list(InterviewAnswerFilter{QuestionID: langs, Values: []string{"Rust"}}), []string{"ana", "cleo"})
	want("text contains, any case", list(InterviewAnswerFilter{QuestionID: notes, Values: []string{"react"}}), []string{"ben"})
	want("text treats % literally", list(InterviewAnswerFilter{QuestionID: notes, Values: []string{"%"}}), nil)
	want("score min", list(InterviewAnswerFilter{QuestionID: score, Min: n(3)}), []string{"ana", "ben"})
	want("score range", list(InterviewAnswerFilter{QuestionID: score, Min: n(2), Max: n(3)}), []string{"ben", "cleo"})
	want("score exact value", list(InterviewAnswerFilter{QuestionID: score, Values: []string{"5"}}), []string{"ana"})
	store := NewApplicationDB(db)
	err := store.ResolveInterviewAnswerFilters(context.Background(), cycle, []InterviewAnswerFilter{{QuestionID: uuid.NewString()}})
	testutil.WantStatus(t, err, http.StatusUnprocessableEntity)
	err = store.ResolveInterviewAnswerFilters(context.Background(), "", []InterviewAnswerFilter{{QuestionID: track}})
	testutil.WantStatus(t, err, http.StatusUnprocessableEntity)
	err = store.ResolveInterviewAnswerFilters(context.Background(), uuid.NewString(), []InterviewAnswerFilter{{QuestionID: track}})
	testutil.WantStatus(t, err, http.StatusUnprocessableEntity)
	want("filters AND together", list(
		InterviewAnswerFilter{QuestionID: langs, Values: []string{"Rust"}},
		InterviewAnswerFilter{QuestionID: score, Min: n(4)},
	), []string{"ana"})
}
