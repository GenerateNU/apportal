package application

import (
	"context"
	"encoding/json"
	"slices"
	"strings"

	"github.com/danielgtaylor/huma/v2"
	"gorm.io/gorm"

	"github.com/GenerateNU/apportal/backend/internal/utils"
)

const maxScoreFilters = 20

type ScoreFilterInput struct {
	SectionIDs []string `json:"section_ids,omitempty"`
	Min        *float64 `json:"min,omitempty"`
	Max        *float64 `json:"max,omitempty"`
	Average    bool     `json:"average,omitempty"`
}

type ScoreFilter struct {
	SectionIDs  []string
	QuestionIDs []string
	Min, Max    *float64
	Average     bool
}

func parseScoreFilters(raw string) ([]ScoreFilter, error) {
	if strings.TrimSpace(raw) == "" {
		return nil, nil
	}
	var in []ScoreFilterInput
	if err := json.Unmarshal([]byte(raw), &in); err != nil {
		return nil, huma.Error422UnprocessableEntity("score_filters must be a JSON array of filters")
	}
	if len(in) > maxScoreFilters {
		return nil, huma.Error422UnprocessableEntity("too many score_filters")
	}
	out := make([]ScoreFilter, 0, len(in))
	for _, f := range in {
		if f.Min == nil && f.Max == nil {
			return nil, huma.Error422UnprocessableEntity("each score filter needs a min or a max")
		}
		if f.Min != nil && f.Max != nil && *f.Min > *f.Max {
			return nil, huma.Error422UnprocessableEntity("a score filter's min can't be above its max")
		}
		ids, err := utils.UUIDList("section_ids", f.SectionIDs)
		if err != nil {
			return nil, err
		}
		out = append(out, ScoreFilter{SectionIDs: ids, Min: f.Min, Max: f.Max, Average: f.Average})
	}
	return out, nil
}

func (a *ApplicationDB) ResolveScoreFilters(ctx context.Context, cycleID string, filters []ScoreFilter) error {
	if len(filters) == 0 {
		return nil
	}
	if cycleID == "" {
		return huma.Error422UnprocessableEntity("score_filters need a cycle_id")
	}
	var rows []struct {
		ID        string
		SectionID *string
	}
	err := a.db.WithContext(ctx).Table("interview_questions").Select("id, section_id").
		Where("cycle_id = ? AND question_type = 'score' AND ranked", cycleID).Scan(&rows).Error
	if err != nil {
		return err
	}
	for i := range filters {
		ids := []string{}
		for _, r := range rows {
			if len(filters[i].SectionIDs) == 0 || (r.SectionID != nil && slices.Contains(filters[i].SectionIDs, *r.SectionID)) {
				ids = append(ids, r.ID)
			}
		}
		filters[i].QuestionIDs = ids
	}
	return nil
}

func applyScoreFilter(db, q *gorm.DB, f ScoreFilter) *gorm.DB {
	if len(f.QuestionIDs) == 0 {
		return q.Where("false")
	}
	measure := "SUM(ans.score)"
	if f.Average {
		measure = "AVG(ans.score)"
	}
	total := db.Table("interviews i").Select(measure).
		Joins("JOIN interview_answers ans ON ans.interview_id = i.id AND ans.question_id IN ?", f.QuestionIDs).
		Where("i.application_id = a.id")
	if f.Min != nil {
		q = q.Where("(?) >= ?", total, *f.Min)
	}
	if f.Max != nil {
		q = q.Where("(?) <= ?", total, *f.Max)
	}
	return q
}
