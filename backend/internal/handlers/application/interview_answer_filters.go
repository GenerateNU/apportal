package application

import (
	"context"
	"encoding/json"
	"strconv"
	"strings"

	"github.com/danielgtaylor/huma/v2"
	"github.com/google/uuid"
	"gorm.io/gorm"

	"github.com/GenerateNU/apportal/backend/internal/models"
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
	Type       models.QuestionType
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

func (a *ApplicationDB) ResolveInterviewAnswerFilters(ctx context.Context, cycleID string, filters []InterviewAnswerFilter) error {
	if len(filters) == 0 {
		return nil
	}
	if cycleID == "" {
		return huma.Error422UnprocessableEntity("interview_answer_filters need a cycle_id")
	}
	ids := make([]string, len(filters))
	for i, f := range filters {
		ids[i] = f.QuestionID
	}
	var rows []struct {
		ID           string
		QuestionType models.QuestionType
	}
	if err := a.db.WithContext(ctx).Table("interview_questions").Select("id, question_type").Where("id IN ? AND cycle_id = ?", ids, cycleID).Scan(&rows).Error; err != nil {
		return err
	}
	types := make(map[string]models.QuestionType, len(rows))
	for _, r := range rows {
		types[r.ID] = r.QuestionType
	}
	for i := range filters {
		t, ok := types[filters[i].QuestionID]
		if !ok {
			return huma.Error422UnprocessableEntity("interview_answer_filters names a question that isn't on this cycle's interview form")
		}
		filters[i].Type = t
	}
	return nil
}

func applyInterviewAnswerFilter(db, q *gorm.DB, f InterviewAnswerFilter) *gorm.DB {
	match := db.Table("interviews i").Select("1").
		Joins("JOIN interview_answers ans ON ans.interview_id = i.id AND ans.question_id = ?", f.QuestionID).
		Where("i.application_id = a.id")
	if len(f.Values) > 0 {
		clauses := make([]string, 0, len(f.Values))
		args := make([]any, 0, len(f.Values)*2)
		for _, v := range f.Values {
			switch f.Type {
			case models.QuestionCheckbox:
				clauses = append(clauses, `EXISTS (SELECT 1 FROM jsonb_array_elements_text(ans.answer_options) o WHERE o = ? OR o LIKE ? ESCAPE '\')`)
				args = append(args, v, utils.EscapeLike(v)+": %")
			case models.QuestionDropdown, models.QuestionMultipleChoice:
				clauses = append(clauses, `ans.answer_text = ? OR ans.answer_text LIKE ? ESCAPE '\'`)
				args = append(args, v, utils.EscapeLike(v)+": %")
			case models.QuestionScore:
				n, err := strconv.Atoi(strings.TrimSpace(v))
				if err != nil {
					clauses = append(clauses, "false")
					continue
				}
				clauses = append(clauses, "ans.score = ?")
				args = append(args, n)
			default:
				clauses = append(clauses, `ans.answer_text ILIKE ? ESCAPE '\'`)
				args = append(args, "%"+utils.EscapeLike(v)+"%")
			}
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
