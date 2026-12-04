package application

import (
	"context"

	"github.com/GenerateNU/apportal/backend/internal/models"
)

type ColumnOption struct {
	Key          string              `json:"key" doc:"What to put in columns, sort or group_by"`
	Kind         ColumnKind          `json:"kind" enum:"rating,teams_count,score_avg,score_total,interview_answer,answer,team_rank"`
	Label        string              `json:"label" doc:"The section, question or team name"`
	Section      string              `json:"section,omitempty" doc:"Interview answers only: the section the question sits in"`
	QuestionType models.QuestionType `json:"question_type,omitempty"`
	Groupable    bool                `json:"groupable" doc:"Whether a kanban view can use it as group_by"`
}

func groupable(t models.QuestionType) bool {
	return t == models.QuestionMultipleChoice || t == models.QuestionDropdown || t == models.QuestionScore
}

func (a *ApplicationDB) ColumnOptions(ctx context.Context, cycleID, roleID string) ([]ColumnOption, error) {
	db := a.db.WithContext(ctx)
	out := []ColumnOption{
		{Key: string(ColumnRating), Kind: ColumnRating, Label: "Rating", Groupable: true},
		{Key: string(ColumnTeamsCount), Kind: ColumnTeamsCount, Label: "Teams interested", Groupable: true},
		{Key: string(ColumnScoreAvg) + ":total", Kind: ColumnScoreAvg, Label: "Whole form"},
		{Key: string(ColumnScoreTotal) + ":total", Kind: ColumnScoreTotal, Label: "Whole form"},
	}

	var sections []struct{ ID, Name string }
	if err := db.Table("interview_sections").Select("id, name").
		Where("cycle_id = ? AND role_id = ?", cycleID, roleID).
		Order("display_order").Order("name").Scan(&sections).Error; err != nil {
		return nil, err
	}
	for _, s := range sections {
		out = append(out,
			ColumnOption{Key: string(ColumnScoreAvg) + ":" + s.ID, Kind: ColumnScoreAvg, Label: s.Name},
			ColumnOption{Key: string(ColumnScoreTotal) + ":" + s.ID, Kind: ColumnScoreTotal, Label: s.Name},
		)
	}

	var interviewQs []struct {
		ID, QuestionText string
		QuestionType     models.QuestionType
		Section          *string
	}
	if err := db.Table("interview_questions q").Select("q.id, q.question_text, q.question_type, s.name AS section").
		Joins("LEFT JOIN interview_sections s ON s.id = q.section_id").
		Where("q.cycle_id = ? AND q.role_id = ?", cycleID, roleID).
		Order("s.display_order NULLS LAST").Order("q.display_order").Order("q.id").Scan(&interviewQs).Error; err != nil {
		return nil, err
	}
	for _, q := range interviewQs {
		o := ColumnOption{Key: string(ColumnInterviewAnswer) + ":" + q.ID, Kind: ColumnInterviewAnswer, Label: q.QuestionText,
			QuestionType: q.QuestionType, Groupable: groupable(q.QuestionType)}
		if q.Section != nil {
			o.Section = *q.Section
		}
		out = append(out, o)
	}

	var appQs []struct {
		ID, QuestionText string
		QuestionType     models.QuestionType
	}
	if err := db.Table("questions").Select("id, question_text, question_type").
		Where("cycle_id = ? AND (role_id = ? OR role_id IS NULL)", cycleID, roleID).
		Order("display_order").Order("created_at").Scan(&appQs).Error; err != nil {
		return nil, err
	}
	for _, q := range appQs {
		out = append(out, ColumnOption{Key: string(ColumnAnswer) + ":" + q.ID, Kind: ColumnAnswer, Label: q.QuestionText,
			QuestionType: q.QuestionType, Groupable: groupable(q.QuestionType)})
	}

	var lists []struct{ ID, Name string }
	if err := db.Table("preference_lists").Select("id, name").Where("cycle_id = ?", cycleID).
		Order("name").Scan(&lists).Error; err != nil {
		return nil, err
	}
	for _, l := range lists {
		out = append(out, ColumnOption{Key: string(ColumnTeamRank) + ":" + l.ID, Kind: ColumnTeamRank, Label: l.Name})
	}
	return out, nil
}
