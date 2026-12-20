package answer

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"testing"

	"github.com/danielgtaylor/huma/v2"

	"github.com/GenerateNU/apportal/backend/internal/middleware"
	"github.com/GenerateNU/apportal/backend/internal/testutil"
	"github.com/GenerateNU/apportal/backend/internal/utils"
)

// Ownership and stage checks need a real database (they fetch the
// application first) and are covered by integration/manual testing instead —
// see applications_test.go's header comment for the same convention. This
// only covers the one rejection that returns before the handler touches its
//

func TestAnswersUpsertRequiresActor(t *testing.T) {
	s := &answerService{}
	in := &UpsertAnswersInput{ID: "app-1"}
	in.Body.Answers = []struct {
		QuestionID     string          `json:"question_id"`
		AnswerText     *string         `json:"answer_text,omitempty"`
		AnswerOptions  json.RawMessage `json:"answer_options,omitempty"`
		AnswerFilePath *string         `json:"answer_file_path,omitempty"`
		AnswerFileName *string         `json:"answer_file_name,omitempty"`
	}{{QuestionID: "q-1"}}

	_, err := s.upsert(context.Background(), in)
	var se huma.StatusError
	if !errors.As(err, &se) || se.GetStatus() != http.StatusUnauthorized {
		t.Fatalf("got %v, want 401", err)
	}
}

func TestAnswersBulkRequiresReviewer(t *testing.T) {
	s := &answerService{}
	in := &ListAnswersBulkInput{ApplicationIDs: "app-1,app-2"}

	_, err := s.listBulk(context.Background(), in)
	var se huma.StatusError
	if !errors.As(err, &se) || se.GetStatus() != http.StatusUnauthorized {
		t.Fatalf("got %v, want 401", err)
	}
}

// Parsing runs before the database is touched, so the empty and over-limit cases
// are reachable without a database.
func TestAnswersBulkParsesIDs(t *testing.T) {
	s := &answerService{}
	lead := middleware.Actor{NUID: "l1"}

	// Blank entries are dropped, and an empty list short-circuits to no rows
	// rather than querying for none.
	out, err := s.listBulk(testutil.WithActor(lead), &ListAnswersBulkInput{ApplicationIDs: " , ,"})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if len(out.Body) != 0 {
		t.Fatalf("got %d answers, want 0", len(out.Body))
	}

	ids := make([]string, utils.MaxBulkApplications+1)
	for i := range ids {
		ids[i] = "app"
	}
	_, err = s.listBulk(testutil.WithActor(lead), &ListAnswersBulkInput{
		ApplicationIDs: strings.Join(ids, ","),
	})
	var se huma.StatusError
	if !errors.As(err, &se) || se.GetStatus() != http.StatusUnprocessableEntity {
		t.Fatalf("got %v, want 422", err)
	}
}

func TestAnswersListRequiresActor(t *testing.T) {
	_, err := (&answerService{}).list(context.Background(), &ListAnswersInput{ID: "app-1"})
	testutil.WantStatus(t, err, http.StatusUnauthorized)
}

func TestAnswerTagsRequiresActor(t *testing.T) {
	_, err := (&answerService{}).listTags(context.Background(), &ListAnswersBulkInput{ApplicationIDs: "app-1"})
	var se huma.StatusError
	if !errors.As(err, &se) || se.GetStatus() != http.StatusUnauthorized {
		t.Fatalf("got %v, want 401", err)
	}
}

func TestTagValue(t *testing.T) {
	text := "  she/her "
	blank := " "
	cases := []struct {
		text *string
		opts string
		want string
	}{
		{&text, "", "she/her"},
		{&blank, `["Spring 2027"]`, "Spring 2027"},
		{nil, `["a","b"]`, "a, b"},
		{nil, `"Fall 2026"`, "Fall 2026"},
		{nil, "", ""},
	}
	for _, c := range cases {
		if got := tagValue(c.text, json.RawMessage(c.opts)); got != c.want {
			t.Errorf("tagValue(%v, %s) = %q, want %q", c.text, c.opts, got, c.want)
		}
	}
}
