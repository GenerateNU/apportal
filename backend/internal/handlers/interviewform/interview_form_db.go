package interviewform

import (
	"context"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	"github.com/GenerateNU/apportal/backend/internal/handlers/reviewquestion"
	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/utils"
)

type InterviewFormDB struct {
	db *gorm.DB
}

func NewInterviewFormDB(db *gorm.DB) *InterviewFormDB {
	return &InterviewFormDB{db: db}
}

func (r *InterviewFormDB) GetForm(ctx context.Context, cycleID string, roleID *string) (models.InterviewForm, error) {
	db := r.db.WithContext(ctx)
	scope := func() *gorm.DB {
		q := db.Where("cycle_id = ?", cycleID)
		if roleID != nil {
			q = q.Where("role_id = ?", *roleID)
		}
		return q
	}
	form := models.InterviewForm{Sections: []models.InterviewSection{}, Questions: []models.InterviewQuestion{}}
	if err := scope().Order("display_order").Order("created_at").Find(&form.Sections).Error; err != nil {
		return form, err
	}
	err := scope().Order("display_order").Order("created_at").Find(&form.Questions).Error
	return form, err
}

func (r *InterviewFormDB) CreateSection(ctx context.Context, s *models.InterviewSection) error {
	return utils.Insert(r.db.WithContext(ctx), s, "cycle_id", "role_id", "name", "display_order")
}

func (r *InterviewFormDB) GetSection(ctx context.Context, id string) (models.InterviewSection, error) {
	var s models.InterviewSection
	err := r.db.WithContext(ctx).Where("id = ?", id).Take(&s).Error
	return s, utils.DBErr(err)
}

func (r *InterviewFormDB) UpdateSection(ctx context.Context, id string, name *string, order *int) (models.InterviewSection, error) {
	updates := map[string]any{}
	utils.SetIf(updates, "name", name)
	utils.SetIf(updates, "display_order", order)
	return utils.UpdateReturning[models.InterviewSection](r.db.WithContext(ctx), updates, "id = ?", id)
}

func (r *InterviewFormDB) DeleteSection(ctx context.Context, id string, deleteQuestions bool) error {
	return r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if deleteQuestions {
			if err := tx.Where("section_id = ?", id).Delete(&models.InterviewQuestion{}).Error; err != nil {
				return err
			}
		}
		res := tx.Where("id = ?", id).Delete(&models.InterviewSection{})
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			return utils.ErrNotFound
		}
		return nil
	})
}

func (r *InterviewFormDB) CreateQuestion(ctx context.Context, q *models.InterviewQuestion) error {
	return utils.Insert(r.db.WithContext(ctx), q, "cycle_id", "role_id", "section_id", "question_text",
		"question_type", "is_required", "display_order", "options", "description", "score_min", "score_max", "ranked")
}

func (r *InterviewFormDB) GetQuestion(ctx context.Context, id string) (models.InterviewQuestion, error) {
	var q models.InterviewQuestion
	err := r.db.WithContext(ctx).Where("id = ?", id).Take(&q).Error
	return q, utils.DBErr(err)
}

func (r *InterviewFormDB) UpdateQuestion(ctx context.Context, id string, in InterviewQuestionUpdate) (models.InterviewQuestion, error) {
	updates := map[string]any{}
	if in.ClearSection {
		updates["section_id"] = nil
	} else {
		utils.SetIf(updates, "section_id", in.SectionID)
	}
	utils.SetIf(updates, "question_text", in.QuestionText)
	utils.SetIf(updates, "question_type", in.QuestionType)
	utils.SetIf(updates, "is_required", in.IsRequired)
	utils.SetIf(updates, "display_order", in.DisplayOrder)
	if len(in.Options) > 0 {
		updates["options"] = models.JSONValue(in.Options)
	}
	if in.ClearDescription {
		updates["description"] = nil
	} else {
		utils.SetIf(updates, "description", in.Description)
	}
	if in.SetScale {
		updates["score_min"], updates["score_max"] = nil, nil
		utils.SetIf(updates, "score_min", in.ScoreMin)
		utils.SetIf(updates, "score_max", in.ScoreMax)
	}
	utils.SetIf(updates, "ranked", in.Ranked)
	if !in.SetScale {
		return utils.UpdateReturning[models.InterviewQuestion](r.db.WithContext(ctx), updates, "id = ?", id)
	}
	var out models.InterviewQuestion
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var cur models.InterviewQuestion
		err := tx.Clauses(clause.Locking{Strength: clause.LockingStrengthUpdate}).Where("id = ?", id).Take(&cur).Error
		if err != nil {
			return utils.DBErr(err)
		}
		if !reviewquestion.SameInt(in.ScoreMin, cur.ScoreMin) || !reviewquestion.SameInt(in.ScoreMax, cur.ScoreMax) {
			var scored bool
			err := tx.Raw("SELECT EXISTS (SELECT 1 FROM interview_answers WHERE question_id = ? AND score IS NOT NULL)", id).
				Scan(&scored).Error
			if err != nil {
				return err
			}
			if scored {
				return reviewquestion.ErrScaleLocked
			}
		}
		out, err = utils.UpdateReturning[models.InterviewQuestion](tx, updates, "id = ?", id)
		return err
	})
	return out, err
}

func (r *InterviewFormDB) DeleteQuestion(ctx context.Context, id string) error {
	res := r.db.WithContext(ctx).Where("id = ?", id).Delete(&models.InterviewQuestion{})
	if res.Error != nil {
		return res.Error
	}
	if res.RowsAffected == 0 {
		return utils.ErrNotFound
	}
	return nil
}
