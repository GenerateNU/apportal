package writtenreview

import (
	"context"
	"slices"
	"testing"

	"github.com/google/uuid"
	"gorm.io/gorm"

	"github.com/GenerateNU/apportal/backend/internal/access"
	"github.com/GenerateNU/apportal/backend/internal/middleware"
	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/testutil"
	"github.com/GenerateNU/apportal/backend/internal/utils"
	"github.com/GenerateNU/apportal/backend/internal/workflow"
)

type blindFixture struct {
	t                   *testing.T
	db                  *gorm.DB
	s                   *writtenReviewService
	cycle, role         string
	chief, lead1, lead2 string
	appA, appB          string
}

func newBlindFixture(t *testing.T) *blindFixture {
	db := testutil.TestDB(t)
	f := &blindFixture{t: t, db: db}
	f.s = &writtenReviewService{access: access.NewChecker(db), writtenReviewDB: NewWrittenReviewDB(db), workflow: workflow.NewService(db)}
	nuid := func() string { return "t" + uuid.NewString()[:12] }
	f.chief, f.lead1, f.lead2 = nuid(), nuid(), nuid()
	for _, n := range []string{f.chief, f.lead1, f.lead2} {
		f.exec("INSERT INTO users (nuid, email, full_name) VALUES (?, ?, ?)", n, n+"@test.example", n)
	}
	branch := uuid.NewString()
	f.cycle, f.role = uuid.NewString(), uuid.NewString()
	f.exec("INSERT INTO branches (id, name) VALUES (?, ?)", branch, "test-"+branch)
	f.exec("INSERT INTO cycles (id, branch_id, name, status, application_type) VALUES (?, ?, 'Test', 'open', 'member')", f.cycle, branch)
	f.exec("INSERT INTO roles (id, cycle_id, name) VALUES (?, ?, 'Engineer')", f.role, f.cycle)
	f.exec("INSERT INTO cycle_staff (cycle_id, user_nuid, role) VALUES (?, ?, 'chief'), (?, ?, 'lead'), (?, ?, 'lead')",
		f.cycle, f.chief, f.cycle, f.lead1, f.cycle, f.lead2)
	f.appA, f.appB = f.application(), f.application()
	return f
}

func (f *blindFixture) application() string {
	applicant, app := "t"+uuid.NewString()[:12], uuid.NewString()
	f.exec("INSERT INTO users (nuid, email, full_name) VALUES (?, ?, ?)", applicant, applicant+"@test.example", applicant)
	f.exec("INSERT INTO applications (id, cycle_id, user_nuid, role_id, stage, submitted_at) VALUES (?, ?, ?, ?, 'submitted', now())", app, f.cycle, applicant, f.role)
	return app
}

func (f *blindFixture) exec(sql string, args ...any) {
	f.t.Helper()
	if err := f.db.Exec(sql, args...).Error; err != nil {
		f.t.Fatal(err)
	}
}

func (f *blindFixture) review(app, reviewer string, submitted bool) {
	f.t.Helper()
	at := "NULL"
	if submitted {
		at = "now()"
	}
	f.exec("INSERT INTO written_reviews (application_id, reviewer_nuid, submitted_at) VALUES (?, ?, "+at+")", app, reviewer)
}

func (f *blindFixture) as(nuid string) context.Context {
	return testutil.WithActor(middleware.Actor{NUID: nuid, Roles: []models.UserRole{models.UserRoleApplicant}})
}

func reviewers(items []models.WrittenReviewDetail, app string) []string {
	out := []string{}
	for _, r := range items {
		if r.ApplicationID == app {
			out = append(out, r.ReviewerNUID)
		}
	}
	slices.Sort(out)
	return out
}

func sorted(ids ...string) []string {
	slices.Sort(ids)
	return ids
}

func TestPeerReviewsHiddenUntilYouSubmitYourOwn(t *testing.T) {
	f := newBlindFixture(t)
	f.review(f.appA, f.lead1, true)
	f.review(f.appA, f.lead2, false)

	list := func(nuid string) []string {
		t.Helper()
		out, err := f.s.list(f.as(nuid), &utils.ApplicationScopedInput{ID: f.appA})
		if err != nil {
			t.Fatal(err)
		}
		return reviewers(out.Body, f.appA)
	}
	if got := list(f.lead2); !slices.Equal(got, []string{f.lead2}) {
		t.Fatalf("lead with a draft review sees %v, want only their own", got)
	}
	if got, want := list(f.lead1), sorted(f.lead1, f.lead2); !slices.Equal(got, want) {
		t.Fatalf("lead who submitted sees %v, want %v", got, want)
	}
	if got, want := list(f.chief), sorted(f.lead1, f.lead2); !slices.Equal(got, want) {
		t.Fatalf("chief sees %v, want %v", got, want)
	}

	f.exec("UPDATE written_reviews SET submitted_at = now() WHERE application_id = ? AND reviewer_nuid = ?", f.appA, f.lead2)
	if got, want := list(f.lead2), sorted(f.lead1, f.lead2); !slices.Equal(got, want) {
		t.Fatalf("after submitting, lead sees %v, want %v", got, want)
	}
}

func TestPeerReviewsUnlockPerApplication(t *testing.T) {
	f := newBlindFixture(t)
	f.review(f.appA, f.lead1, true)
	f.review(f.appA, f.lead2, true)
	f.review(f.appB, f.lead2, true)

	out, err := f.s.listBulk(f.as(f.lead1), &ListBulkInput{ApplicationIDs: f.appA + "," + f.appB})
	if err != nil {
		t.Fatal(err)
	}
	if got, want := reviewers(out.Body, f.appA), sorted(f.lead1, f.lead2); !slices.Equal(got, want) {
		t.Fatalf("submitted application: sees %v, want %v", got, want)
	}
	if got := reviewers(out.Body, f.appB); len(got) != 0 {
		t.Fatalf("unreviewed application: sees %v, want nothing", got)
	}
}

func TestChiefReleaseStillUnlocksWithoutSubmitting(t *testing.T) {
	f := newBlindFixture(t)
	f.review(f.appA, f.lead1, true)
	f.exec("INSERT INTO review_releases (cycle_id, role_id, review_kind, released_by) VALUES (?, ?, 'written', ?)", f.cycle, f.role, f.chief)

	out, err := f.s.list(f.as(f.lead2), &utils.ApplicationScopedInput{ID: f.appA})
	if err != nil {
		t.Fatal(err)
	}
	if got := reviewers(out.Body, f.appA); !slices.Equal(got, []string{f.lead1}) {
		t.Fatalf("released: sees %v, want %v", got, []string{f.lead1})
	}
}
