package candidateview

import (
	"encoding/json"
	"slices"
	"strings"

	"github.com/danielgtaylor/huma/v2"

	"github.com/GenerateNU/apportal/backend/internal/handlers/application"
)

type Layout string

const (
	LayoutTable  Layout = "table"
	LayoutKanban Layout = "kanban"
)

type Config struct {
	Layout                 Layout                                   `json:"layout" enum:"table,kanban"`
	GroupBy                string                                   `json:"group_by,omitempty" doc:"Kanban only: one of columns; each value is a lane"`
	Columns                []string                                 `json:"columns,omitempty" maxItems:"20" doc:"Column keys as GET /cycles/{id}/applications takes them, e.g. score_avg:<section id>, rating"`
	Sort                   string                                   `json:"sort,omitempty" doc:"e.g. score_avg:total:desc"`
	ScoreFilters           []application.ScoreFilterInput           `json:"score_filters,omitempty"`
	InterviewAnswerFilters []application.InterviewAnswerFilterInput `json:"interview_answer_filters,omitempty"`
	AnswerFilters          []application.AnswerFilterInput          `json:"answer_filters,omitempty"`
	RatingFilters          []string                                 `json:"rating_filters,omitempty"`
	TagIDs                 []string                                 `json:"tag_ids,omitempty"`
	Stages                 []string                                 `json:"stages,omitempty"`
	Returner               *bool                                    `json:"returner,omitempty"`
}

func (c Config) checkShape() error {
	for _, col := range c.Columns {
		if strings.Contains(col, ",") {
			return huma.Error422UnprocessableEntity("a column key can't contain a comma")
		}
	}
	switch c.Layout {
	case LayoutKanban:
		if c.GroupBy == "" {
			return huma.Error422UnprocessableEntity("a kanban view needs group_by")
		}
		if !slices.Contains(c.Columns, c.GroupBy) {
			return huma.Error422UnprocessableEntity("group_by must be one of the view's columns")
		}
	case LayoutTable:
		if c.GroupBy != "" {
			return huma.Error422UnprocessableEntity("only a kanban view takes group_by")
		}
	default:
		return huma.Error422UnprocessableEntity("layout must be table or kanban")
	}
	return nil
}

func (c Config) checkColumns(options []application.ColumnOption) error {
	byKey := make(map[string]application.ColumnOption, len(options))
	for _, o := range options {
		byKey[o.Key] = o
	}
	for _, col := range c.Columns {
		if _, ok := byKey[col]; !ok {
			return huma.Error422UnprocessableEntity(col + " isn't a column of this position")
		}
	}
	if sort := sortColumn(c.Sort); sort != "" && sort != "name" && sort != "submitted_at" {
		if _, ok := byKey[sort]; !ok {
			return huma.Error422UnprocessableEntity("sort " + sort + " isn't a column of this position")
		}
	}
	if c.GroupBy != "" && !byKey[c.GroupBy].Groupable {
		return huma.Error422UnprocessableEntity(c.GroupBy + " can't group a kanban view")
	}
	return nil
}

func sortColumn(sort string) string {
	sort = strings.TrimSpace(sort)
	if i := strings.LastIndex(sort, ":"); i >= 0 && (sort[i+1:] == "asc" || sort[i+1:] == "desc") {
		return sort[:i]
	}
	return sort
}

func (c Config) listQuery() (application.CycleListQuery, error) {
	q := application.CycleListQuery{
		Columns: strings.Join(c.Columns, ","),
		Sort:    c.Sort,
	}
	q.RatingFilters = strings.Join(c.RatingFilters, ",")
	q.TagIDs = strings.Join(c.TagIDs, ",")
	q.Stages = strings.Join(c.Stages, ",")
	if c.Returner != nil {
		q.Returner = "false"
		if *c.Returner {
			q.Returner = "true"
		}
	}
	var err error
	if q.ScoreFilters, err = jsonParam(c.ScoreFilters); err != nil {
		return q, err
	}
	if q.InterviewAnswerFilters, err = jsonParam(c.InterviewAnswerFilters); err != nil {
		return q, err
	}
	if q.AnswerFilters, err = jsonParam(c.AnswerFilters); err != nil {
		return q, err
	}
	return q, nil
}

func jsonParam[T any](v []T) (string, error) {
	if len(v) == 0 {
		return "", nil
	}
	b, err := json.Marshal(v)
	return string(b), err
}
