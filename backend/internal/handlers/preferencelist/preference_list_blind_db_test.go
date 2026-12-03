package preferencelist

import (
	"slices"
	"testing"

	"github.com/google/uuid"
	"gorm.io/gorm"

	"github.com/GenerateNU/apportal/backend/internal/access"
	"github.com/GenerateNU/apportal/backend/internal/middleware"
	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/testutil"
)

type blindFixture struct {
	t                         *testing.T
	db                        *gorm.DB
	s                         *preferenceListService
	cycle                     string
	chief, lead1, lead2, solo string
	list1, list2              string
}

// newBlindFixture gives lead1 and lead2 a group each; solo is on no group.
func newBlindFixture(t *testing.T) *blindFixture {
	db := testutil.TestDB(t)
	f := &blindFixture{t: t, db: db}
	f.s = &preferenceListService{access: access.NewChecker(db), preferenceListDB: NewPreferenceListDB(db)}
	nuid := func() string { return "t" + uuid.NewString()[:12] }
	f.chief, f.lead1, f.lead2, f.solo = nuid(), nuid(), nuid(), nuid()
	for _, n := range []string{f.chief, f.lead1, f.lead2, f.solo} {
		f.exec("INSERT INTO users (nuid, email, full_name) VALUES (?, ?, ?)", n, n+"@test.example", n)
	}
	branch := uuid.NewString()
	f.cycle = uuid.NewString()
	f.exec("INSERT INTO branches (id, name) VALUES (?, ?)", branch, "test-"+branch)
	f.exec("INSERT INTO cycles (id, branch_id, name, status, application_type) VALUES (?, ?, 'Test', 'open', 'member')", f.cycle, branch)
	f.exec("INSERT INTO cycle_staff (cycle_id, user_nuid, role) VALUES (?, ?, 'chief'), (?, ?, 'lead'), (?, ?, 'lead'), (?, ?, 'lead')",
		f.cycle, f.chief, f.cycle, f.lead1, f.cycle, f.lead2, f.cycle, f.solo)
	f.list1, f.list2 = f.group(f.lead1), f.group(f.lead2)
	return f
}

func (f *blindFixture) group(member string) string {
	id := uuid.NewString()
	f.exec("INSERT INTO preference_lists (id, cycle_id, name, created_by) VALUES (?, ?, ?, ?)", id, f.cycle, "group-"+id[:8], member)
	f.exec("INSERT INTO preference_list_members (preference_list_id, lead_nuid, added_by) VALUES (?, ?, ?)", id, member, member)
	return id
}

func (f *blindFixture) submit(list string) {
	f.exec("UPDATE preference_lists SET status = 'submitted', submitted_at = now() WHERE id = ?", list)
}

func (f *blindFixture) exec(sql string, args ...any) {
	f.t.Helper()
	if err := f.db.Exec(sql, args...).Error; err != nil {
		f.t.Fatal(err)
	}
}

func (f *blindFixture) detailIDs(nuid string) []string {
	f.t.Helper()
	ctx := testutil.WithActor(middleware.Actor{NUID: nuid, Roles: []models.UserRole{models.UserRoleApplicant}})
	out, err := f.s.listDetails(ctx, &ListPreferenceListsInput{ID: f.cycle})
	if err != nil {
		f.t.Fatal(err)
	}
	ids := []string{}
	for _, d := range out.Body {
		ids = append(ids, d.ID)
	}
	slices.Sort(ids)
	return ids
}

func sorted(ids ...string) []string {
	slices.Sort(ids)
	return ids
}

func TestOtherGroupsHiddenUntilYourGroupSubmits(t *testing.T) {
	f := newBlindFixture(t)
	if got := f.detailIDs(f.lead1); !slices.Equal(got, []string{f.list1}) {
		t.Fatalf("draft group: lead sees %v, want only their own group", got)
	}
	if got := f.detailIDs(f.solo); len(got) != 0 {
		t.Fatalf("lead on no group sees %v, want nothing", got)
	}
	if got, want := f.detailIDs(f.chief), sorted(f.list1, f.list2); !slices.Equal(got, want) {
		t.Fatalf("chief sees %v, want %v", got, want)
	}

	f.submit(f.list1)
	if got, want := f.detailIDs(f.lead1), sorted(f.list1, f.list2); !slices.Equal(got, want) {
		t.Fatalf("after submitting: lead sees %v, want %v", got, want)
	}
	if got := f.detailIDs(f.lead2); !slices.Equal(got, []string{f.list2}) {
		t.Fatalf("another group submitting doesn't unlock lead2: sees %v", got)
	}

	f.exec("UPDATE preference_lists SET status = 'draft', submitted_at = NULL WHERE id = ?", f.list1)
	if got := f.detailIDs(f.lead1); !slices.Equal(got, []string{f.list1}) {
		t.Fatalf("back to draft: lead sees %v, want only their own group", got)
	}
}

func TestReadablePreferenceLists(t *testing.T) {
	f := newBlindFixture(t)
	read := func(nuid string) access.PreferenceListsReadable {
		t.Helper()
		ctx := testutil.WithActor(middleware.Actor{NUID: nuid, Roles: []models.UserRole{models.UserRoleApplicant}})
		cycle, err := f.s.access.Cycle(ctx, f.cycle)
		if err != nil {
			t.Fatal(err)
		}
		r, err := f.s.access.ReadablePreferenceLists(ctx, cycle, f.cycle)
		if err != nil {
			t.Fatal(err)
		}
		return r
	}
	if r := read(f.lead1); r.All || !r.Has(f.list1) || r.Has(f.list2) {
		t.Fatalf("draft lead: %+v", r)
	}
	if r := read(f.chief); !r.All || !r.Has(f.list2) {
		t.Fatalf("chief: %+v", r)
	}
	f.submit(f.list1)
	if r := read(f.lead1); !r.All || !r.Has(f.list2) {
		t.Fatalf("submitted lead: %+v", r)
	}
}
