package recordingreview

import (
	"context"
	"errors"

	"gorm.io/gorm"

	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/utils"
)

type RecordingReviewDB struct {
	db *gorm.DB
}

func NewRecordingReviewDB(db *gorm.DB) *RecordingReviewDB {
	return &RecordingReviewDB{db: db}
}

var (
	errNotReviewer = errors.New("you don't review a recording for this applicant")
	errWhich       = errors.New("you review more than one of this applicant's interviews; say which")
	errNotWritten  = errors.New("the interview write-up hasn't been submitted yet")
)

// reviewedInterview is the one interview of the applicant's whose recording nuid reviews, narrowed by asked.
func reviewedInterview(tx *gorm.DB, applicationID, nuid, asked string) (models.Interview, error) {
	var rows []models.Interview
	q := tx.Model(&models.Interview{}).Select("interviews.id", "interviews.submitted_at").
		Joins("JOIN interview_reviewers r ON r.interview_id = interviews.id").
		Where("interviews.application_id = ? AND r.reviewer_nuid = ?", applicationID, nuid)
	if asked != "" {
		q = q.Where("interviews.route_option = ?", asked)
	}
	if err := q.Find(&rows).Error; err != nil {
		return models.Interview{}, err
	}
	switch len(rows) {
	case 0:
		return models.Interview{}, errNotReviewer
	case 1:
		return rows[0], nil
	}
	return models.Interview{}, errWhich
}

func (r *RecordingReviewDB) SaveRecordingReview(ctx context.Context, in RecordingReviewUpsert) error {
	return r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		iv, err := reviewedInterview(tx, in.ApplicationID, in.ReviewerNUID, in.RouteOption)
		if err != nil {
			return err
		}
		if iv.SubmittedAt == nil {
			return errNotWritten
		}
		if in.Rating != nil {
			if err := tx.Model(&models.Interview{}).Where("id = ?", iv.ID).
				UpdateColumn("rating", *in.Rating).Error; err != nil {
				return err
			}
		}
		updates := map[string]any{}
		utils.SetIf(updates, "writeup", in.Writeup)
		if in.Submit {
			updates["writeup_submitted_at"] = gorm.Expr("COALESCE(writeup_submitted_at, NOW())")
		}
		if len(updates) == 0 {
			return nil
		}
		return tx.Model(&models.InterviewReviewer{}).
			Where("reviewer_nuid = ? AND interview_id = ?", in.ReviewerNUID, iv.ID).
			UpdateColumns(updates).Error
	})
}
