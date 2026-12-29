package interview

import (
	"context"
	"testing"

	"gorm.io/gorm"

	"github.com/GenerateNU/apportal/backend/internal/models"
)

func TestRequestedMarksAndClears(t *testing.T) {
	f := newAnswerFixture(t)
	requested := func(v *bool) *models.InterviewDetail {
		t.Helper()
		_, err := f.store.SaveInterview(context.Background(), InterviewUpsert{
			ApplicationID: f.app, InterviewerNUID: f.first, Requested: v,
		}, func(*gorm.DB, *models.Interview) error { return nil }, func(*gorm.DB) error { return nil })
		if err != nil {
			t.Fatal(err)
		}
		list, err := f.store.ListInterviewDetails(context.Background(), []string{f.app})
		if err != nil || len(list) != 1 {
			t.Fatalf("list: %v, %d", err, len(list))
		}
		return &list[0]
	}

	first := requested(ptr(true)).RequestedAt
	if first == nil {
		t.Fatal("requested_at not set")
	}
	if again := requested(ptr(true)).RequestedAt; again == nil || !again.Equal(*first) {
		t.Fatalf("marking again moved requested_at: %v -> %v", first, again)
	}
	if kept := requested(nil).RequestedAt; kept == nil {
		t.Fatal("an unrelated save cleared requested_at")
	}
	if cleared := requested(ptr(false)).RequestedAt; cleared != nil {
		t.Fatalf("requested_at not cleared: %v", cleared)
	}
}
