package applicationtemplate

import (
	"context"
	"testing"

	"github.com/google/uuid"

	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/testutil"
)

func TestOpenTemplatesCountRoleAndCycleWideQuestions(t *testing.T) {
	db := testutil.TestDB(t)
	exec := func(sql string, args ...any) {
		t.Helper()
		if err := db.Exec(sql, args...).Error; err != nil {
			t.Fatal(err)
		}
	}
	branch, cycle, eng, design, empty := uuid.NewString(), uuid.NewString(), uuid.NewString(), uuid.NewString(), uuid.NewString()
	exec("INSERT INTO branches (id, name) VALUES (?, ?)", branch, "test-"+branch)
	exec("INSERT INTO cycles (id, branch_id, name, status, application_type) VALUES (?, ?, 'Test', 'open', 'member')", cycle, branch)
	exec("INSERT INTO roles (id, cycle_id, name) VALUES (?, ?, 'Engineer'), (?, ?, 'Designer'), (?, ?, 'Empty')", eng, cycle, design, cycle, empty, cycle)
	exec(`INSERT INTO questions (cycle_id, role_id, question_text) VALUES
		(?, NULL, 'Everyone'), (?, ?, 'Eng 1'), (?, ?, 'Eng 2'), (?, ?, 'Design 1')`,
		cycle, cycle, eng, cycle, eng, cycle, design)

	templates := []models.ApplicationTemplate{{CycleID: cycle, RoleID: eng}, {CycleID: cycle, RoleID: design}, {CycleID: cycle, RoleID: empty}}
	if err := NewApplicationTemplateDB(db).fillQuestionCounts(context.Background(), templates); err != nil {
		t.Fatal(err)
	}
	for i, want := range []int{3, 2, 1} {
		if got := templates[i].QuestionCount; got == nil || *got != want {
			t.Errorf("template %d: question count %v, want %d", i, got, want)
		}
	}
}
