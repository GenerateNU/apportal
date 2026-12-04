package application

import (
	"net/http"
	"slices"
	"testing"

	"github.com/google/uuid"

	"github.com/GenerateNU/apportal/backend/internal/access"
	"github.com/GenerateNU/apportal/backend/internal/middleware"
	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/testutil"
)

func TestParseColumnsAndSort(t *testing.T) {
	cols, err := parseColumns("rating, score_avg:total,score_avg:" + tagA + ",team_rank:" + tagB + ",rating")
	if err != nil || len(cols) != 4 || cols[1].Kind != ColumnScoreAvg || cols[1].Ref != "total" || cols[3].Ref != tagB {
		t.Fatalf("got %+v, %v", cols, err)
	}
	s, err := parseSort("score_avg:" + tagA + ":asc")
	if err != nil || s.Desc || s.Column.Kind != ColumnScoreAvg || s.Column.Ref != tagA {
		t.Fatalf("sort: %+v, %v", s, err)
	}
	if s, err := parseSort("name"); err != nil || !s.Desc || s.Column.Kind != ColumnName {
		t.Fatalf("default desc: %+v, %v", s, err)
	}
	for _, raw := range []string{"nope", "score_avg:bad", "answer", "rating:" + tagA, "name"} {
		if _, err := parseColumns(raw); err == nil {
			t.Errorf("columns=%q should be rejected", raw)
		}
	}
	if _, err := parseSort("answer:x:desc"); err == nil {
		t.Error("a bad sort id should be rejected")
	}
}

func TestCycleListColumnsAndSort(t *testing.T) {
	db := testutil.TestDB(t)
	exec := func(sql string, args ...any) {
		t.Helper()
		if err := db.Exec(sql, args...).Error; err != nil {
			t.Fatal(err)
		}
	}
	id := uuid.NewString
	branch, cycle, other, role := id(), id(), id(), id()
	tech, behav, t1, t2, b1, track, year, list, otherList, chief := id(), id(), id(), id(), id(), id(), id(), id(), id(), "c"+id()[:12]
	exec("INSERT INTO branches (id, name) VALUES (?, ?)", branch, "test-"+branch)
	exec("INSERT INTO cycles (id, branch_id, name, status, application_type) VALUES (?, ?, 'A', 'open', 'member'), (?, ?, 'B', 'open', 'member')", cycle, branch, other, branch)
	exec("INSERT INTO roles (id, cycle_id, name) VALUES (?, ?, 'Engineer')", role, cycle)
	exec("INSERT INTO users (nuid, email, full_name) VALUES (?, ?, 'Chief')", chief, chief+"@test.example")
	exec("INSERT INTO cycle_staff (cycle_id, user_nuid, role) VALUES (?, ?, 'chief')", cycle, chief)
	exec("INSERT INTO interview_sections (id, cycle_id, role_id, name) VALUES (?, ?, ?, 'Technical'), (?, ?, ?, 'Behavioral')", tech, cycle, role, behav, cycle, role)
	exec(`INSERT INTO interview_questions (id, cycle_id, role_id, section_id, question_text, question_type, score_min, score_max, options) VALUES
		(?, ?, ?, ?, 'T1', 'score', 1, 5, NULL), (?, ?, ?, ?, 'T2', 'score', 1, 5, NULL), (?, ?, ?, ?, 'B1', 'score', 1, 5, NULL),
		(?, ?, ?, NULL, 'Track', 'multiple_choice', NULL, NULL, '["Frontend","Backend"]')`,
		t1, cycle, role, tech, t2, cycle, role, tech, b1, cycle, role, behav, track, cycle, role)
	exec("INSERT INTO questions (id, cycle_id, role_id, question_text, question_type, options) VALUES (?, ?, ?, 'Year', 'dropdown', '[\"1st\",\"2nd\"]')", year, cycle, role)
	exec("INSERT INTO preference_lists (id, cycle_id, name, created_by) VALUES (?, ?, 'Atlas', ?), (?, ?, 'Other', ?)", list, cycle, chief, otherList, other, chief)

	type person struct {
		tech         [2]int
		behav        int
		track, years string
		rating       string
		rank         int
	}
	people := map[string]person{
		"ana":  {[2]int{5, 4}, 2, "Backend", "2nd", "must_hire", 2},
		"ben":  {[2]int{2, 2}, 5, "Frontend", "1st", "good", 1},
		"cleo": {[2]int{3, 4}, 3, "Backend", "1st", "great", 0},
		"dev":  {},
	}
	apps := map[string]string{}
	for name, p := range people {
		nuid, app, iv := name+"-"+cycle[:8], id(), id()
		apps[app] = name
		exec("INSERT INTO users (nuid, email, full_name) VALUES (?, ?, ?)", nuid, nuid+"@test.example", name)
		exec("INSERT INTO applications (id, cycle_id, user_nuid, role_id, stage, submitted_at) VALUES (?, ?, ?, ?, 'selection', now())", app, cycle, nuid, role)
		if p.rating == "" {
			continue
		}
		exec("INSERT INTO interviews (id, application_id, rating) VALUES (?, ?, ?)", iv, app, p.rating)
		exec(`INSERT INTO interview_answers (interview_id, question_id, score, answer_text, answered_by) VALUES
			(?, ?, ?, NULL, ?), (?, ?, ?, NULL, ?), (?, ?, ?, NULL, ?), (?, ?, NULL, ?, ?)`,
			iv, t1, p.tech[0], chief, iv, t2, p.tech[1], chief, iv, b1, p.behav, chief, iv, track, p.track, chief)
		exec("INSERT INTO written_answers (application_id, question_id, answer_text) VALUES (?, ?, ?)", app, year, p.years)
		if p.rank > 0 {
			exec("INSERT INTO preference_list_entries (preference_list_id, application_id, rank, updated_by) VALUES (?, ?, ?, ?)", list, app, p.rank, chief)
		}
	}

	s := &applicationService{access: access.NewChecker(db), applicationDB: NewApplicationDB(db)}
	ctx := testutil.WithActor(middleware.Actor{NUID: chief, Roles: []models.UserRole{models.UserRoleApplicant}})
	list2 := func(columns, sort string, limit int, cursor string) (*ApplicationsOutput, error) {
		in := &ListCycleApplicationsInput{ID: cycle, CycleListQuery: CycleListQuery{Columns: columns, Sort: sort}}
		in.Limit, in.Cursor = limit, cursor
		return s.listCycle(ctx, in)
	}
	names := func(out *ApplicationsOutput) []string {
		var got []string
		for _, a := range out.Body.Applications {
			got = append(got, apps[a.ID])
		}
		return got
	}
	byName := func(out *ApplicationsOutput, name string) map[string]any {
		for app, n := range apps {
			if n == name {
				return out.Body.Columns[app]
			}
		}
		return nil
	}

	cols := "rating,teams_count,score_avg:" + tech + ",score_total:" + tech + ",score_avg:total,interview_answer:" + track + ",answer:" + year + ",team_rank:" + list
	out, err := list2(cols, "", 0, "")
	if err != nil {
		t.Fatal(err)
	}
	ana := byName(out, "ana")
	if ana["rating"] != models.InterviewRating("must_hire") || ana["score_avg:"+tech] != 4.5 || ana["score_total:"+tech] != 9.0 ||
		ana["interview_answer:"+track] != "Backend" || ana["answer:"+year] != "2nd" || ana["team_rank:"+list] != 2 || ana["teams_count"] != 1 {
		t.Fatalf("ana's columns: %#v", ana)
	}
	if avg := byName(out, "ben")["score_avg:total"].(float64); avg != 3 {
		t.Fatalf("ben's overall average: %v", avg)
	}
	if dev := byName(out, "dev"); len(dev) != 1 || dev["teams_count"] != 0 {
		t.Fatalf("an applicant without an interview only has teams_count: %#v", dev)
	}

	sorted := func(sort string) []string {
		t.Helper()
		out, err := list2("", sort, 0, "")
		if err != nil {
			t.Fatal(err)
		}
		return names(out)
	}
	if got := sorted("score_avg:" + tech + ":desc"); !slices.Equal(got, []string{"ana", "cleo", "ben", "dev"}) {
		t.Errorf("technical avg desc: %v", got)
	}
	if got := sorted("score_avg:" + tech + ":asc"); !slices.Equal(got, []string{"ben", "cleo", "ana", "dev"}) {
		t.Errorf("technical avg asc keeps the unscored last: %v", got)
	}
	if got := sorted("rating:desc"); !slices.Equal(got, []string{"ana", "cleo", "ben", "dev"}) {
		t.Errorf("rating desc: %v", got)
	}
	if got := sorted("team_rank:" + list + ":asc"); !slices.Equal(got[:2], []string{"ben", "ana"}) {
		t.Errorf("team rank asc: %v", got)
	}
	if got := sorted("name:asc"); !slices.Equal(got, []string{"ana", "ben", "cleo", "dev"}) {
		t.Errorf("name asc: %v", got)
	}

	var paged []string
	cursor := ""
	for i := 0; i < 3; i++ {
		out, err := list2("", "score_avg:"+tech+":desc", 2, cursor)
		if err != nil {
			t.Fatal(err)
		}
		paged = append(paged, names(out)...)
		if cursor = out.Body.NextCursor; cursor == "" {
			break
		}
	}
	if !slices.Equal(paged, []string{"ana", "cleo", "ben", "dev"}) {
		t.Errorf("sorted pages: %v", paged)
	}

	for _, bad := range []string{"team_rank:" + otherList, "answer:" + id(), "score_avg:" + id()} {
		_, err := list2(bad, "", 0, "")
		testutil.WantStatus(t, err, http.StatusUnprocessableEntity)
	}
	_, err = list2("", "team_rank:"+otherList+":asc", 0, "")
	testutil.WantStatus(t, err, http.StatusUnprocessableEntity)

	lead := "l" + id()[:12]
	exec("INSERT INTO users (nuid, email, full_name) VALUES (?, ?, 'Lead')", lead, lead+"@test.example")
	exec("INSERT INTO cycle_staff (cycle_id, user_nuid, role) VALUES (?, ?, 'lead')", cycle, lead)
	asLead := testutil.WithActor(middleware.Actor{NUID: lead, Roles: []models.UserRole{models.UserRoleApplicant}})
	leadList := func() *ApplicationsOutput {
		t.Helper()
		in := &ListCycleApplicationsInput{ID: cycle, CycleListQuery: CycleListQuery{
			Columns: "rating,team_rank:" + list + ",teams_count", Sort: "team_rank:" + list + ":asc"}}
		out, err := s.listCycle(asLead, in)
		if err != nil {
			t.Fatal(err)
		}
		return out
	}

	out = leadList()
	if !slices.Equal(out.Body.LockedColumns, []string{"team_rank:" + list, "teams_count"}) {
		t.Errorf("locked = %v", out.Body.LockedColumns)
	}
	if len(out.Body.Applications) != 4 {
		t.Errorf("lead got %d applications, want all 4", len(out.Body.Applications))
	}
	for app, row := range out.Body.Columns {
		if _, ok := row["team_rank:"+list]; ok {
			t.Errorf("%s leaked a locked rank: %v", apps[app], row)
		}
		if _, ok := row["teams_count"]; ok {
			t.Errorf("%s leaked a locked count: %v", apps[app], row)
		}
	}
	for app, name := range apps {
		if name == "ana" && out.Body.Columns[app]["rating"] != models.InterviewRating("must_hire") {
			t.Errorf("ana's rating missing: %v", out.Body.Columns[app])
		}
	}

	exec("INSERT INTO preference_list_members (preference_list_id, lead_nuid, added_by) VALUES (?, ?, ?)", list, lead, chief)
	out = leadList()
	if !slices.Equal(out.Body.LockedColumns, []string{"teams_count"}) {
		t.Errorf("own group: locked = %v", out.Body.LockedColumns)
	}
	if got := names(out); !slices.Equal(got[:2], []string{"ben", "ana"}) {
		t.Errorf("own group's rank should sort: %v", got)
	}
}

func TestPreferenceListColumnsFollowListVisibility(t *testing.T) {
	own := access.PreferenceListsReadable{Own: map[string]bool{tagA: true}}
	for _, c := range []ListColumn{{Kind: ColumnRating}, {Kind: ColumnTeamRank, Ref: tagA}} {
		if lockedColumn(c, own) {
			t.Fatalf("%+v locked for its own group", c)
		}
	}
	for _, c := range []ListColumn{{Kind: ColumnTeamRank, Ref: tagB}, {Kind: ColumnTeamsCount}} {
		if !lockedColumn(c, own) {
			t.Fatalf("%+v open before the group submits", c)
		}
	}
	all := access.PreferenceListsReadable{All: true}
	for _, c := range []ListColumn{{Kind: ColumnTeamRank, Ref: tagB}, {Kind: ColumnTeamsCount}} {
		if lockedColumn(c, all) {
			t.Fatalf("%+v locked once unlocked", c)
		}
	}
}
