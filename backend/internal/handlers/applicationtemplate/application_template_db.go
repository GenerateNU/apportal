package applicationtemplate

import (
	"context"
	"errors"
	"time"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/utils"
	"github.com/GenerateNU/apportal/backend/internal/workflow"
)

type ApplicationTemplateDB struct {
	db *gorm.DB
}

func NewApplicationTemplateDB(db *gorm.DB) *ApplicationTemplateDB {
	return &ApplicationTemplateDB{db: db}
}

// GetOrCreateApplicationTemplate fetches the (cycle, role) template, creating
// it titled "<role name> Application" on first access so callers never see a missing row.
func (a *ApplicationTemplateDB) GetOrCreateApplicationTemplate(ctx context.Context, cycleID, roleID string) (models.ApplicationTemplate, error) {
	db := a.db.WithContext(ctx)
	var template models.ApplicationTemplate
	err := db.Where("cycle_id = ? AND role_id = ?", cycleID, roleID).Take(&template).Error
	if !errors.Is(err, gorm.ErrRecordNotFound) {
		return template, err
	}

	var roleName string
	if err := db.Model(&models.Role{}).Where("id = ?", roleID).Pluck("name", &roleName).Error; err != nil {
		return template, err
	}
	template = models.ApplicationTemplate{CycleID: cycleID, RoleID: roleID, Title: roleName + " Application"}
	res := db.Select("cycle_id", "role_id", "title").
		Clauses(clause.OnConflict{DoNothing: true}, clause.Returning{}).
		Create(&template)
	if res.Error != nil || res.RowsAffected > 0 {
		return template, res.Error
	}

	// Lost a race with a concurrent create; read what the other writer inserted.
	template = models.ApplicationTemplate{}
	err = db.Where("cycle_id = ? AND role_id = ?", cycleID, roleID).Take(&template).Error
	return template, err
}

// ListCycleApplicationTemplates returns one template per role of the cycle,
// creating the default-titled draft for any role that has none yet.
func (a *ApplicationTemplateDB) ListCycleApplicationTemplates(ctx context.Context, cycleID string) ([]models.ApplicationTemplate, error) {
	templates := []models.ApplicationTemplate{}
	err := a.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := createMissingCycleTemplates(tx, cycleID).Error; err != nil {
			return err
		}
		if err := cycleTemplatesQuery(tx, cycleID).Find(&templates).Error; err != nil {
			return err
		}
		return workflow.FillTemplates(tx, templates, time.Now())
	})
	return templates, err
}

func cycleTemplatesQuery(db *gorm.DB, cycleID string) *gorm.DB {
	return db.Table("application_templates AS at").
		Select("at.*").
		Joins("JOIN roles r ON r.id = at.role_id").
		Where("at.cycle_id = ?", cycleID).
		Order("r.created_at")
}

func createMissingCycleTemplates(db *gorm.DB, cycleID string) *gorm.DB {
	return db.Exec(`INSERT INTO application_templates (cycle_id, role_id, title)
SELECT r.cycle_id, r.id, r.name || ' Application'
FROM roles r
WHERE r.cycle_id = ?
ON CONFLICT DO NOTHING`, cycleID)
}

// ListOpenApplicationTemplates returns the templates live for applicants: the
// template and its cycle are both open and the template hasn't closed.
func (a *ApplicationTemplateDB) ListOpenApplicationTemplates(ctx context.Context) ([]models.ApplicationTemplate, error) {
	templates := []models.ApplicationTemplate{}
	q := a.db.WithContext(ctx).Table("application_templates AS at").
		Select("at.*").
		Joins("JOIN cycles c ON c.id = at.cycle_id").
		Joins("JOIN roles r ON r.id = at.role_id").
		Where("c.status = ?", models.CycleOpen)
	err := workflow.AcceptingApplications(q, "at").
		Order("c.created_at DESC").Order("r.created_at").
		Find(&templates).Error
	if err != nil {
		return nil, err
	}
	if err := a.fillQuestionCounts(ctx, templates); err != nil {
		return nil, err
	}
	return templates, workflow.FillTemplates(a.db.WithContext(ctx), templates, time.Now())
}

func (a *ApplicationTemplateDB) fillQuestionCounts(ctx context.Context, templates []models.ApplicationTemplate) error {
	if len(templates) == 0 {
		return nil
	}
	cycleIDs := make([]string, 0, len(templates))
	for _, t := range templates {
		cycleIDs = append(cycleIDs, t.CycleID)
	}
	var rows []struct {
		CycleID string
		RoleID  *string
		N       int
	}
	if err := a.db.WithContext(ctx).Table("questions").
		Select("cycle_id, role_id, count(*) AS n").
		Where("cycle_id IN ?", cycleIDs).
		Group("cycle_id, role_id").
		Scan(&rows).Error; err != nil {
		return err
	}
	counts := map[[2]string]int{}
	for _, r := range rows {
		role := ""
		if r.RoleID != nil {
			role = *r.RoleID
		}
		counts[[2]string{r.CycleID, role}] = r.N
	}
	for i := range templates {
		n := counts[[2]string{templates[i].CycleID, ""}] + counts[[2]string{templates[i].CycleID, templates[i].RoleID}]
		templates[i].QuestionCount = &n
	}
	return nil
}

func (a *ApplicationTemplateDB) FillTimeline(ctx context.Context, t *models.ApplicationTemplate) error {
	one := []models.ApplicationTemplate{*t}
	if err := workflow.FillTemplates(a.db.WithContext(ctx), one, time.Now()); err != nil {
		return err
	}
	*t = one[0]
	return nil
}

func (a *ApplicationTemplateDB) UpdateApplicationTemplate(ctx context.Context, cycleID, roleID string, in ApplicationTemplateUpdate) (models.ApplicationTemplate, error) {
	updates := map[string]any{}
	utils.SetIf(updates, "title", in.Title)
	utils.SetIf(updates, "description", in.Description)
	utils.SetIf(updates, "instructions", in.Instructions)
	return utils.UpdateReturning[models.ApplicationTemplate](a.db.WithContext(ctx), updates,
		"cycle_id = ? AND role_id = ?", cycleID, roleID)
}
