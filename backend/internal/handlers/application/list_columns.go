package application

import (
	"context"
	"encoding/json"
	"slices"
	"strings"

	"github.com/danielgtaylor/huma/v2"
	"github.com/google/uuid"
	"gorm.io/gorm"

	"github.com/GenerateNU/apportal/backend/internal/access"
	"github.com/GenerateNU/apportal/backend/internal/models"
)

const maxListColumns = 20

type ColumnKind string

const (
	ColumnRating          ColumnKind = "rating"
	ColumnTeamsCount      ColumnKind = "teams_count"
	ColumnScoreAvg        ColumnKind = "score_avg"
	ColumnScoreTotal      ColumnKind = "score_total"
	ColumnInterviewAnswer ColumnKind = "interview_answer"
	ColumnAnswer          ColumnKind = "answer"
	ColumnTeamRank        ColumnKind = "team_rank"
	ColumnName            ColumnKind = "name"
	ColumnSubmittedAt     ColumnKind = "submitted_at"
)

type ListColumn struct {
	Key         string
	Kind        ColumnKind
	Ref         string
	QuestionIDs []string
	Type        models.QuestionType
}

type ListSort struct {
	Column ListColumn
	Desc   bool
}

var refKinds = map[ColumnKind]bool{
	ColumnScoreAvg: true, ColumnScoreTotal: true, ColumnInterviewAnswer: true, ColumnAnswer: true, ColumnTeamRank: true,
}

func parseColumn(raw string, sortable bool) (ListColumn, error) {
	raw = strings.TrimSpace(raw)
	kind, ref, _ := strings.Cut(raw, ":")
	c := ListColumn{Key: raw, Kind: ColumnKind(kind), Ref: ref}
	switch c.Kind {
	case ColumnRating, ColumnTeamsCount:
	case ColumnName, ColumnSubmittedAt:
		if !sortable {
			return c, huma.Error422UnprocessableEntity("columns can't include " + kind + "; it's always on the row")
		}
	case ColumnScoreAvg, ColumnScoreTotal:
		if ref != "total" && uuid.Validate(ref) != nil {
			return c, huma.Error422UnprocessableEntity("score columns take a section id or total, e.g. score_avg:total")
		}
	case ColumnInterviewAnswer, ColumnAnswer, ColumnTeamRank:
		if uuid.Validate(ref) != nil {
			return c, huma.Error422UnprocessableEntity(kind + " columns take an id, e.g. " + kind + ":<id>")
		}
	default:
		return c, huma.Error422UnprocessableEntity("unknown column " + raw)
	}
	if !refKinds[c.Kind] && ref != "" {
		return c, huma.Error422UnprocessableEntity(kind + " doesn't take an id")
	}
	return c, nil
}

func parseColumns(raw string) ([]ListColumn, error) {
	if strings.TrimSpace(raw) == "" {
		return nil, nil
	}
	parts := strings.Split(raw, ",")
	if len(parts) > maxListColumns {
		return nil, huma.Error422UnprocessableEntity("too many columns")
	}
	out := make([]ListColumn, 0, len(parts))
	seen := map[string]bool{}
	for _, p := range parts {
		c, err := parseColumn(p, false)
		if err != nil {
			return nil, err
		}
		if !seen[c.Key] {
			seen[c.Key] = true
			out = append(out, c)
		}
	}
	return out, nil
}

func parseSort(raw string) (*ListSort, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return nil, nil
	}
	s := &ListSort{Desc: true}
	if i := strings.LastIndex(raw, ":"); i >= 0 && (raw[i+1:] == "asc" || raw[i+1:] == "desc") {
		s.Desc = raw[i+1:] == "desc"
		raw = raw[:i]
	}
	c, err := parseColumn(raw, true)
	if err != nil {
		return nil, err
	}
	s.Column = c
	return s, nil
}

func (a *ApplicationDB) ResolveColumns(ctx context.Context, cycleID string, cols []*ListColumn) error {
	db := a.db.WithContext(ctx)
	ids := func(kinds ...ColumnKind) []string {
		out := []string{}
		for _, c := range cols {
			if slices.Contains(kinds, c.Kind) && c.Ref != "total" {
				out = append(out, c.Ref)
			}
		}
		return out
	}
	known := func(table string, refs []string) (map[string]models.QuestionType, error) {
		found := map[string]models.QuestionType{}
		if len(refs) == 0 {
			return found, nil
		}
		var rows []struct {
			ID           string
			QuestionType models.QuestionType
		}
		sel := "id, NULL AS question_type"
		if table != "preference_lists" && table != "interview_sections" {
			sel = "id, question_type"
		}
		if err := db.Table(table).Select(sel).Where("id IN ? AND cycle_id = ?", refs, cycleID).Scan(&rows).Error; err != nil {
			return nil, err
		}
		for _, r := range rows {
			found[r.ID] = r.QuestionType
		}
		return found, nil
	}

	sections, err := known("interview_sections", ids(ColumnScoreAvg, ColumnScoreTotal))
	if err != nil {
		return err
	}
	interviewQs, err := known("interview_questions", ids(ColumnInterviewAnswer))
	if err != nil {
		return err
	}
	appQs, err := known("questions", ids(ColumnAnswer))
	if err != nil {
		return err
	}
	lists, err := known("preference_lists", ids(ColumnTeamRank))
	if err != nil {
		return err
	}
	var scored []struct {
		ID        string
		SectionID *string
	}
	if len(ids(ColumnScoreAvg, ColumnScoreTotal)) > 0 || slices.ContainsFunc(cols, func(c *ListColumn) bool { return c.Ref == "total" }) {
		if err := db.Table("interview_questions").Select("id, section_id").
			Where("cycle_id = ? AND question_type = 'score' AND ranked", cycleID).Scan(&scored).Error; err != nil {
			return err
		}
	}

	for _, c := range cols {
		missing := func(what string, found map[string]models.QuestionType) error {
			t, ok := found[c.Ref]
			if !ok {
				return huma.Error422UnprocessableEntity(c.Key + " names a " + what + " that isn't on this cycle")
			}
			c.Type = t
			return nil
		}
		switch c.Kind {
		case ColumnScoreAvg, ColumnScoreTotal:
			if c.Ref != "total" {
				if err := missing("section", sections); err != nil {
					return err
				}
			}
			c.QuestionIDs = []string{}
			for _, q := range scored {
				if c.Ref == "total" || (q.SectionID != nil && *q.SectionID == c.Ref) {
					c.QuestionIDs = append(c.QuestionIDs, q.ID)
				}
			}
		case ColumnInterviewAnswer:
			if err := missing("interview question", interviewQs); err != nil {
				return err
			}
		case ColumnAnswer:
			if err := missing("question", appQs); err != nil {
				return err
			}
		case ColumnTeamRank:
			if err := missing("team", lists); err != nil {
				return err
			}
		}
	}
	return nil
}

var ratingOrder = "array_position(ARRAY['do_not_hire','neutral','good','great','must_hire']::interview_rating[], i.rating)"

func sortExpr(db *gorm.DB, c ListColumn) any {
	switch c.Kind {
	case ColumnName:
		return gorm.Expr("lower(u.full_name)")
	case ColumnSubmittedAt:
		return gorm.Expr("a.submitted_at")
	case ColumnRating:
		// An applicant with an interview per discipline sorts by their best rating.
		return db.Table("interviews i").Select("MAX(" + ratingOrder + ")").Where("i.application_id = a.id")
	case ColumnTeamsCount:
		return db.Table("preference_list_entries e").Select("count(*)").
			Joins("JOIN preference_lists l ON l.id = e.preference_list_id").Where("e.application_id = a.id AND l.cycle_id = a.cycle_id")
	case ColumnScoreAvg, ColumnScoreTotal:
		if len(c.QuestionIDs) == 0 {
			return gorm.Expr("NULL::numeric")
		}
		agg := "SUM(ans.score)::numeric"
		if c.Kind == ColumnScoreAvg {
			agg = "AVG(ans.score)"
		}
		return db.Table("interviews i").Select(agg).
			Joins("JOIN interview_answers ans ON ans.interview_id = i.id AND ans.question_id IN ?", c.QuestionIDs).
			Where("i.application_id = a.id")
	case ColumnInterviewAnswer:
		return db.Table("interviews i").Select("MIN("+answerSortValue("ans", c.Type)+")").
			Joins("JOIN interview_answers ans ON ans.interview_id = i.id AND ans.question_id = ?", c.Ref).
			Where("i.application_id = a.id")
	case ColumnAnswer:
		return db.Table("written_answers wa").Select(answerSortValue("wa", c.Type)).
			Where("wa.application_id = a.id AND wa.question_id = ?", c.Ref)
	case ColumnTeamRank:
		return db.Table("preference_list_entries e").Select("e.rank").
			Where("e.application_id = a.id AND e.preference_list_id = ?", c.Ref)
	}
	return gorm.Expr("NULL")
}

func answerSortValue(alias string, t models.QuestionType) string {
	switch t {
	case models.QuestionScore:
		return "lpad(" + alias + ".score::text, 4, '0')"
	case models.QuestionCheckbox:
		return "lower(" + alias + ".answer_options->>0)"
	default:
		return "lower(" + alias + ".answer_text)"
	}
}

func (a *ApplicationDB) ColumnValues(ctx context.Context, appIDs []string, cols []ListColumn) (map[string]map[string]any, error) {
	out := make(map[string]map[string]any, len(appIDs))
	for _, id := range appIDs {
		out[id] = map[string]any{}
	}
	if len(appIDs) == 0 || len(cols) == 0 {
		return out, nil
	}
	db := a.db.WithContext(ctx)
	set := func(app, key string, v any) {
		if row, ok := out[app]; ok {
			row[key] = v
		}
	}
	byKind := map[ColumnKind][]ListColumn{}
	for _, c := range cols {
		byKind[c.Kind] = append(byKind[c.Kind], c)
	}

	if len(byKind[ColumnRating]) > 0 {
		var rows []struct {
			ApplicationID string
			Rating        *models.InterviewRating
		}
		if err := db.Table("interviews").Select("application_id, rating").Where("application_id IN ?", appIDs).Scan(&rows).Error; err != nil {
			return nil, err
		}
		best := map[string]models.InterviewRating{}
		for _, r := range rows {
			if r.Rating != nil && (best[r.ApplicationID] == "" || r.Rating.Rank() > best[r.ApplicationID].Rank()) {
				best[r.ApplicationID] = *r.Rating
			}
		}
		for app, r := range best {
			set(app, string(ColumnRating), r)
		}
	}
	if len(byKind[ColumnTeamsCount]) > 0 {
		var rows []struct {
			ApplicationID string
			N             int
		}
		if err := db.Table("preference_list_entries e").Select("e.application_id, count(*) AS n").
			Joins("JOIN preference_lists l ON l.id = e.preference_list_id").
			Joins("JOIN applications ap ON ap.id = e.application_id AND ap.cycle_id = l.cycle_id").
			Where("e.application_id IN ?", appIDs).Group("e.application_id").Scan(&rows).Error; err != nil {
			return nil, err
		}
		for _, id := range appIDs {
			set(id, string(ColumnTeamsCount), 0)
		}
		for _, r := range rows {
			set(r.ApplicationID, string(ColumnTeamsCount), r.N)
		}
	}
	for _, c := range append(byKind[ColumnScoreAvg], byKind[ColumnScoreTotal]...) {
		if len(c.QuestionIDs) == 0 {
			continue
		}
		var rows []struct {
			ApplicationID string
			Total         float64
			Avg           float64
		}
		if err := db.Table("interviews i").Select("i.application_id, SUM(ans.score) AS total, AVG(ans.score) AS avg").
			Joins("JOIN interview_answers ans ON ans.interview_id = i.id AND ans.question_id IN ?", c.QuestionIDs).
			Where("i.application_id IN ? AND ans.score IS NOT NULL", appIDs).Group("i.application_id").Scan(&rows).Error; err != nil {
			return nil, err
		}
		for _, r := range rows {
			if c.Kind == ColumnScoreAvg {
				set(r.ApplicationID, c.Key, r.Avg)
			} else {
				set(r.ApplicationID, c.Key, r.Total)
			}
		}
	}
	if cs := byKind[ColumnInterviewAnswer]; len(cs) > 0 {
		var rows []answerRow
		if err := db.Table("interviews i").Select("i.application_id, ans.question_id, ans.answer_text, ans.answer_options, ans.score").
			Joins("JOIN interview_answers ans ON ans.interview_id = i.id").
			Where("i.application_id IN ? AND ans.question_id IN ?", appIDs, refs(cs)).Scan(&rows).Error; err != nil {
			return nil, err
		}
		fillAnswers(rows, cs, set)
	}
	if cs := byKind[ColumnAnswer]; len(cs) > 0 {
		var rows []answerRow
		if err := db.Table("written_answers").Select("application_id, question_id, answer_text, answer_options, NULL::int AS score").
			Where("application_id IN ? AND question_id IN ?", appIDs, refs(cs)).Scan(&rows).Error; err != nil {
			return nil, err
		}
		fillAnswers(rows, cs, set)
	}
	if cs := byKind[ColumnTeamRank]; len(cs) > 0 {
		var rows []struct {
			ApplicationID    string
			PreferenceListID string
			Rank             int
		}
		if err := db.Table("preference_list_entries").Select("application_id, preference_list_id, rank").
			Where("application_id IN ? AND preference_list_id IN ?", appIDs, refs(cs)).Scan(&rows).Error; err != nil {
			return nil, err
		}
		for _, r := range rows {
			set(r.ApplicationID, string(ColumnTeamRank)+":"+r.PreferenceListID, r.Rank)
		}
	}
	return out, nil
}

type answerRow struct {
	ApplicationID string
	QuestionID    string
	AnswerText    *string
	AnswerOptions json.RawMessage
	Score         *int
}

func refs(cs []ListColumn) []string {
	out := make([]string, len(cs))
	for i, c := range cs {
		out[i] = c.Ref
	}
	return out
}

func fillAnswers(rows []answerRow, cs []ListColumn, set func(app, key string, v any)) {
	keyOf := map[string]string{}
	for _, c := range cs {
		keyOf[c.Ref] = c.Key
	}
	for _, r := range rows {
		key := keyOf[r.QuestionID]
		switch {
		case r.Score != nil:
			set(r.ApplicationID, key, *r.Score)
		case len(r.AnswerOptions) > 0 && string(r.AnswerOptions) != "null":
			set(r.ApplicationID, key, r.AnswerOptions)
		case r.AnswerText != nil:
			set(r.ApplicationID, key, *r.AnswerText)
		}
	}
}

func preferenceListColumn(c ListColumn) bool {
	return c.Kind == ColumnTeamRank || c.Kind == ColumnTeamsCount
}

func LockedColumn(c ListColumn, r access.PreferenceListsReadable) bool {
	if r.All || !preferenceListColumn(c) {
		return false
	}
	return c.Kind != ColumnTeamRank || !r.Has(c.Ref)
}
