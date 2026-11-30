package interview

import (
	"encoding/json"
	"fmt"
	"slices"
	"strings"

	"github.com/danielgtaylor/huma/v2"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	"github.com/GenerateNU/apportal/backend/internal/models"
)

func (a InterviewAnswerSubmission) isEmpty() bool {
	if a.Score != nil {
		return false
	}
	if a.AnswerText != nil && strings.TrimSpace(*a.AnswerText) != "" {
		return false
	}
	if len(a.AnswerOptions) == 0 {
		return true
	}
	var opts []string
	if err := json.Unmarshal(a.AnswerOptions, &opts); err == nil {
		return len(opts) == 0
	}
	return false
}

// Share-locks the questions so a chief can't change a scale between validating a score and saving it.
func interviewQuestionsForApplication(tx *gorm.DB, applicationID string) (map[string]models.InterviewQuestion, error) {
	var questions []models.InterviewQuestion
	err := tx.Joins("JOIN applications a ON a.cycle_id = interview_questions.cycle_id AND a.role_id = interview_questions.role_id").
		Where("a.id = ?", applicationID).
		Clauses(clause.Locking{Strength: clause.LockingStrengthShare, Table: clause.Table{Name: "interview_questions"}}).
		Find(&questions).Error
	if err != nil {
		return nil, err
	}
	out := make(map[string]models.InterviewQuestion, len(questions))
	for _, q := range questions {
		out[q.ID] = q
	}
	return out, nil
}

func validateAnswers(answers []InterviewAnswerSubmission, questions map[string]models.InterviewQuestion) error {
	for _, a := range answers {
		q, ok := questions[a.QuestionID]
		if !ok {
			return huma.Error422UnprocessableEntity("question_id " + a.QuestionID + " is not on this position's interview form")
		}
		if a.Score == nil {
			continue
		}
		if q.QuestionType != models.QuestionScore || q.ScoreMin == nil || q.ScoreMax == nil {
			return huma.Error422UnprocessableEntity("score is only allowed on score questions")
		}
		if *a.Score < *q.ScoreMin || *a.Score > *q.ScoreMax {
			return huma.Error422UnprocessableEntity(fmt.Sprintf("score for %q must be between %d and %d", q.QuestionText, *q.ScoreMin, *q.ScoreMax))
		}
	}
	return nil
}

func saveAnswers(tx *gorm.DB, interviewID, answeredBy string, in []InterviewAnswerSubmission) error {
	var cleared []string
	rows := make([]models.InterviewAnswer, 0, len(in))
	for _, a := range in {
		rows = slices.DeleteFunc(rows, func(x models.InterviewAnswer) bool { return x.QuestionID == a.QuestionID })
		cleared = slices.DeleteFunc(cleared, func(id string) bool { return id == a.QuestionID })
		if a.isEmpty() {
			cleared = append(cleared, a.QuestionID)
			continue
		}
		rows = append(rows, models.InterviewAnswer{
			InterviewID:   interviewID,
			QuestionID:    a.QuestionID,
			AnswerText:    a.AnswerText,
			AnswerOptions: a.AnswerOptions,
			Score:         a.Score,
			AnsweredBy:    answeredBy,
		})
	}
	if len(cleared) > 0 {
		if err := tx.Where("interview_id = ? AND question_id IN ?", interviewID, cleared).Delete(&models.InterviewAnswer{}).Error; err != nil {
			return err
		}
	}
	if len(rows) == 0 {
		return nil
	}
	return tx.Select("interview_id", "question_id", "answer_text", "answer_options", "score", "answered_by").
		Clauses(clause.OnConflict{
			Columns: []clause.Column{{Name: "interview_id"}, {Name: "question_id"}},
			DoUpdates: append(
				clause.AssignmentColumns([]string{"answer_text", "answer_options", "score", "answered_by"}),
				clause.Assignment{Column: clause.Column{Name: "updated_at"}, Value: gorm.Expr("NOW()")},
			),
		}).
		Create(&rows).Error
}

func requireAnswered(tx *gorm.DB, interviewID string, questions map[string]models.InterviewQuestion) error {
	required := make([]string, 0, len(questions))
	for id, q := range questions {
		if q.IsRequired {
			required = append(required, id)
		}
	}
	if len(required) == 0 {
		return nil
	}
	var answered []string
	err := tx.Model(&models.InterviewAnswer{}).Where("interview_id = ? AND question_id IN ?", interviewID, required).
		Pluck("question_id", &answered).Error
	if err != nil {
		return err
	}
	if missing := len(required) - len(answered); missing > 0 {
		return huma.Error422UnprocessableEntity(fmt.Sprintf("answer the interview form's required questions to submit (%d left)", missing))
	}
	return nil
}

func listAnswers(db *gorm.DB, interviewIDs []string) (map[string][]models.InterviewAnswer, error) {
	grouped := map[string][]models.InterviewAnswer{}
	if len(interviewIDs) == 0 {
		return grouped, nil
	}
	var answers []models.InterviewAnswer
	if err := db.Where("interview_id IN ?", interviewIDs).Find(&answers).Error; err != nil {
		return nil, err
	}
	for _, a := range answers {
		grouped[a.InterviewID] = append(grouped[a.InterviewID], a)
	}
	return grouped, nil
}
