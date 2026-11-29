package interviewform

import (
	"context"
	"testing"

	"github.com/google/uuid"
	"gorm.io/gorm"

	"github.com/GenerateNU/apportal/backend/internal/handlers/role"
	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/testutil"
)

type fixture struct {
	db           *gorm.DB
	store        *InterviewFormDB
	cycle, role  string
	section      models.InterviewSection
	inSection    models.InterviewQuestion
	outOfSection models.InterviewQuestion
}

func newFixture(t *testing.T) fixture {
	t.Helper()
	db := testutil.TestDB(t)
	exec := func(sql string, args ...any) {
		t.Helper()
		if err := db.Exec(sql, args...).Error; err != nil {
			t.Fatal(err)
		}
	}
	branch, cycle, roleID := uuid.NewString(), uuid.NewString(), uuid.NewString()
	exec("INSERT INTO branches (id, name) VALUES (?, ?)", branch, "test-"+branch)
	exec("INSERT INTO cycles (id, branch_id, name, status, application_type) VALUES (?, ?, 'Test', 'draft', 'member')", cycle, branch)
	exec("INSERT INTO roles (id, cycle_id, name) VALUES (?, ?, 'Engineer')", roleID, cycle)

	ctx := context.Background()
	f := fixture{db: db, store: NewInterviewFormDB(db), cycle: cycle, role: roleID}
	f.section = models.InterviewSection{CycleID: cycle, RoleID: roleID, Name: "Technical"}
	if err := f.store.CreateSection(ctx, &f.section); err != nil {
		t.Fatal(err)
	}
	lo, hi := 1, 5
	f.inSection = models.InterviewQuestion{CycleID: cycle, RoleID: roleID, SectionID: &f.section.ID, QuestionText: "Problem solving",
		QuestionType: models.QuestionScore, IsRequired: true, ScoreMin: &lo, ScoreMax: &hi, Ranked: true}
	f.outOfSection = models.InterviewQuestion{CycleID: cycle, RoleID: roleID, QuestionText: "Anything else?",
		QuestionType: models.QuestionLongAnswer, DisplayOrder: 1}
	for _, q := range []*models.InterviewQuestion{&f.inSection, &f.outOfSection} {
		if err := f.store.CreateQuestion(ctx, q); err != nil {
			t.Fatal(err)
		}
	}
	return f
}

func TestGetFormNarrowsToRole(t *testing.T) {
	f := newFixture(t)
	other := uuid.NewString()
	if err := f.db.Exec("INSERT INTO roles (id, cycle_id, name) VALUES (?, ?, 'Designer')", other, f.cycle).Error; err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()

	form, err := f.store.GetForm(ctx, f.cycle, &other)
	if err != nil {
		t.Fatal(err)
	}
	if len(form.Sections) != 0 || len(form.Questions) != 0 {
		t.Fatalf("other role's form = %+v, want empty", form)
	}

	form, err = f.store.GetForm(ctx, f.cycle, &f.role)
	if err != nil {
		t.Fatal(err)
	}
	if len(form.Sections) != 1 || len(form.Questions) != 2 || form.Questions[0].ID != f.inSection.ID {
		t.Fatalf("form = %+v, want 1 section and both questions in order", form)
	}
}

func TestDeleteSectionMovesQuestionsOut(t *testing.T) {
	f := newFixture(t)
	ctx := context.Background()
	if err := f.store.DeleteSection(ctx, f.section.ID, false); err != nil {
		t.Fatal(err)
	}
	q, err := f.store.GetQuestion(ctx, f.inSection.ID)
	if err != nil {
		t.Fatal(err)
	}
	if q.SectionID != nil {
		t.Fatalf("section_id = %v, want nil", *q.SectionID)
	}
}

func TestDeleteSectionWithQuestions(t *testing.T) {
	f := newFixture(t)
	ctx := context.Background()
	if err := f.store.DeleteSection(ctx, f.section.ID, true); err != nil {
		t.Fatal(err)
	}
	form, err := f.store.GetForm(ctx, f.cycle, &f.role)
	if err != nil {
		t.Fatal(err)
	}
	if len(form.Sections) != 0 || len(form.Questions) != 1 || form.Questions[0].ID != f.outOfSection.ID {
		t.Fatalf("form = %+v, want only the question outside the section", form)
	}
}

func TestUpdateQuestionClearsSectionAndScale(t *testing.T) {
	f := newFixture(t)
	ctx := context.Background()
	longAnswer := models.QuestionLongAnswer
	q, err := f.store.UpdateQuestion(ctx, f.inSection.ID, InterviewQuestionUpdate{ClearSection: true, QuestionType: &longAnswer, SetScale: true})
	if err != nil {
		t.Fatal(err)
	}
	if q.SectionID != nil || q.ScoreMin != nil || q.ScoreMax != nil || q.QuestionType != longAnswer {
		t.Fatalf("question = %+v, want no section, no scale, long answer", q)
	}
}

func TestDeleteRoleRemovesInterviewForm(t *testing.T) {
	f := newFixture(t)
	ctx := context.Background()
	if err := role.NewRoleDB(f.db).DeleteRole(ctx, f.role); err != nil {
		t.Fatal(err)
	}
	form, err := f.store.GetForm(ctx, f.cycle, nil)
	if err != nil {
		t.Fatal(err)
	}
	if len(form.Sections) != 0 || len(form.Questions) != 0 {
		t.Fatalf("form = %+v, want empty after deleting the role", form)
	}
}
