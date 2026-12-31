package application

import (
	"context"
	"time"

	"github.com/GenerateNU/apportal/backend/internal/access"
	"github.com/GenerateNU/apportal/backend/internal/models"
)

// CycleStatuses maps each cycle to its status.
func (a *ApplicationDB) CycleStatuses(ctx context.Context, cycleIDs []string) (map[string]models.CycleStatus, error) {
	var rows []struct {
		ID     string
		Status models.CycleStatus
	}
	err := a.db.WithContext(ctx).Model(&models.Cycle{}).Select("id, status").Where("id IN ?", cycleIDs).Scan(&rows).Error
	out := make(map[string]models.CycleStatus, len(rows))
	for _, r := range rows {
		out[r.ID] = r.Status
	}
	return out, err
}

func (a *ApplicationDB) ApplicantDeadlines(ctx context.Context, roleIDs []string) (map[string]time.Time, error) {
	var rows []models.OpeningDeadline
	err := a.db.WithContext(ctx).
		Where("role_id IN ? AND step = ? AND kind = ?", roleIDs, models.StepApplications, models.KindApplicant).
		Find(&rows).Error
	out := make(map[string]time.Time, len(rows))
	for _, d := range rows {
		out[d.RoleID] = d.DueAt
	}
	return out, err
}

func (s *applicationService) fillClosesAt(ctx context.Context, apps []*models.Application) error {
	if len(apps) == 0 {
		return nil
	}
	roles := make([]string, len(apps))
	for i, a := range apps {
		roles[i] = a.RoleID
	}
	due, err := s.applicationDB.ApplicantDeadlines(ctx, roles)
	if err != nil {
		return err
	}
	for _, a := range apps {
		if d, ok := due[a.RoleID]; ok {
			a.ClosesAt = &d
		}
	}
	return nil
}

// ownerView shows an applicant none of the pipeline: staff tags never, and
// only "submitted" until the cycle closes, when the outcome appears.
func (s *applicationService) ownerView(ctx context.Context, apps ...*models.Application) error {
	staff := map[string]bool{}
	var cycles []string
	for _, a := range apps {
		if _, seen := staff[a.CycleID]; seen {
			continue
		}
		c, err := s.access.Cycle(ctx, a.CycleID)
		if err != nil {
			return err
		}
		staff[a.CycleID] = c.Allows(access.ReviewCycle)
		cycles = append(cycles, a.CycleID)
	}
	if len(cycles) == 0 {
		return nil
	}
	statuses, err := s.applicationDB.CycleStatuses(ctx, cycles)
	if err != nil {
		return err
	}
	for _, a := range apps {
		if staff[a.CycleID] {
			continue
		}
		a.TagIDs = []string{}
		a.ReturnerKind = nil
		a.Returner, a.RoleReturner = false, false
		switch a.Stage {
		case models.StageDraft, models.StageWithdrawn:
		case models.StageAccepted, models.StageRejected:
			if st := statuses[a.CycleID]; st != models.CycleClosed && st != models.CycleArchived {
				a.Stage = models.StageSubmitted
			}
		default:
			a.Stage = models.StageSubmitted
		}
	}
	return nil
}
