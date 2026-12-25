package answer

import (
	"encoding/json"
	"fmt"
	"net/url"
	"regexp"
	"slices"
	"strings"

	"github.com/danielgtaylor/huma/v2"

	"github.com/GenerateNU/apportal/backend/internal/models"
)

func validateAnswer(q models.Question, in AnswerInput) error {
	bad := func(format string, args ...any) error {
		return huma.Error422UnprocessableEntity(fmt.Sprintf("%q ", q.QuestionText) + fmt.Sprintf(format, args...))
	}
	if in.isEmpty() {
		if q.IsRequired {
			return bad("is required and can't be cleared")
		}
		return nil
	}

	hasText := in.AnswerText != nil && strings.TrimSpace(*in.AnswerText) != ""
	hasFile := in.AnswerFilePath != nil && strings.TrimSpace(*in.AnswerFilePath) != ""
	hasOptions := len(in.AnswerOptions) > 0 && string(in.AnswerOptions) != "null"

	switch q.QuestionType {
	case models.QuestionShortAnswer, models.QuestionLongAnswer, models.QuestionURL:
		if hasOptions || hasFile {
			return bad("takes a text answer only")
		}
		if q.QuestionType == models.QuestionURL {
			if msg := linkError(*in.AnswerText); msg != "" {
				return bad("%s", msg)
			}
		}
		if q.MaxWords != nil && q.TakesWordLimit() {
			if n := len(strings.Fields(*in.AnswerText)); n > *q.MaxWords {
				return bad("is %d words; keep it to %d or fewer", n, *q.MaxWords)
			}
		}
	case models.QuestionFile, models.QuestionURLOrFile:
		if hasOptions {
			return bad("takes a link or a file, not options")
		}
		if q.QuestionType == models.QuestionFile && hasText {
			return bad("takes a PDF upload, not a link")
		}
		if hasText && hasFile {
			return bad("takes a link or a file, not both")
		}
		if hasText {
			if msg := linkError(*in.AnswerText); msg != "" {
				return bad("%s", msg)
			}
		}
		if hasFile && (in.AnswerFileName == nil || strings.TrimSpace(*in.AnswerFileName) == "") {
			return bad("needs answer_file_name with the file")
		}
	case models.QuestionMultipleChoice, models.QuestionDropdown, models.QuestionCheckbox:
		if hasFile {
			return bad("takes options only")
		}
		var picked []string
		switch {
		case hasOptions && hasText:
			return bad("takes options or text, not both")
		case hasOptions:
			if err := json.Unmarshal(in.AnswerOptions, &picked); err != nil {
				return bad("needs answer_options as a list of options")
			}
		case q.QuestionType == models.QuestionCheckbox:
			return bad("takes answer_options")
		default:
			picked = []string{*in.AnswerText}
		}
		var allowed []string
		if err := json.Unmarshal(q.Options, &allowed); err != nil {
			return bad("has no options to pick from")
		}
		if q.QuestionType != models.QuestionCheckbox && len(picked) != 1 {
			return bad("takes exactly one option")
		}
		for i, p := range picked {
			if !slices.ContainsFunc(allowed, func(o string) bool { return matchesOption(p, o) }) {
				return bad("has no option %q", p)
			}
			if slices.Contains(picked[:i], p) {
				return bad("lists %q twice", p)
			}
		}
	default:
		return bad("can't be answered on an application")
	}
	return nil
}

var otherOption = regexp.MustCompile(`(?i)^other\b`)

func matchesOption(answer, option string) bool {
	if answer == option {
		return true
	}
	prefix := option + ": "
	return otherOption.MatchString(strings.TrimSpace(option)) && strings.HasPrefix(answer, prefix) && len(answer) > len(prefix)
}

var domainSuffix = regexp.MustCompile(`(?i)\.[a-z]{2,}$`)

func linkError(raw string) string {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || u.Scheme == "" || u.Host == "" {
		return "needs a full link, like https://github.com/you"
	}
	if u.Scheme != "http" && u.Scheme != "https" {
		return "needs a link starting with http:// or https://"
	}
	if !domainSuffix.MatchString(u.Hostname()) {
		return "needs a link with a domain, like github.com"
	}
	return ""
}
