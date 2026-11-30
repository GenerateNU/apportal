package application

import (
	"encoding/json"
	"strings"

	"github.com/danielgtaylor/huma/v2"
	"gorm.io/gorm"

	"github.com/GenerateNU/apportal/backend/internal/utils"
)

const maxScoreFilters = 20

type ScoreFilterInput struct {
	SectionIDs []string `json:"section_ids,omitempty"`
	Min        *int     `json:"min,omitempty"`
	Max        *int     `json:"max,omitempty"`
}

type ScoreFilter struct {
	SectionIDs []string
	Min, Max   *int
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
		out = append(out, ScoreFilter{SectionIDs: ids, Min: f.Min, Max: f.Max})
	}
	return out, nil
}

// An application without any counted score never matches, whatever the bounds.
func applyScoreFilter(db, q *gorm.DB, f ScoreFilter, cycleID string) *gorm.DB {
	totals := db.Table("interview_questions iq").Select("i.application_id").
		Joins("JOIN interview_answers ans ON ans.question_id = iq.id").
		Joins("JOIN interviews i ON i.id = ans.interview_id").
		Where("iq.question_type = 'score' AND iq.ranked AND ans.score IS NOT NULL").
		Group("i.application_id")
	if len(f.SectionIDs) > 0 {
		totals = totals.Where("iq.section_id IN ?", f.SectionIDs)
	}
	if cycleID != "" {
		totals = totals.Where("iq.cycle_id = ?", cycleID)
	}
	if f.Min != nil {
		totals = totals.Having("SUM(ans.score) >= ?", *f.Min)
	}
	if f.Max != nil {
		totals = totals.Having("SUM(ans.score) <= ?", *f.Max)
	}
	return q.Where("a.id IN (?)", totals)
}
