package application

import (
	"net/http"
	"testing"

	"github.com/google/uuid"

	"github.com/GenerateNU/apportal/backend/internal/access"
	"github.com/GenerateNU/apportal/backend/internal/middleware"
	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/testutil"
	"github.com/GenerateNU/apportal/backend/internal/workflow"
)

func TestApplicantsDontSeeHiddenState(t *testing.T) {
	db := testutil.TestDB(t)
	exec := func(sql string, args ...any) {
		t.Helper()
		if err := db.Exec(sql, args...).Error; err != nil {
			t.Fatal(err)
		}
	}
	nuid := func() string { return "t" + uuid.NewString()[:12] }
	owner, lead, assigned, chief := nuid(), nuid(), nuid(), nuid()
	for _, n := range []string{owner, lead, assigned, chief} {
		exec("INSERT INTO users (nuid, email, full_name) VALUES (?, ?, ?)", n, n+"@test.example", n)
	}
	branch, cycle, role, tag, app := uuid.NewString(), uuid.NewString(), uuid.NewString(), uuid.NewString(), uuid.NewString()
	exec("INSERT INTO branches (id, name) VALUES (?, ?)", branch, "test-"+branch)
	exec("INSERT INTO cycles (id, branch_id, name, status, application_type) VALUES (?, ?, 'Test', 'open', 'member')", cycle, branch)
	if err := workflow.EnsureSteps(db, cycle); err != nil {
		t.Fatal(err)
	}
	exec("INSERT INTO roles (id, cycle_id, name) VALUES (?, ?, 'Engineer')", role, cycle)
	exec("INSERT INTO cycle_staff (cycle_id, user_nuid, role) VALUES (?, ?, 'lead'), (?, ?, 'lead'), (?, ?, 'chief')", cycle, lead, cycle, assigned, cycle, chief)
	exec("INSERT INTO cycle_tags (id, cycle_id, name, color) VALUES (?, ?, 'Strong', 'green')", tag, cycle)
	exec("INSERT INTO applications (id, cycle_id, user_nuid, role_id, stage, submitted_at, tag_ids) VALUES (?, ?, ?, ?, 'rejected', now(), ARRAY[?]::uuid[])", app, cycle, owner, role, tag)
	exec("INSERT INTO lead_assignments (application_id, lead_nuid, assigned_by) VALUES (?, ?, ?)", app, assigned, chief)

	checker := access.NewChecker(db)
	s := &applicationService{access: checker, applicationDB: NewApplicationDB(db)}
	as := func(n string) middleware.Actor {
		return middleware.Actor{NUID: n, Roles: []models.UserRole{models.UserRoleApplicant}}
	}
	me := testutil.WithActor(as(owner))

	got, err := s.get(me, &ApplicationIDInput{ID: app})
	if err != nil {
		t.Fatal(err)
	}
	if got.Body.Stage != models.StageSubmitted || len(got.Body.TagIDs) != 0 {
		t.Fatalf("while the cycle runs the applicant only sees submitted and no tags: %s %v", got.Body.Stage, got.Body.TagIDs)
	}
	list, err := s.listMine(me, &ListMyApplicationsInput{})
	if err != nil {
		t.Fatal(err)
	}
	if len(list.Body.Applications) != 1 || list.Body.Applications[0].Stage != models.StageSubmitted ||
		len(list.Body.Applications[0].TagIDs) != 0 || len(list.Body.StageCounts) != 0 {
		t.Fatalf("own list hides the outcome, tags and counts: %+v", list.Body)
	}
	_, err = s.listCycle(me, &ListCycleApplicationsInput{ID: cycle})
	testutil.WantStatus(t, err, http.StatusNotFound)

	queue := func(viewer, of string) ([]string, error) {
		out, err := s.listAssignments(testutil.WithActor(as(viewer)), &ListAssignmentsInput{ID: cycle, Kind: "review", NUID: of})
		if err != nil {
			return nil, err
		}
		ids := []string{}
		for _, a := range out.Body.Applications {
			ids = append(ids, a.ID)
		}
		return ids, nil
	}
	if ids, err := queue(assigned, ""); err != nil || len(ids) != 1 || ids[0] != app {
		t.Fatalf("a lead sees their own review queue: %v %v", ids, err)
	}
	if ids, err := queue(lead, ""); err != nil || len(ids) != 0 {
		t.Fatalf("an unassigned lead's queue is empty: %v %v", ids, err)
	}
	_, err = queue(lead, assigned)
	testutil.WantStatus(t, err, http.StatusForbidden)
	if ids, err := queue(chief, assigned); err != nil || len(ids) != 1 {
		t.Fatalf("a chief can view another lead's queue: %v %v", ids, err)
	}
	staffList, err := s.listCycle(testutil.WithActor(as(lead)), &ListCycleApplicationsInput{ID: cycle})
	if err != nil || len(staffList.Body.Applications) != 1 || staffList.Body.Applications[0].Stage != models.StageRejected {
		t.Fatalf("staff list the cycle with the real stage: %v %+v", err, staffList)
	}

	staff, err := s.get(testutil.WithActor(as(chief)), &ApplicationIDInput{ID: app})
	if err != nil || staff.Body.Stage != models.StageRejected || len(staff.Body.TagIDs) != 1 {
		t.Fatalf("staff still see the real stage and tags: %v %+v", err, staff)
	}

	exec("UPDATE applications SET stage = 'interview' WHERE id = ?", app)
	got, err = s.get(me, &ApplicationIDInput{ID: app})
	if err != nil || got.Body.Stage != models.StageSubmitted {
		t.Fatalf("in-pipeline stages read as submitted too: %v %+v", err, got)
	}
	exec("INSERT INTO opening_steps (cycle_id, role_id, step, released_at) VALUES (?, ?, 'feedback', now())", cycle, role)
	exec("UPDATE applications SET stage = 'rejected' WHERE id = ?", app)
	got, err = s.get(me, &ApplicationIDInput{ID: app})
	if err != nil || got.Body.Stage != models.StageSubmitted {
		t.Fatalf("opening Feedback alone doesn't reveal the outcome: %v %+v", err, got)
	}

	write := func(n string) error {
		return checker.CanApplication(testutil.WithActor(as(n)), access.WriteReview, app)
	}
	testutil.WantStatus(t, write(lead), http.StatusForbidden)
	if err := write(assigned); err != nil {
		t.Fatalf("the assigned lead writes the review: %v", err)
	}
	if err := write(chief); err != nil {
		t.Fatalf("a chief can write a review: %v", err)
	}

	exec("UPDATE cycles SET status = 'closed' WHERE id = ?", cycle)
	got, err = s.get(me, &ApplicationIDInput{ID: app})
	if err != nil || got.Body.Stage != models.StageRejected || len(got.Body.TagIDs) != 0 {
		t.Fatalf("once the cycle closes the outcome shows, tags stay hidden: %v %+v", err, got)
	}
}

func TestListMineHidesDraftsPastDeadline(t *testing.T) {
	db := testutil.TestDB(t)
	exec := func(sql string, args ...any) {
		t.Helper()
		if err := db.Exec(sql, args...).Error; err != nil {
			t.Fatal(err)
		}
	}
	owner := "t" + uuid.NewString()[:12]
	exec("INSERT INTO users (nuid, email, full_name) VALUES (?, ?, ?)", owner, owner+"@test.example", owner)
	branch, cycle := uuid.NewString(), uuid.NewString()
	exec("INSERT INTO branches (id, name) VALUES (?, ?)", branch, "test-"+branch)
	exec("INSERT INTO cycles (id, branch_id, name, status, application_type) VALUES (?, ?, 'Test', 'open', 'member')", cycle, branch)
	if err := workflow.EnsureSteps(db, cycle); err != nil {
		t.Fatal(err)
	}

	cases := []struct {
		name  string
		due   string
		hard  bool
		stage string
		shown bool
	}{
		{"hard deadline passed", "now() - interval '1 hour'", true, "draft", false},
		{"soft deadline passed", "now() - interval '1 hour'", false, "draft", true},
		{"deadline ahead", "now() + interval '1 hour'", true, "draft", true},
		{"submitted before deadline", "now() - interval '1 hour'", true, "submitted", true},
	}
	want := map[string]bool{}
	for _, c := range cases {
		role, app := uuid.NewString(), uuid.NewString()
		exec("INSERT INTO roles (id, cycle_id, name) VALUES (?, ?, ?)", role, cycle, c.name)
		exec("INSERT INTO opening_deadlines (cycle_id, role_id, step, kind, due_at, hard) VALUES (?, ?, 'applications', 'applicant', "+c.due+", ?)", cycle, role, c.hard)
		exec("INSERT INTO applications (id, cycle_id, user_nuid, role_id, stage) VALUES (?, ?, ?, ?, ?)", app, cycle, owner, role, c.stage)
		want[app] = c.shown
	}

	s := &applicationService{access: access.NewChecker(db), applicationDB: NewApplicationDB(db)}
	me := testutil.WithActor(middleware.Actor{NUID: owner, Roles: []models.UserRole{models.UserRoleApplicant}})
	list, err := s.listMine(me, &ListMyApplicationsInput{})
	if err != nil {
		t.Fatal(err)
	}
	got := map[string]bool{}
	for _, a := range list.Body.Applications {
		got[a.ID] = true
		if a.ClosesAt == nil {
			t.Errorf("application %s: closes_at missing", a.ID)
		}
	}
	for id, shown := range want {
		if got[id] != shown {
			t.Errorf("application %s: listed = %v, want %v", id, got[id], shown)
		}
	}
}
