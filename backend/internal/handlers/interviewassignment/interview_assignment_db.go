package interviewassignment

import (
	"context"

	"github.com/GenerateNU/apportal/backend/internal/workflow"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/staffing"
	"github.com/GenerateNU/apportal/backend/internal/utils"
)

type Check func(tx *gorm.DB) error

type RemoveCheck func(tx *gorm.DB, applicationID string) error

// OptionCheck runs once the interview an add goes to is known.
type OptionCheck func(tx *gorm.DB, option string) error

type InterviewAssignmentDB struct {
	db *gorm.DB
}

func NewInterviewAssignmentDB(db *gorm.DB) *InterviewAssignmentDB {
	return &InterviewAssignmentDB{db: db}
}

type interviewKey struct{ app, option string }

func ensureInterviews(tx *gorm.DB, keys []interviewKey) (map[interviewKey]string, error) {
	rows := make([]models.Interview, len(keys))
	apps := make([]string, len(keys))
	for i, k := range keys {
		rows[i] = models.Interview{ApplicationID: k.app, RouteOption: k.option}
		apps[i] = k.app
	}
	if err := tx.Select("application_id", "route_option").Clauses(clause.OnConflict{DoNothing: true}).Create(&rows).Error; err != nil {
		return nil, err
	}
	var have []models.Interview
	if err := tx.Select("id", "application_id", "route_option").Where("application_id IN ?", apps).Find(&have).Error; err != nil {
		return nil, err
	}
	out := make(map[interviewKey]string, len(have))
	for _, r := range have {
		out[interviewKey{r.ApplicationID, r.RouteOption}] = r.ID
	}
	return out, nil
}

func interviewerDetails(db *gorm.DB) *gorm.DB {
	return db.Table("interviewers x").
		Select("x.*, i.application_id, i.route_option, u.full_name AS interviewer_name").
		Joins("JOIN interviews i ON i.id = x.interview_id").
		Joins("JOIN users u ON u.nuid = x.interviewer_nuid")
}

func reviewerDetails(db *gorm.DB) *gorm.DB {
	return db.Table("interview_reviewers r").
		Select("r.*, i.application_id, i.route_option, u.full_name AS reviewer_name").
		Joins("JOIN interviews i ON i.id = r.interview_id").
		Joins("JOIN users u ON u.nuid = r.reviewer_nuid")
}

func cycleInterviews(db *gorm.DB, cycleID string, role string) *gorm.DB {
	return db.Table("interviews i").Select("i.id").
		Joins("JOIN applications a ON a.id = i.application_id").
		Where("a.cycle_id = ? AND a.role_id = ?", cycleID, role)
}

func (d *InterviewAssignmentDB) ListInterviewers(ctx context.Context, applicationIDs []string) ([]models.InterviewerDetail, error) {
	out := []models.InterviewerDetail{}
	if len(applicationIDs) == 0 {
		return out, nil
	}
	err := interviewerDetails(d.db.WithContext(ctx)).
		Where("i.application_id IN ?", applicationIDs).
		Order("i.application_id").Order("x.assigned_at").Order("x.id").
		Scan(&out).Error
	return out, err
}

func (d *InterviewAssignmentDB) GetInterviewer(ctx context.Context, id string) (models.InterviewerDetail, error) {
	var out models.InterviewerDetail
	err := interviewerDetails(d.db.WithContext(ctx)).Where("x.id = ?", id).Take(&out).Error
	return out, utils.DBErr(err)
}

func (d *InterviewAssignmentDB) ListInterviewersForCycle(ctx context.Context, cycleID string, role string) ([]models.InterviewerDetail, error) {
	out := []models.InterviewerDetail{}
	db := d.db.WithContext(ctx)
	err := interviewerDetails(db).
		Where("x.interview_id IN (?)", cycleInterviews(db, cycleID, role)).
		Order("x.assigned_at").Order("x.id").
		Scan(&out).Error
	return out, err
}

func (d *InterviewAssignmentDB) IsInterviewer(ctx context.Context, applicationID, nuid string) (bool, error) {
	var n int64
	err := d.db.WithContext(ctx).Table("interviewers x").
		Joins("JOIN interviews i ON i.id = x.interview_id").
		Where("i.application_id = ? AND x.interviewer_nuid = ?", applicationID, nuid).
		Count(&n).Error
	return n > 0, err
}

func (d *InterviewAssignmentDB) AddInterviewer(ctx context.Context, applicationID, asked, nuid, assignedBy string, check OptionCheck) (models.InterviewerDetail, error) {
	var id string
	err := d.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		option, err := staffing.InterviewOptionFor(tx, applicationID, asked)
		if err != nil {
			return err
		}
		if err := check(tx, option); err != nil {
			return err
		}
		key := interviewKey{applicationID, option}
		ids, err := ensureInterviews(tx, []interviewKey{key})
		if err != nil {
			return err
		}
		row := models.Interviewer{InterviewID: ids[key], InterviewerNUID: nuid, AssignedBy: assignedBy}
		if err := utils.Insert(tx, &row, "interview_id", "interviewer_nuid", "assigned_by"); err != nil {
			return err
		}
		id = row.ID
		return nil
	})
	if err != nil {
		return models.InterviewerDetail{}, err
	}
	return d.GetInterviewer(ctx, id)
}

func assignmentApplication(tx *gorm.DB, table, id string) (string, error) {
	var app string
	err := tx.Table(table+" x").Select("i.application_id").Joins("JOIN interviews i ON i.id = x.interview_id").
		Where("x.id = ?", id).Take(&app).Error
	return app, utils.DBErr(err)
}

func (d *InterviewAssignmentDB) RemoveInterviewer(ctx context.Context, id string, check RemoveCheck) error {
	return d.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		app, err := assignmentApplication(tx, "interviewers", id)
		if err != nil {
			return err
		}
		if err := check(tx, app); err != nil {
			return err
		}
		res := tx.Where("id = ? AND interview_id IN (?)", id,
			tx.Table("interviews").Select("id").Where("conducted_at IS NULL AND submitted_at IS NULL")).
			Delete(&models.Interviewer{})
		if res.Error == nil && res.RowsAffected == 0 {
			return utils.ErrConflict
		}
		return res.Error
	})
}

func (d *InterviewAssignmentDB) DeleteInterviewersForCycle(ctx context.Context, cycleID string, role string, check Check) (int, error) {
	deleted := 0
	err := d.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := check(tx); err != nil {
			return err
		}
		res := tx.Where("interview_id IN (?)", cycleInterviews(tx, cycleID, role).Where("i.conducted_at IS NULL AND i.submitted_at IS NULL")).
			Delete(&models.Interviewer{})
		deleted = int(res.RowsAffected)
		return res.Error
	})
	return deleted, err
}

func (d *InterviewAssignmentDB) CreateInterviewers(ctx context.Context, pairs []AssignmentPair, assignedBy string) (int, error) {
	if len(pairs) == 0 {
		return 0, nil
	}
	created := 0
	err := d.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		ids, err := ensureInterviewIDs(tx, pairs)
		if err != nil {
			return err
		}
		rows := make([]models.Interviewer, len(pairs))
		for n, p := range pairs {
			rows[n] = models.Interviewer{InterviewID: ids[p.key()], InterviewerNUID: p.LeadNUID, AssignedBy: assignedBy}
		}
		res := tx.Select("interview_id", "interviewer_nuid", "assigned_by").
			Clauses(clause.OnConflict{DoNothing: true}).Create(&rows)
		created = int(res.RowsAffected)
		return res.Error
	})
	return created, err
}

func ensureInterviewIDs(tx *gorm.DB, pairs []AssignmentPair) (map[interviewKey]string, error) {
	seen := map[interviewKey]bool{}
	keys := make([]interviewKey, 0, len(pairs))
	for _, p := range pairs {
		if k := p.key(); !seen[k] {
			seen[k] = true
			keys = append(keys, k)
		}
	}
	return ensureInterviews(tx, keys)
}

func (d *InterviewAssignmentDB) ListReviewers(ctx context.Context, applicationIDs []string) ([]models.InterviewReviewerDetail, error) {
	out := []models.InterviewReviewerDetail{}
	if len(applicationIDs) == 0 {
		return out, nil
	}
	err := reviewerDetails(d.db.WithContext(ctx)).
		Where("i.application_id IN ?", applicationIDs).
		Order("i.application_id").Order("r.assigned_at").Order("r.id").
		Scan(&out).Error
	return withStep(out), err
}

func (d *InterviewAssignmentDB) GetReviewer(ctx context.Context, id string) (models.InterviewReviewerDetail, error) {
	var out models.InterviewReviewerDetail
	err := reviewerDetails(d.db.WithContext(ctx)).Where("r.id = ?", id).Take(&out).Error
	out.StepRef = workflow.Ref(models.StepInterviews)
	return out, utils.DBErr(err)
}

func (d *InterviewAssignmentDB) ListReviewersForCycle(ctx context.Context, cycleID string, role string) ([]models.InterviewReviewerDetail, error) {
	out := []models.InterviewReviewerDetail{}
	db := d.db.WithContext(ctx)
	err := reviewerDetails(db).
		Where("r.interview_id IN (?)", cycleInterviews(db, cycleID, role)).
		Order("r.assigned_at").Order("r.id").
		Scan(&out).Error
	return withStep(out), err
}

func withStep(rows []models.InterviewReviewerDetail) []models.InterviewReviewerDetail {
	for i := range rows {
		rows[i].StepRef = workflow.Ref(models.StepInterviews)
	}
	return rows
}

func (d *InterviewAssignmentDB) IsReviewer(ctx context.Context, applicationID, nuid string) (bool, error) {
	var n int64
	err := d.db.WithContext(ctx).Table("interview_reviewers r").
		Joins("JOIN interviews i ON i.id = r.interview_id").
		Where("i.application_id = ? AND r.reviewer_nuid = ?", applicationID, nuid).
		Count(&n).Error
	return n > 0, err
}

func (d *InterviewAssignmentDB) AddReviewer(ctx context.Context, applicationID, asked, nuid, assignedBy string, check OptionCheck) (models.InterviewReviewerDetail, error) {
	var id string
	err := d.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		option, err := staffing.InterviewOptionFor(tx, applicationID, asked)
		if err != nil {
			return err
		}
		if err := check(tx, option); err != nil {
			return err
		}
		key := interviewKey{applicationID, option}
		ids, err := ensureInterviews(tx, []interviewKey{key})
		if err != nil {
			return err
		}
		row := models.InterviewReviewer{InterviewID: ids[key], ReviewerNUID: nuid, AssignedBy: assignedBy}
		if err := utils.Insert(tx, &row, "interview_id", "reviewer_nuid", "assigned_by"); err != nil {
			return err
		}
		id = row.ID
		return nil
	})
	if err != nil {
		return models.InterviewReviewerDetail{}, err
	}
	return d.GetReviewer(ctx, id)
}

func (d *InterviewAssignmentDB) RemoveReviewer(ctx context.Context, id string, check RemoveCheck) error {
	return d.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		app, err := assignmentApplication(tx, "interview_reviewers", id)
		if err != nil {
			return err
		}
		if err := check(tx, app); err != nil {
			return err
		}
		res := tx.Where("id = ? AND writeup_submitted_at IS NULL", id).Delete(&models.InterviewReviewer{})
		if res.Error == nil && res.RowsAffected == 0 {
			return utils.ErrConflict
		}
		return res.Error
	})
}

func (d *InterviewAssignmentDB) DeleteReviewersForCycle(ctx context.Context, cycleID string, role string, check Check) (int, error) {
	deleted := 0
	err := d.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := check(tx); err != nil {
			return err
		}
		res := tx.Where("writeup_submitted_at IS NULL AND interview_id IN (?)", cycleInterviews(tx, cycleID, role)).
			Delete(&models.InterviewReviewer{})
		deleted = int(res.RowsAffected)
		return res.Error
	})
	return deleted, err
}

func (d *InterviewAssignmentDB) CreateReviewers(ctx context.Context, pairs []AssignmentPair, assignedBy string) (int, error) {
	if len(pairs) == 0 {
		return 0, nil
	}
	created := 0
	err := d.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		ids, err := ensureInterviewIDs(tx, pairs)
		if err != nil {
			return err
		}
		rows := make([]models.InterviewReviewer, len(pairs))
		for n, p := range pairs {
			rows[n] = models.InterviewReviewer{InterviewID: ids[p.key()], ReviewerNUID: p.LeadNUID, AssignedBy: assignedBy}
		}
		res := tx.Select("interview_id", "reviewer_nuid", "assigned_by").
			Clauses(clause.OnConflict{DoNothing: true}).Create(&rows)
		created = int(res.RowsAffected)
		return res.Error
	})
	return created, err
}
