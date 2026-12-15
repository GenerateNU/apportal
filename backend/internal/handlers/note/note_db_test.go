package note

import (
	"net/http"
	"strings"
	"testing"

	"github.com/google/uuid"

	"github.com/GenerateNU/apportal/backend/internal/access"
	"github.com/GenerateNU/apportal/backend/internal/middleware"
	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/testutil"
	"github.com/GenerateNU/apportal/backend/internal/utils"
)

func TestStaffLeaveNotesAuthorsOwnThem(t *testing.T) {
	db := testutil.TestDB(t)
	exec := func(sql string, args ...any) {
		t.Helper()
		if err := db.Exec(sql, args...).Error; err != nil {
			t.Fatal(err)
		}
	}
	nuid := func() string { return "t" + uuid.NewString()[:12] }
	chief, lead, other, outsider, applicant := nuid(), nuid(), nuid(), nuid(), nuid()
	for _, n := range []string{chief, lead, other, outsider, applicant} {
		exec("INSERT INTO users (nuid, email, full_name) VALUES (?, ?, ?)", n, n+"@test.example", n)
	}
	branch, cycle, role, app := uuid.NewString(), uuid.NewString(), uuid.NewString(), uuid.NewString()
	exec("INSERT INTO branches (id, name) VALUES (?, ?)", branch, "test-"+branch)
	exec("INSERT INTO cycles (id, branch_id, name, status, application_type) VALUES (?, ?, 'Test', 'open', 'member')", cycle, branch)
	exec("INSERT INTO roles (id, cycle_id, name) VALUES (?, ?, 'Engineer')", role, cycle)
	exec("INSERT INTO cycle_staff (cycle_id, user_nuid, role) VALUES (?, ?, 'chief'), (?, ?, 'lead'), (?, ?, 'lead')", cycle, chief, cycle, lead, cycle, other)
	exec("INSERT INTO applications (id, cycle_id, user_nuid, role_id, stage, submitted_at) VALUES (?, ?, ?, ?, 'interview', now())", app, cycle, applicant, role)

	s := &noteService{access: access.NewChecker(db), noteDB: NewNoteDB(db)}
	as := func(n string) middleware.Actor {
		return middleware.Actor{NUID: n, Roles: []models.UserRole{models.UserRoleApplicant}}
	}
	create := func(n, body string) (*NoteOutput, error) {
		in := &CreateNoteInput{ID: app}
		in.Body.Body = body
		return s.create(testutil.WithActor(as(n)), in)
	}

	mine, err := create(lead, "  Great energy at the info session  ")
	if err != nil {
		t.Fatalf("lead leaves a note mid-interview: %v", err)
	}
	if mine.Body.Body != "Great energy at the info session" || mine.Body.AuthorName != lead {
		t.Errorf("trimmed and named: %+v", mine.Body)
	}
	_, err = create(outsider, "hi")
	testutil.WantStatus(t, err, http.StatusNotFound)
	_, err = create(applicant, "hi")
	testutil.WantStatus(t, err, http.StatusForbidden)
	_, err = create(lead, strings.Repeat("x", 501))
	testutil.WantStatus(t, err, http.StatusUnprocessableEntity)

	upd := &UpdateNoteInput{ID: app, NoteID: mine.Body.ID}
	upd.Body.Body = "edited"
	_, err = s.update(testutil.WithActor(as(other)), upd)
	testutil.WantStatus(t, err, http.StatusNotFound)
	if _, err := s.update(testutil.WithActor(as(lead)), upd); err != nil {
		t.Fatalf("author edits: %v", err)
	}

	del := &NoteIDInput{ID: app, NoteID: mine.Body.ID}
	_, err = s.delete(testutil.WithActor(as(other)), del)
	testutil.WantStatus(t, err, http.StatusNotFound)
	if _, err := s.delete(testutil.WithActor(as(chief)), del); err != nil {
		t.Fatalf("chief deletes anyone's: %v", err)
	}

	list, err := s.list(testutil.WithActor(as(other)), &utils.ApplicationScopedInput{ID: app})
	if err != nil || len(list.Body) != 0 {
		t.Fatalf("list after delete: %v %v", list, err)
	}
}
