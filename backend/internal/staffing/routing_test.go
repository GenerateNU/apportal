package staffing

import (
	"errors"
	"slices"
	"testing"

	"github.com/google/uuid"

	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/testutil"
)

func TestRoutingNarrowsEachApplicantsPool(t *testing.T) {
	db := testutil.TestDB(t)
	exec := func(sql string, args ...any) {
		t.Helper()
		if err := db.Exec(sql, args...).Error; err != nil {
			t.Fatal(err)
		}
	}
	id := func() string { return "t" + uuid.NewString()[:12] }
	e1, e2, m1, x := id(), id(), id(), id()
	for _, n := range []string{e1, e2, m1, x} {
		exec("INSERT INTO users (nuid, email, full_name) VALUES (?, ?, ?)", n, n+"@test.example", n)
	}
	branch, cycle, role, q, dropdown := uuid.NewString(), uuid.NewString(), uuid.NewString(), uuid.NewString(), uuid.NewString()
	exec("INSERT INTO branches (id, name) VALUES (?, ?)", branch, "test-"+branch)
	exec("INSERT INTO cycles (id, branch_id, name, status, application_type) VALUES (?, ?, 'C', 'open', 'member')", cycle, branch)
	exec("INSERT INTO roles (id, cycle_id, name) VALUES (?, ?, 'Hardware')", role, cycle)
	for _, n := range []string{e1, e2, m1, x} {
		exec("INSERT INTO cycle_staff (cycle_id, user_nuid, role) VALUES (?, ?, 'lead')", cycle, n)
	}
	group := func(name string, nuids ...string) string {
		g := uuid.NewString()
		exec("INSERT INTO staff_groups (id, cycle_id, name) VALUES (?, ?, ?)", g, cycle, name)
		for _, n := range nuids {
			exec("INSERT INTO staff_group_members (group_id, user_nuid) VALUES (?, ?)", g, n)
		}
		return g
	}
	elec, mech, leads := group("Electrical", e1, e2), group("Mechanical", m1), group("Leads", e1, m1, x)
	exec("INSERT INTO opening_teams (cycle_id, role_id, kind, group_id) VALUES (?, ?, 'reviewer', ?)", cycle, role, leads)
	exec(`INSERT INTO questions (id, cycle_id, role_id, question_text, question_type, options) VALUES
		(?, ?, ?, 'Discipline', 'checkbox', '["Electrical","Mechanical","Firmware"]'),
		(?, ?, ?, 'Main', 'dropdown', '["Electrical","Mechanical"]')`, q, cycle, role, dropdown, cycle, role)
	exec("INSERT INTO opening_routes (role_id, cycle_id, question_id) VALUES (?, ?, ?)", role, cycle, q)
	exec("INSERT INTO opening_route_groups (role_id, option, group_id) VALUES (?, 'Electrical', ?), (?, 'Mechanical', ?)", role, elec, role, mech)

	apps := map[string]string{}
	for _, name := range []string{"elec", "both", "firmware", "blank"} {
		apps[name] = uuid.NewString()
		applicant := id()
		exec("INSERT INTO users (nuid, email, full_name) VALUES (?, ?, ?)", applicant, applicant+"@test.example", applicant)
		exec("INSERT INTO applications (id, cycle_id, user_nuid, role_id, stage, submitted_at) VALUES (?, ?, ?, ?, 'submitted', now())",
			apps[name], cycle, applicant, role)
	}
	answer := func(app, question, text, options string) {
		exec("INSERT INTO written_answers (application_id, question_id, answer_text, answer_options) VALUES (?, ?, NULLIF(?, ''), NULLIF(?, '')::jsonb)",
			app, question, text, options)
	}
	answer(apps["elec"], q, "", `["Electrical"]`)
	answer(apps["both"], q, "", `["Electrical","Mechanical"]`)
	answer(apps["firmware"], q, "", `["Firmware"]`)
	answer(apps["blank"], dropdown, "Mechanical", "")

	o, err := LoadOpenings(db, cycle)
	if err != nil {
		t.Fatal(err)
	}
	sorted := func(n ...string) []string { slices.Sort(n); return n }
	cases := []struct {
		app  string
		kind models.StepKind
		want []string
	}{
		{"elec", models.KindReviewer, sorted(e1)},
		{"both", models.KindReviewer, sorted(e1, m1)},
		{"firmware", models.KindReviewer, sorted(e1, m1, x)},
		{"blank", models.KindReviewer, sorted(e1, m1, x)},
		{"elec", models.KindInterviewer, sorted(e1, e2)},
		{"elec", models.KindRecordingReviewer, sorted(e1, e2)},
	}
	for _, tc := range cases {
		got := sorted(o.EligibleFor(role, apps[tc.app], tc.kind)...)
		if !slices.Equal(got, tc.want) {
			t.Errorf("%s %s: got %v, want %v", tc.app, tc.kind, got, tc.want)
		}
	}
	if r := o.Routed[apps["both"]]; !slices.Equal(r.Options, []string{"Electrical", "Mechanical"}) {
		t.Errorf("both options = %v", r.Options)
	}
	if _, ok := o.Routed[apps["firmware"]]; ok {
		t.Error("an option with no groups shouldn't route")
	}

	exec("INSERT INTO interview_routes (application_id, option, set_by) VALUES (?, 'Mechanical', ?)", apps["both"], e1)
	if o, err = LoadOpenings(db, cycle); err != nil {
		t.Fatal(err)
	}
	if got := sorted(o.EligibleFor(role, apps["both"], models.KindInterviewer)...); !slices.Equal(got, []string{m1}) {
		t.Errorf("interviews follow the chosen option: got %v", got)
	}
	if got := sorted(o.EligibleFor(role, apps["both"], models.KindReviewer)...); !slices.Equal(got, sorted(e1, m1)) {
		t.Errorf("reviews still follow every picked option: got %v", got)
	}

	for _, tc := range []struct{ lead, asked, want string }{{m1, "", "Mechanical"}, {e1, "", "Electrical"}, {e1, "Mechanical", "Mechanical"}} {
		got, err := RouteOptionFor(db, apps["both"], tc.lead, tc.asked)
		if err != nil || got != tc.want {
			t.Errorf("RouteOptionFor(%s, %q) = %q, %v; want %q", tc.lead, tc.asked, got, err, tc.want)
		}
	}
	if _, err := RouteOptionFor(db, apps["both"], e1, "Firmware"); !errors.Is(err, ErrUnknownOption) {
		t.Errorf("an option they didn't pick is refused, got %v", err)
	}
	if got, err := RouteOptionFor(db, apps["blank"], e1, ""); err != nil || got != "" {
		t.Errorf("unrouted applicants get no option, got %q %v", got, err)
	}
}
