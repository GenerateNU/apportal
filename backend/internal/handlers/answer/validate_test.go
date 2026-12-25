package answer

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/testutil"
)

func TestValidateAnswerPerQuestionType(t *testing.T) {
	str := func(s string) *string { return &s }
	limit := 3
	choices := json.RawMessage(`["Mon","Tue","Wed","Other (please specify)"]`)
	question := func(kind models.QuestionType, required bool) models.Question {
		return models.Question{QuestionText: "Q", QuestionType: kind, IsRequired: required, Options: choices, MaxWords: &limit}
	}
	text := func(s string) AnswerInput { return AnswerInput{AnswerText: str(s)} }
	opts := func(s string) AnswerInput { return AnswerInput{AnswerOptions: json.RawMessage(s)} }
	file := func(path, name string) AnswerInput {
		in := AnswerInput{AnswerFilePath: str(path)}
		if name != "" {
			in.AnswerFileName = str(name)
		}
		return in
	}

	cases := []struct {
		name string
		q    models.Question
		in   AnswerInput
		ok   bool
	}{
		{"short answer text", question(models.QuestionShortAnswer, true), text("hi there"), true},
		{"short answer over word limit", question(models.QuestionShortAnswer, true), text("one two three four"), false},
		{"long answer with options", question(models.QuestionLongAnswer, true), AnswerInput{AnswerText: str("x"), AnswerOptions: choices}, false},
		{"url ignores word limit", question(models.QuestionURL, true), text("https://github.com/" + strings.Repeat("a", 40)), true},
		{"url without scheme", question(models.QuestionURL, true), text("github.com/you"), false},
		{"url not http", question(models.QuestionURL, true), text("ftp://github.com"), false},
		{"url without domain", question(models.QuestionURL, true), text("https://localhost"), false},
		{"link or file bad link", question(models.QuestionURLOrFile, true), text("not a link"), false},
		{"url with file", question(models.QuestionURL, true), file("p", "r.pdf"), false},
		{"file upload", question(models.QuestionFile, true), file("p", "r.pdf"), true},
		{"file without name", question(models.QuestionFile, true), file("p", ""), false},
		{"file given a link", question(models.QuestionFile, true), text("https://x.com"), false},
		{"link or file as link", question(models.QuestionURLOrFile, true), text("https://x.com"), true},
		{"link or file as both", question(models.QuestionURLOrFile, true), AnswerInput{AnswerText: str("https://x.com"), AnswerFilePath: str("p"), AnswerFileName: str("r.pdf")}, false},
		{"checkbox several", question(models.QuestionCheckbox, true), opts(`["Mon","Wed"]`), true},
		{"checkbox unknown option", question(models.QuestionCheckbox, true), opts(`["Fri"]`), false},
		{"checkbox duplicate", question(models.QuestionCheckbox, true), opts(`["Mon","Mon"]`), false},
		{"checkbox not a list", question(models.QuestionCheckbox, true), opts(`"Mon"`), false},
		{"checkbox with text", question(models.QuestionCheckbox, true), AnswerInput{AnswerText: str("x"), AnswerOptions: json.RawMessage(`["Mon"]`)}, false},
		{"multiple choice one", question(models.QuestionMultipleChoice, true), opts(`["Tue"]`), true},
		{"multiple choice as text", question(models.QuestionMultipleChoice, true), text("Tue"), true},
		{"multiple choice unknown text", question(models.QuestionMultipleChoice, true), text("Fri"), false},
		{"multiple choice other with detail", question(models.QuestionMultipleChoice, true), text("Other (please specify): Thursdays"), true},
		{"multiple choice other without detail", question(models.QuestionMultipleChoice, true), text("Other (please specify): "), false},
		{"multiple choice text and options", question(models.QuestionMultipleChoice, true), AnswerInput{AnswerText: str("Tue"), AnswerOptions: json.RawMessage(`["Tue"]`)}, false},
		{"checkbox other with detail", question(models.QuestionCheckbox, true), opts(`["Mon","Other (please specify): Fri"]`), true},
		{"checkbox as text", question(models.QuestionCheckbox, true), text("Mon"), false},
		{"prefix on a normal option", question(models.QuestionCheckbox, true), opts(`["Mon: extra"]`), false},
		{"multiple choice two", question(models.QuestionMultipleChoice, true), opts(`["Mon","Tue"]`), false},
		{"dropdown one", question(models.QuestionDropdown, true), opts(`["Wed"]`), true},
		{"score is review-only", question(models.QuestionScore, true), text("5"), false},
		{"clear optional", question(models.QuestionCheckbox, false), opts(`[]`), true},
		{"clear required", question(models.QuestionShortAnswer, true), text("  "), false},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			err := validateAnswer(c.q, c.in)
			if c.ok {
				if err != nil {
					t.Fatalf("want valid, got %v", err)
				}
				return
			}
			testutil.WantStatus(t, err, http.StatusUnprocessableEntity)
		})
	}
}
