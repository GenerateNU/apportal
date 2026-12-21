package applicant

import (
	"context"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/utils"
)

type ApplicantDB struct {
	db *gorm.DB
}

func NewApplicantDB(db *gorm.DB) *ApplicantDB {
	return &ApplicantDB{db: db}
}

var applicantProfileColumns = []string{"full_name", "github_username", "graduation_year", "major"}

// CreateApplicant inserts a new users row; created is false when the NUID is taken.
func (a *ApplicantDB) CreateApplicant(ctx context.Context, in ApplicantUpsert) (applicant models.Applicant, created bool, err error) {
	applicant = models.Applicant{
		NUID:           in.NUID,
		Email:          in.Email,
		FullName:       in.FullName,
		GithubUsername: in.GithubUsername,
		GraduationYear: in.GraduationYear,
		Major:          in.Major,
	}
	res := a.db.WithContext(ctx).
		Select(append([]string{"nuid", "email"}, applicantProfileColumns...)).
		Clauses(clause.OnConflict{Columns: []clause.Column{{Name: "nuid"}}, DoNothing: true}, clause.Returning{}).
		Create(&applicant)
	return applicant, res.RowsAffected > 0, utils.DBErr(res.Error)
}

// UpdateProfile changes a user's own profile fields, never their email or roles.
func (a *ApplicantDB) UpdateProfile(ctx context.Context, in ApplicantUpsert) (models.Applicant, error) {
	return utils.UpdateReturning[models.Applicant](a.db.WithContext(ctx), map[string]any{
		"full_name":       in.FullName,
		"github_username": in.GithubUsername,
		"graduation_year": in.GraduationYear,
		"major":           in.Major,
	}, "nuid = ?", in.NUID)
}

func (a *ApplicantDB) GetApplicant(ctx context.Context, nuid string) (models.Applicant, error) {
	var applicant models.Applicant
	err := a.db.WithContext(ctx).Where("nuid = ?", nuid).Take(&applicant).Error
	return applicant, utils.DBErr(err)
}

func (d *ApplicantDB) ApplicationIDs(ctx context.Context, nuid string) ([]string, error) {
	var ids []string
	err := d.db.WithContext(ctx).Model(&models.Application{}).Where("user_nuid = ?", nuid).Pluck("id", &ids).Error
	return ids, err
}

// GitHubAnswers returns submitted answers that mention github.com, latest submission first.
func (d *ApplicantDB) GitHubAnswers(ctx context.Context, appIDs []string) ([]string, error) {
	if len(appIDs) == 0 {
		return nil, nil
	}
	var texts []string
	err := d.db.WithContext(ctx).Table("written_answers w").
		Joins("JOIN applications a ON a.id = w.application_id").
		Where("w.application_id IN ? AND a.stage <> ? AND w.answer_text ILIKE ?", appIDs, models.StageDraft, "%github.com/%").
		Order("a.submitted_at DESC NULLS LAST").Pluck("w.answer_text", &texts).Error
	return texts, err
}
