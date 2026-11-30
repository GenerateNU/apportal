package application

import (
	"encoding/json"
	"strings"

	"github.com/danielgtaylor/huma/v2"
	"github.com/google/uuid"
	"gorm.io/gorm"

	"github.com/GenerateNU/apportal/backend/internal/utils"
)

const maxInterviewAnswerFilters = 25

type InterviewAnswerFilterInput struct {
	QuestionID string          `json:"question_id"`
	Values     json.RawMessage `json:"values,omitempty"`
	Min        *int            `json:"min,omitempty"`
	Max        *int            `json:"max,omitempty"`
}

type InterviewAnswerFilter struct {
	QuestionID string
	Values     []string
	Min, Max   *int
}

func parseInterviewAnswerFilters(raw string) ([]InterviewAnswerFilter, error) {
	if strings.TrimSpace(raw) == "" {
		return nil, nil
	}
	var in []InterviewAnswerFilterInput
	if err := json.Unmarshal([]byte(raw), &in); err != nil {
		return nil, huma.Error422UnprocessableEntity("interview_answer_filters must be a JSON array of filters")
	}
	if len(in) > maxInterviewAnswerFilters {
		return nil, huma.Error422UnprocessableEntity("too many interview_answer_filters")
	}
	out := make([]InterviewAnswerFilter, 0, len(in))
	for _, f := range in {
		if uuid.Validate(f.QuestionID) != nil {
			return nil, huma.Error422UnprocessableEntity("each interview answer filter needs a valid question_id")
		}
		if f.Min != nil && f.Max != nil && *f.Min > *f.Max {
			return nil, huma.Error422UnprocessableEntity("an interview answer filter's min can't be above its max")
		}
		values, err := decodeFilterValues(f.Values)
		if err != nil {
			return nil, huma.Error422UnprocessableEntity("interview_answer_filters values must be a string or an array of strings")
		}
		if len(values) == 0 && f.Min == nil && f.Max == nil {
			continue
		}
		out = append(out, InterviewAnswerFilter{QuestionID: f.QuestionID, Values: values, Min: f.Min, Max: f.Max})
	}
	return out, nil
}

func applyInterviewAnswerFilter(db, q *gorm.DB, f InterviewAnswerFilter) *gorm.DB {
	match := db.Table("interview_answers ans").Select("1").
		Joins("JOIN interviews i ON i.id = ans.interview_id").
		Joins("JOIN interview_questions iq ON iq.id = ans.question_id").
		Where("i.application_id = a.id AND ans.question_id = ?", f.QuestionID)
	if len(f.Values) > 0 {
		clauses := make([]string, 0, len(f.Values))
		args := make([]any, 0, len(f.Values)*6)
		for _, v := range f.Values {
			other := utils.EscapeLike(v) + ": %"
			clauses = append(clauses, `(iq.question_type = 'checkbox' AND EXISTS (SELECT 1 FROM jsonb_array_elements_text(ans.answer_options) o WHERE o = ? OR o LIKE ? ESCAPE '\'))
				OR (iq.question_type IN ('dropdown', 'multiple_choice') AND (ans.answer_text = ? OR ans.answer_text LIKE ? ESCAPE '\'))
				OR (iq.question_type = 'score' AND ans.score::text = ?)
				OR (iq.question_type IN ('short_answer', 'long_answer', 'url') AND ans.answer_text ILIKE ? ESCAPE '\')`)
			args = append(args, v, other, v, other, v, "%"+utils.EscapeLike(v)+"%")
		}
		match = match.Where("("+strings.Join(clauses, " OR ")+")", args...)
	}
	if f.Min != nil {
		match = match.Where("ans.score >= ?", *f.Min)
	}
	if f.Max != nil {
		match = match.Where("ans.score <= ?", *f.Max)
	}
	return q.Where("EXISTS (?)", match)
}
