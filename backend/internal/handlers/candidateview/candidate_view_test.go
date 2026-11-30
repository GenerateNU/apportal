package candidateview

import (
	"context"
	"encoding/json"
	"net/http"
	"testing"

	"github.com/google/uuid"

	"github.com/GenerateNU/apportal/backend/internal/access"
	"github.com/GenerateNU/apportal/backend/internal/handlers/role"
	"github.com/GenerateNU/apportal/backend/internal/middleware"
	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/testutil"
	"github.com/GenerateNU/apportal/backend/internal/utils"
	"github.com/GenerateNU/apportal/backend/internal/workflow"
)

func TestValidConfig(t *testing.T) {
	if err := validConfig(json.RawMessage(`{"layout":"table"}`)); err != nil {
		t.Fatal(err)
	}
	for _, raw := range []string{`[]`, `"x"`, `{`, ``} {
		testutil.WantStatus(t, validConfig(json.RawMessage(raw)), http.StatusUnprocessableEntity)
	}
}

func TestEveryoneSeesViewsOnlyChiefsManage(t *testing.T) {
	db := testutil.TestDB(t)
	exec := func(sql string, args ...any) {
		t.Helper()
		if err := db.Exec(sql, args...).Error; err != nil {
			t.Fatal(err)
		}
	}
	chief, lead := "c"+uuid.NewString()[:12], "l"+uuid.NewString()[:12]
	for _, nuid := range []string{chief, lead} {
		exec("INSERT INTO users (nuid, email, full_name, roles) VALUES (?, ?, ?, '{applicant}'::user_role[])", nuid, nuid+"@test.example", nuid)
	}
	branch, cycle, roleID := uuid.NewString(), uuid.NewString(), uuid.NewString()
	exec("INSERT INTO branches (id, name) VALUES (?, ?)", branch, "test-"+branch)
	exec("INSERT INTO cycles (id, branch_id, name, status, application_type) VALUES (?, ?, 'Test', 'open', 'member')", cycle, branch)
	if err := workflow.EnsureSteps(db, cycle); err != nil {
		t.Fatal(err)
	}
	exec("INSERT INTO roles (id, cycle_id, name) VALUES (?, ?, 'Engineer')", roleID, cycle)
	exec("INSERT INTO cycle_staff (cycle_id, user_nuid, role) VALUES (?, ?, 'chief'), (?, ?, 'lead')", cycle, chief, cycle, lead)

	s := &service{access: access.NewChecker(db), db: db, roleDB: role.NewRoleDB(db)}
	as := func(nuid string) context.Context {
		return testutil.WithActor(middleware.Actor{NUID: nuid, Roles: []models.UserRole{models.UserRoleApplicant}})
	}
	create := func(ctx context.Context, name string) (*ViewOutput, error) {
		in := &CreateInput{ID: cycle}
		in.Body.RoleID, in.Body.Name, in.Body.Config = roleID, name, json.RawMessage(`{"layout":"table"}`)
		return s.create(ctx, in)
	}
	names := func(ctx context.Context) []string {
		t.Helper()
		out, err := s.list(ctx, &ListInput{ID: cycle, RoleID: roleID})
		if err != nil {
			t.Fatal(err)
		}
		var got []string
		for _, v := range out.Body {
			got = append(got, v.Name)
		}
		return got
	}

	shared, err := create(as(chief), "Strong technical")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := create(as(chief), "By tag"); err != nil {
		t.Fatal(err)
	}
	_, err = create(as(lead), "Lead's view")
	testutil.WantStatus(t, err, http.StatusForbidden)

	for who, nuid := range map[string]string{"chief": chief, "lead": lead} {
		if got := names(as(nuid)); len(got) != 2 {
			t.Fatalf("%s sees %v, want both views", who, got)
		}
	}

	_, err = s.delete(as(lead), &utils.IDInput{ID: shared.Body.ID})
	testutil.WantStatus(t, err, http.StatusForbidden)
	if _, err := s.delete(as(chief), &utils.IDInput{ID: shared.Body.ID}); err != nil {
		t.Fatal(err)
	}
	if got := names(as(lead)); len(got) != 1 {
		t.Fatalf("lead still sees %v after the delete", got)
	}
}
