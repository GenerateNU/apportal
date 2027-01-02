package candidateview

import (
	"context"
	"encoding/json"
	"net/http"
	"testing"

	"github.com/google/uuid"
	"gorm.io/gorm"

	"github.com/GenerateNU/apportal/backend/internal/handlers/application"
	"github.com/GenerateNU/apportal/backend/internal/middleware"
	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/testutil"
	"github.com/GenerateNU/apportal/backend/internal/utils"
	"github.com/GenerateNU/apportal/backend/internal/workflow"
)

func TestCheckShape(t *testing.T) {
	ok := []Config{
		{Layout: LayoutTable},
		{Layout: LayoutTable, Columns: []string{"rating"}},
		{Layout: LayoutKanban, Columns: []string{"rating"}, GroupBy: "rating"},
	}
	for _, c := range ok {
		if err := c.checkShape(); err != nil {
			t.Fatalf("%+v: %v", c, err)
		}
	}
	bad := []Config{
		{},
		{Layout: "grid"},
		{Layout: LayoutTable, GroupBy: "rating", Columns: []string{"rating"}},
		{Layout: LayoutKanban},
		{Layout: LayoutKanban, GroupBy: "rating"},
		{Layout: LayoutTable, Columns: []string{"rating,teams_count"}},
	}
	for _, c := range bad {
		testutil.WantStatus(t, c.checkShape(), http.StatusUnprocessableEntity)
	}
}

func TestListQuery(t *testing.T) {
	yes, minScore := true, 8.0
	c := Config{
		Layout:        LayoutTable,
		Columns:       []string{"rating", "score_avg:total"},
		Sort:          "score_avg:total:desc",
		ScoreFilters:  []application.ScoreFilterInput{{Min: &minScore, Average: true}},
		RatingFilters: []string{"great", "must_hire"},
		Returner:      &yes,
	}
	q, err := c.listQuery()
	if err != nil {
		t.Fatal(err)
	}
	if q.Columns != "rating,score_avg:total" || q.Sort != "score_avg:total:desc" || q.RatingFilters != "great,must_hire" || q.Returner != "true" {
		t.Fatalf("got %+v", q)
	}
	if q.ScoreFilters != `[{"min":8,"average":true}]` || q.InterviewAnswerFilters != "" || q.AnswerFilters != "" {
		t.Fatalf("got %+v", q)
	}
}

type fixture struct {
	db                    *gorm.DB
	s                     *service
	cycle, role           string
	chief, lead           string
	section, otherSection string
	siblingSection        string
	track, shared, team   string
}

func setup(t *testing.T) fixture {
	db := testutil.TestDB(t)
	exec := func(sql string, args ...any) {
		t.Helper()
		if err := db.Exec(sql, args...).Error; err != nil {
			t.Fatal(err)
		}
	}
	f := fixture{db: db, s: newService(db), chief: "c" + uuid.NewString()[:12], lead: "l" + uuid.NewString()[:12]}
	for _, nuid := range []string{f.chief, f.lead} {
		exec("INSERT INTO users (nuid, email, full_name, roles) VALUES (?, ?, ?, '{applicant}'::user_role[])", nuid, nuid+"@test.example", nuid)
	}
	branch, otherCycle, otherRole := uuid.NewString(), uuid.NewString(), uuid.NewString()
	f.cycle, f.role, f.section, f.otherSection = uuid.NewString(), uuid.NewString(), uuid.NewString(), uuid.NewString()
	exec("INSERT INTO branches (id, name) VALUES (?, ?)", branch, "test-"+branch)
	exec("INSERT INTO cycles (id, branch_id, name, status, application_type) VALUES (?, ?, 'Test', 'open', 'member'), (?, ?, 'Other', 'open', 'member')", f.cycle, branch, otherCycle, branch)
	for _, c := range []string{f.cycle, otherCycle} {
		if err := workflow.EnsureSteps(db, c); err != nil {
			t.Fatal(err)
		}
	}
	exec("INSERT INTO roles (id, cycle_id, name) VALUES (?, ?, 'Engineer'), (?, ?, 'Engineer')", f.role, f.cycle, otherRole, otherCycle)
	exec("INSERT INTO interview_sections (id, cycle_id, role_id, name) VALUES (?, ?, ?, 'Technical'), (?, ?, ?, 'Elsewhere')", f.section, f.cycle, f.role, f.otherSection, otherCycle, otherRole)
	exec("INSERT INTO cycle_staff (cycle_id, user_nuid, role) VALUES (?, ?, 'chief'), (?, ?, 'lead')", f.cycle, f.chief, f.cycle, f.lead)

	designer := uuid.NewString()
	f.siblingSection, f.track, f.shared, f.team = uuid.NewString(), uuid.NewString(), uuid.NewString(), uuid.NewString()
	exec("INSERT INTO roles (id, cycle_id, name) VALUES (?, ?, 'Designer')", designer, f.cycle)
	exec("INSERT INTO interview_sections (id, cycle_id, role_id, name) VALUES (?, ?, ?, 'Portfolio')", f.siblingSection, f.cycle, designer)
	exec("INSERT INTO interview_questions (id, cycle_id, role_id, section_id, question_text, question_type) VALUES (?, ?, ?, ?, 'Track', 'multiple_choice'), (?, ?, ?, NULL, 'Notes', 'long_answer')",
		f.track, f.cycle, f.role, f.section, uuid.NewString(), f.cycle, f.role)
	exec("INSERT INTO questions (id, cycle_id, question_text, question_type) VALUES (?, ?, 'Year', 'dropdown')", f.shared, f.cycle)
	exec("INSERT INTO preference_lists (id, cycle_id, name, created_by) VALUES (?, ?, 'Team A', ?)", f.team, f.cycle, f.chief)
	return f
}

func as(nuid string) context.Context {
	return testutil.WithActor(middleware.Actor{NUID: nuid, Roles: []models.UserRole{models.UserRoleApplicant}})
}

func (f fixture) create(ctx context.Context, name string, c Config) (*ViewOutput, error) {
	in := &CreateInput{ID: f.cycle}
	in.Body.RoleID, in.Body.Name, in.Body.Config = f.role, name, c
	return f.s.create(ctx, in)
}

func TestEveryoneSeesViewsOnlyChiefsManage(t *testing.T) {
	f := setup(t)
	table := Config{Layout: LayoutTable}
	names := func(ctx context.Context) []string {
		t.Helper()
		out, err := f.s.list(ctx, &ListInput{ID: f.cycle, RoleID: f.role})
		if err != nil {
			t.Fatal(err)
		}
		var got []string
		for _, v := range out.Body {
			got = append(got, v.Name)
		}
		return got
	}

	shared, err := f.create(as(f.chief), "Strong technical", table)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := f.create(as(f.chief), "By tag", table); err != nil {
		t.Fatal(err)
	}
	_, err = f.create(as(f.lead), "Lead's view", table)
	testutil.WantStatus(t, err, http.StatusForbidden)

	for who, nuid := range map[string]string{"chief": f.chief, "lead": f.lead} {
		if got := names(as(nuid)); len(got) != 2 {
			t.Fatalf("%s sees %v, want both views", who, got)
		}
	}

	_, err = f.s.delete(as(f.lead), &utils.IDInput{ID: shared.Body.ID})
	testutil.WantStatus(t, err, http.StatusForbidden)
	if _, err := f.s.delete(as(f.chief), &utils.IDInput{ID: shared.Body.ID}); err != nil {
		t.Fatal(err)
	}
	if got := names(as(f.lead)); len(got) != 1 {
		t.Fatalf("lead still sees %v after the delete", got)
	}
}

func TestConfigIsCheckedAgainstTheCycle(t *testing.T) {
	f := setup(t)
	ctx := as(f.chief)
	minScore := 7.0
	good := Config{
		Layout:       LayoutKanban,
		Columns:      []string{"score_avg:" + f.section, "rating"},
		GroupBy:      "rating",
		Sort:         "score_avg:" + f.section + ":desc",
		ScoreFilters: []application.ScoreFilterInput{{SectionIDs: []string{f.section}, Min: &minScore}},
	}
	out, err := f.create(ctx, "Technical board", good)
	if err != nil {
		t.Fatal(err)
	}
	if out.Body.Config.GroupBy != "rating" || len(out.Body.Config.Columns) != 2 {
		t.Fatalf("config didn't round-trip: %+v", out.Body.Config)
	}

	bad := map[string]Config{
		"section on another cycle": {Layout: LayoutTable, Columns: []string{"score_avg:" + f.otherSection}},
		"another role's section":   {Layout: LayoutTable, Columns: []string{"score_avg:" + f.siblingSection}},
		"another role's sort":      {Layout: LayoutTable, Sort: "score_total:" + f.siblingSection + ":asc"},
		"ungroupable group_by":     {Layout: LayoutKanban, Columns: []string{"score_avg:total"}, GroupBy: "score_avg:total"},
		"unknown column":           {Layout: LayoutTable, Columns: []string{"vibes"}},
		"bad sort":                 {Layout: LayoutTable, Sort: "answer:not-a-uuid"},
		"bad rating":               {Layout: LayoutTable, RatingFilters: []string{"amazing"}},
		"score filter no bound":    {Layout: LayoutTable, ScoreFilters: []application.ScoreFilterInput{{SectionIDs: []string{f.section}}}},
		"interview q not on cycle": {Layout: LayoutTable, InterviewAnswerFilters: []application.InterviewAnswerFilterInput{{QuestionID: uuid.NewString(), Values: json.RawMessage(`"x"`)}}},
	}
	for name, c := range bad {
		_, err := f.create(ctx, name, c)
		if err == nil {
			t.Fatalf("%s: saved", name)
		}
		testutil.WantStatus(t, err, http.StatusUnprocessableEntity)
	}

	up := &UpdateInput{ID: out.Body.ID}
	up.Body.Config = &Config{Layout: LayoutTable, Columns: []string{"interview_answer:" + uuid.NewString()}}
	_, err = f.s.update(ctx, up)
	testutil.WantStatus(t, err, http.StatusUnprocessableEntity)

	up.Body.Config = &Config{Layout: LayoutTable, Columns: []string{"teams_count"}}
	updated, err := f.s.update(ctx, up)
	if err != nil {
		t.Fatal(err)
	}
	if updated.Body.Config.Layout != LayoutTable || updated.Body.Config.Columns[0] != "teams_count" {
		t.Fatalf("update didn't replace the config: %+v", updated.Body.Config)
	}
}

func TestColumnOptions(t *testing.T) {
	f := setup(t)
	out, err := f.s.columns(as(f.chief), &ListInput{ID: f.cycle, RoleID: f.role})
	if err != nil {
		t.Fatal(err)
	}
	got := map[string]application.ColumnOption{}
	for _, o := range out.Body {
		got[o.Key] = o
	}
	want := map[string]bool{
		"rating": true, "teams_count": true, "score_avg:total": false, "score_total:total": false,
		"score_avg:" + f.section: false, "score_total:" + f.section: false,
		"interview_answer:" + f.track: true, "answer:" + f.shared: true, "team_rank:" + f.team: false,
	}
	for key, groupable := range want {
		o, ok := got[key]
		if !ok {
			t.Fatalf("missing %s in %v", key, out.Body)
		}
		if o.Groupable != groupable {
			t.Fatalf("%s groupable = %v, want %v", key, o.Groupable, groupable)
		}
	}
	if got["interview_answer:"+f.track].Section != "Technical" || got["score_avg:"+f.section].Label != "Technical" {
		t.Fatalf("labels: %+v", out.Body)
	}
	if _, ok := got["score_avg:"+f.siblingSection]; ok {
		t.Fatal("lists another role's section")
	}
	if len(out.Body) != len(want)+1 {
		t.Fatalf("got %d options, want %d: %+v", len(out.Body), len(want)+1, out.Body)
	}

	_, err = f.s.columns(as(f.lead), &ListInput{ID: f.cycle, RoleID: uuid.NewString()})
	if err == nil {
		t.Fatal("listed columns for a role outside the cycle")
	}
}

func TestLeadsOnlyGetTheirOwnTeamColumns(t *testing.T) {
	f := setup(t)
	keys := func() map[string]bool {
		t.Helper()
		out, err := f.s.columns(as(f.lead), &ListInput{ID: f.cycle, RoleID: f.role})
		if err != nil {
			t.Fatal(err)
		}
		got := map[string]bool{}
		for _, o := range out.Body {
			got[o.Key] = true
		}
		return got
	}
	got := keys()
	if got["team_rank:"+f.team] || got["teams_count"] || !got["rating"] {
		t.Fatalf("lead on no team: %v", got)
	}
	if err := f.db.Exec("INSERT INTO preference_list_members (preference_list_id, lead_nuid, added_by) VALUES (?, ?, ?)", f.team, f.lead, f.chief).Error; err != nil {
		t.Fatal(err)
	}
	if got := keys(); !got["team_rank:"+f.team] || got["teams_count"] {
		t.Fatalf("lead on the team: %v", got)
	}
}

func TestCheckColumns(t *testing.T) {
	options := []application.ColumnOption{{Key: "rating", Groupable: true}, {Key: "score_avg:total"}}
	ok := []Config{
		{Layout: LayoutTable, Columns: []string{"rating"}, Sort: "name:asc"},
		{Layout: LayoutTable, Sort: "score_avg:total:desc"},
		{Layout: LayoutKanban, Columns: []string{"rating"}, GroupBy: "rating"},
	}
	for _, c := range ok {
		if err := c.checkColumns(options); err != nil {
			t.Fatalf("%+v: %v", c, err)
		}
	}
	bad := []Config{
		{Layout: LayoutTable, Columns: []string{"teams_count"}},
		{Layout: LayoutTable, Sort: "teams_count"},
		{Layout: LayoutKanban, Columns: []string{"score_avg:total"}, GroupBy: "score_avg:total"},
	}
	for _, c := range bad {
		testutil.WantStatus(t, c.checkColumns(options), http.StatusUnprocessableEntity)
	}
}
