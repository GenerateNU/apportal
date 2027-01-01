package reviewranking

import (
	"context"
	"encoding/json"
	"errors"
	"slices"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/staffing"
	"github.com/GenerateNU/apportal/backend/internal/utils"
)

type RankingDB struct {
	db *gorm.DB
}

func NewRankingDB(db *gorm.DB) *RankingDB {
	return &RankingDB{db: db}
}

func (r *RankingDB) ListApplications(ctx context.Context, cycleID, roleID string) ([]AppRow, error) {
	rows := []AppRow{}
	err := applicationsQuery(r.db.WithContext(ctx), cycleID, roleID).Scan(&rows).Error
	return rows, err
}

func applicationsQuery(db *gorm.DB, cycleID, roleID string) *gorm.DB {
	return db.Model(&models.Application{}).
		Select("id, stage").
		Where("cycle_id = ? AND role_id = ? AND stage NOT IN ?", cycleID, roleID,
			[]models.ApplicationStage{models.StageDraft, models.StageWithdrawn}).
		Order("id")
}

func (r *RankingDB) ListScores(ctx context.Context, cycleID, roleID string) ([]ScoreRow, error) {
	rows := []ScoreRow{}
	err := scoresQuery(r.db.WithContext(ctx), cycleID, roleID).Scan(&rows).Error
	return rows, err
}

func scoresQuery(db *gorm.DB, cycleID, roleID string) *gorm.DB {
	return db.Table("written_review_answers wra").
		Select("wr.application_id, wr.reviewer_nuid, wra.review_question_id, wra.score, rq.score_min, rq.score_max, rq.ranked, COALESCE(la.route_option, '') AS option").
		Joins("JOIN written_reviews wr ON wr.id = wra.review_id").
		Joins("LEFT JOIN lead_assignments la ON la.application_id = wr.application_id AND la.lead_nuid = wr.reviewer_nuid").
		Joins("JOIN applications a ON a.id = wr.application_id").
		Joins("JOIN review_questions rq ON rq.id = wra.review_question_id").
		Where("a.cycle_id = ? AND a.role_id = ? AND wr.submitted_at IS NOT NULL AND wra.score IS NOT NULL AND rq.question_type = ? AND rq.ranked",
			cycleID, roleID, models.QuestionScore).
		Order("wr.application_id").Order("wr.reviewer_nuid").Order("wra.review_question_id")
}

func (r *RankingDB) ListOverrides(ctx context.Context, cycleID, roleID string) (map[string]bool, error) {
	var rows []models.ReviewCutoffOverride
	err := r.db.WithContext(ctx).Table("review_cutoff_overrides o").
		Select("o.*").
		Joins("JOIN applications a ON a.id = o.application_id").
		Where("a.cycle_id = ? AND a.role_id = ?", cycleID, roleID).
		Scan(&rows).Error
	if err != nil {
		return nil, err
	}
	out := make(map[string]bool, len(rows))
	for _, o := range rows {
		out[o.ApplicationID] = o.Included
	}
	return out, nil
}

func (r *RankingDB) ChiefVotesFor(ctx context.Context, cycleID, roleID string) (map[string]int, error) {
	var rows []struct {
		ApplicationID string
		N             int
	}
	err := r.db.WithContext(ctx).Table("chief_reviews cr").
		Select("cr.application_id, COUNT(*) AS n").
		Joins("JOIN applications a ON a.id = cr.application_id").
		Where("a.cycle_id = ? AND a.role_id = ? AND cr.vote IN ?", cycleID, roleID,
			[]models.ChiefVote{models.VoteStrongInterview, models.VoteInterview}).
		Group("cr.application_id").Scan(&rows).Error
	if err != nil {
		return nil, err
	}
	out := make(map[string]int, len(rows))
	for _, row := range rows {
		out[row.ApplicationID] = row.N
	}
	return out, nil
}

func (r *RankingDB) ListCutoffs(ctx context.Context, cycleID, roleID string) (map[string]*models.ReviewCutoff, error) {
	var rows []models.ReviewCutoff
	if err := r.db.WithContext(ctx).Where("cycle_id = ? AND role_id = ?", cycleID, roleID).Order("option").Find(&rows).Error; err != nil {
		return nil, err
	}
	out := make(map[string]*models.ReviewCutoff, len(rows))
	for i := range rows {
		out[rows[i].Option] = &rows[i]
	}
	return out, nil
}

// Routing lists the opening's mapped options in the question's order, and who picked which.
func (r *RankingDB) Routing(ctx context.Context, cycleID, roleID string) (Routing, error) {
	db := r.db.WithContext(ctx)
	out := Routing{Picked: map[string][]string{}, Interview: map[string][]string{}}
	var q models.Question
	err := db.Table("questions q").Select("q.options").
		Joins("JOIN opening_routes o ON o.question_id = q.id").Where("o.role_id = ?", roleID).Take(&q).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return out, nil
	}
	if err != nil {
		return out, err
	}
	o, err := staffing.LoadOpenings(db, cycleID)
	if err != nil {
		return out, err
	}
	var choices []string
	_ = json.Unmarshal(q.Options, &choices)
	for _, c := range choices {
		if len(o.Routes[roleID][c]) > 0 {
			out.Options = append(out.Options, c)
		}
	}
	for id, p := range o.Routed {
		if p.RoleID != roleID {
			continue
		}
		if len(p.Options) > 0 {
			out.Picked[id] = p.Options
		}
		if len(p.Interviews) > 0 {
			out.Interview[id] = p.Interviews
		}
	}
	return out, nil
}

// SetInterviewRoutes replaces each application's interview options; none clears them.
func (r *RankingDB) SetInterviewRoutes(ctx context.Context, routes map[string][]string, setBy string) error {
	return r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		for id, options := range routes {
			if err := tx.Where("application_id = ?", id).Delete(&models.InterviewRoute{}).Error; err != nil {
				return err
			}
			rows := make([]models.InterviewRoute, len(options))
			for i, opt := range options {
				rows[i] = models.InterviewRoute{ApplicationID: id, Option: opt, SetBy: setBy}
			}
			if len(rows) > 0 {
				if err := tx.Select("application_id", "option", "set_by").Create(&rows).Error; err != nil {
					return err
				}
			}
			if err := matchInterviews(tx, id, options); err != nil {
				return err
			}
		}
		return nil
	})
}

// ErrInterviewInUse: dropping an option would orphan an interview that already has people or work on it.
var ErrInterviewInUse = errors.New("an interview for a removed option already has interviewers or notes")

const interviewBusy = `(conducted_at IS NOT NULL OR submitted_at IS NOT NULL OR rating IS NOT NULL OR writeup IS NOT NULL
	OR COALESCE(notes, '') <> '' OR notes_url IS NOT NULL OR recording_url IS NOT NULL
	OR EXISTS (SELECT 1 FROM interviewers x WHERE x.interview_id = interviews.id)
	OR EXISTS (SELECT 1 FROM interview_reviewers x WHERE x.interview_id = interviews.id)
	OR EXISTS (SELECT 1 FROM interview_answers x WHERE x.interview_id = interviews.id))`

// matchInterviews moves interviews for dropped options onto new ones, so switching discipline keeps the work,
// and deletes leftover empty ones.
func matchInterviews(tx *gorm.DB, applicationID string, options []string) error {
	if len(options) == 0 {
		options = []string{""}
	}
	var have []models.Interview
	if err := tx.Select("id", "route_option").Where("application_id = ?", applicationID).
		Order("created_at, id").Find(&have).Error; err != nil {
		return err
	}
	held := map[string]bool{}
	for _, i := range have {
		held[i.RouteOption] = true
	}
	var added []string
	for _, opt := range options {
		if !held[opt] {
			added = append(added, opt)
		}
	}
	for _, i := range have {
		if slices.Contains(options, i.RouteOption) {
			continue
		}
		if len(added) > 0 {
			if err := tx.Model(&models.Interview{}).Where("id = ?", i.ID).
				Updates(map[string]any{"route_option": added[0], "updated_at": gorm.Expr("now()")}).Error; err != nil {
				return err
			}
			added = added[1:]
			continue
		}
		res := tx.Where("id = ? AND NOT "+interviewBusy, i.ID).Delete(&models.Interview{})
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			return ErrInterviewInUse
		}
	}
	return nil
}

func (r *RankingDB) UpsertCutoff(ctx context.Context, c models.ReviewCutoff) (models.ReviewCutoff, error) {
	err := r.db.WithContext(ctx).Select("cycle_id", "role_id", "option", "mode", "value", "updated_by").
		Clauses(
			clause.OnConflict{
				Columns:   []clause.Column{{Name: "cycle_id"}, {Name: "role_id"}, {Name: "option"}},
				DoUpdates: clause.AssignmentColumns([]string{"mode", "value", "updated_by"}),
			},
			clause.Returning{},
		).
		Create(&c).Error
	return c, utils.DBErr(err)
}

func (r *RankingDB) DeleteCutoff(ctx context.Context, cycleID, roleID, option string) error {
	return r.db.WithContext(ctx).Where("cycle_id = ? AND role_id = ? AND option = ?", cycleID, roleID, option).Delete(&models.ReviewCutoff{}).Error
}

// ApplicationOpening is the cycle and role an application belongs to.
func (r *RankingDB) ApplicationOpening(ctx context.Context, applicationID string) (cycleID, roleID string, err error) {
	var a models.Application
	err = r.db.WithContext(ctx).Select("cycle_id", "role_id").Where("id = ?", applicationID).Take(&a).Error
	return a.CycleID, a.RoleID, utils.DBErr(err)
}

func (r *RankingDB) UpsertOverride(ctx context.Context, o models.ReviewCutoffOverride) (models.ReviewCutoffOverride, error) {
	err := r.db.WithContext(ctx).Select("application_id", "included", "set_by").
		Clauses(
			clause.OnConflict{
				Columns:   []clause.Column{{Name: "application_id"}},
				DoUpdates: clause.AssignmentColumns([]string{"included", "set_by"}),
			},
			clause.Returning{},
		).
		Create(&o).Error
	return o, utils.DBErr(err)
}

func (r *RankingDB) DeleteOverride(ctx context.Context, applicationID string) error {
	return r.db.WithContext(ctx).Where("application_id = ?", applicationID).Delete(&models.ReviewCutoffOverride{}).Error
}

func (r *RankingDB) DeleteOverrides(ctx context.Context, cycleID, roleID string) error {
	return deleteOverridesQuery(r.db.WithContext(ctx), cycleID, roleID).Delete(&models.ReviewCutoffOverride{}).Error
}

func deleteOverridesQuery(db *gorm.DB, cycleID, roleID string) *gorm.DB {
	apps := db.Session(&gorm.Session{NewDB: true}).Model(&models.Application{}).Select("id").Where("cycle_id = ? AND role_id = ?", cycleID, roleID)
	return db.Where("application_id IN (?)", apps)
}
