package application

import (
	"context"
	"net/http"
	"slices"
	"testing"

	"github.com/google/uuid"

	"github.com/GenerateNU/apportal/backend/internal/testutil"
)

func TestParseScoreFilters(t *testing.T) {
	got, err := parseScoreFilters(`[{"section_ids":["` + tagA + `"],"min":8},{"max":4.5,"average":true}]`)
	if err != nil || len(got) != 2 || !slices.Equal(got[0].SectionIDs, []string{tagA}) || *got[0].Min != 8 || got[0].Average || *got[1].Max != 4.5 || !got[1].Average {
		t.Fatalf("got %+v, %v", got, err)
	}
	if got, err := parseScoreFilters(" "); err != nil || got != nil {
		t.Fatalf("empty: got %v, %v", got, err)
	}
}

func TestParseScoreFiltersRejectsMalformed(t *testing.T) {
	for name, raw := range map[string]string{
		"not json":       `{min:3}`,
		"no bounds":      `[{"section_ids":["` + tagA + `"]}]`,
		"min above max":  `[{"min":9,"max":3}]`,
		"bad section id": `[{"section_ids":["nope"],"min":1}]`,
	} {
		t.Run(name, func(t *testing.T) {
			_, err := parseScoreFilters(raw)
			testutil.WantStatus(t, err, http.StatusUnprocessableEntity)
		})
	}
}

func TestScoreFilterInSharedWhere(t *testing.T) {
	min := 3.0
	f := ApplicationFilter{CycleID: tagB, ScoreFilters: []ScoreFilter{{SectionIDs: []string{tagA}, QuestionIDs: []string{tagA}, Min: &min}}}
	for _, sql := range []func(*testing.T, ApplicationFilter) (string, []any){listSQL, countSQL, stageCountsSQL} {
		query, _ := sql(t, f)
		assertContains(t, query, "SELECT SUM(ans.score) FROM interviews i")
		assertContains(t, query, "i.application_id = a.id")
	}
}

func TestScoreFilterMatchesSectionTotals(t *testing.T) {
	db := testutil.TestDB(t)
	exec := func(sql string, args ...any) {
		t.Helper()
		if err := db.Exec(sql, args...).Error; err != nil {
			t.Fatal(err)
		}
	}
	branch, cycle, role := uuid.NewString(), uuid.NewString(), uuid.NewString()
	tech, behav := uuid.NewString(), uuid.NewString()
	q1, q2, q3, uncounted := uuid.NewString(), uuid.NewString(), uuid.NewString(), uuid.NewString()
	exec("INSERT INTO branches (id, name) VALUES (?, ?)", branch, "test-"+branch)
	exec("INSERT INTO cycles (id, branch_id, name, status, application_type) VALUES (?, ?, 'Test', 'draft', 'member')", cycle, branch)
	exec("INSERT INTO roles (id, cycle_id, name) VALUES (?, ?, 'Engineer')", role, cycle)
	exec("INSERT INTO interview_sections (id, cycle_id, role_id, name) VALUES (?, ?, ?, 'Technical'), (?, ?, ?, 'Behavioral')",
		tech, cycle, role, behav, cycle, role)
	exec(`INSERT INTO interview_questions (id, cycle_id, role_id, section_id, question_text, question_type, score_min, score_max, ranked) VALUES
		(?, ?, ?, ?, 'T1', 'score', 1, 5, true), (?, ?, ?, ?, 'T2', 'score', 1, 5, true),
		(?, ?, ?, ?, 'B1', 'score', 1, 5, true), (?, ?, ?, ?, 'T3', 'score', 1, 5, false)`,
		q1, cycle, role, tech, q2, cycle, role, tech, q3, cycle, role, behav, uncounted, cycle, role, tech)

	scores := map[string][4]int{"strong": {5, 4, 1, 5}, "weak": {2, 1, 5, 5}, "none": {}}
	apps := map[string]string{}
	for name, s := range scores {
		nuid, app, interview := name+"-"+cycle[:8], uuid.NewString(), uuid.NewString()
		apps[app] = name
		exec("INSERT INTO users (nuid, email, full_name) VALUES (?, ?, ?)", nuid, nuid+"@test.example", name)
		exec("INSERT INTO applications (id, cycle_id, user_nuid, role_id, stage, submitted_at) VALUES (?, ?, ?, ?, 'selection', now())", app, cycle, nuid, role)
		exec("INSERT INTO interviews (id, application_id) VALUES (?, ?)", interview, app)
		if s == [4]int{} {
			continue
		}
		for i, q := range []string{q1, q2, q3, uncounted} {
			exec("INSERT INTO interview_answers (interview_id, question_id, score, answered_by) VALUES (?, ?, ?, ?)", interview, q, s[i], nuid)
		}
	}

	list := func(filters ...ScoreFilter) []string {
		t.Helper()
		if err := NewApplicationDB(db).ResolveScoreFilters(context.Background(), cycle, filters); err != nil {
			t.Fatal(err)
		}
		page, err := NewApplicationDB(db).ListApplicationsPage(context.Background(), ApplicationFilter{CycleID: cycle, ScoreFilters: filters}, false)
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
	n := func(v float64) *float64 { return &v }
	testutil.WantStatus(t, NewApplicationDB(db).ResolveScoreFilters(context.Background(), "", []ScoreFilter{{Min: n(1)}}), http.StatusUnprocessableEntity)

	if got := list(ScoreFilter{SectionIDs: []string{tech}, Min: n(8)}); !slices.Equal(got, []string{"strong"}) {
		t.Errorf("technical >= 8: got %v, want [strong] (the uncounted question must not add)", got)
	}
	if got := list(ScoreFilter{SectionIDs: []string{behav}, Min: n(4)}); !slices.Equal(got, []string{"weak"}) {
		t.Errorf("behavioral >= 4: got %v, want [weak]", got)
	}
	if got := list(ScoreFilter{Min: n(8)}); !slices.Equal(got, []string{"strong", "weak"}) {
		t.Errorf("total >= 8: got %v, want [strong weak]", got)
	}
	if got := list(ScoreFilter{Max: n(50)}); slices.Contains(got, "none") {
		t.Errorf("an unscored candidate matched a score filter: %v", got)
	}
	if got := list(ScoreFilter{SectionIDs: []string{tech}, Min: n(8)}, ScoreFilter{SectionIDs: []string{behav}, Min: n(4)}); len(got) != 0 {
		t.Errorf("two filters must both hold: got %v", got)
	}
	if got := list(ScoreFilter{SectionIDs: []string{tech}, Min: n(4.5), Average: true}); !slices.Equal(got, []string{"strong"}) {
		t.Errorf("technical average >= 4.5: got %v, want [strong] (5 and 4, not the uncounted 5)", got)
	}
	if got := list(ScoreFilter{SectionIDs: []string{behav}, Min: n(4), Average: true}, ScoreFilter{SectionIDs: []string{tech}, Max: n(2), Average: true}); !slices.Equal(got, []string{"weak"}) {
		t.Errorf("behavioral avg >= 4 and technical avg <= 2: got %v, want [weak]", got)
	}
	if got := list(ScoreFilter{Min: n(2.5), Max: n(3.5), Average: true}); !slices.Equal(got, []string{"strong", "weak"}) {
		t.Errorf("whole-form average 2.5..3.5: got %v, want [strong weak]", got)
	}
}
