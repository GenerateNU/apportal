package cycle

import (
	"context"
	"slices"

	"github.com/danielgtaylor/huma/v2"

	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/utils"
	"github.com/GenerateNU/apportal/backend/internal/workflow"

	"github.com/GenerateNU/apportal/backend/internal/access"
)

type cycleService struct {
	access   *access.Checker
	cycleDB  *CycleDB
	workflow *workflow.Service
}

func (s *cycleService) create(ctx context.Context, in *CreateCycleInput) (*CycleOutput, error) {
	if err := access.RequireAdmin(ctx); err != nil {
		return nil, err
	}
	if in.Body.BranchID == "" {
		return nil, huma.Error422UnprocessableEntity("branch_id is required")
	}
	appType := in.Body.ApplicationType
	if appType == "" {
		appType = models.ApplicationTypeMember
	}
	if !appType.Valid() {
		return nil, huma.Error422UnprocessableEntity("invalid application_type")
	}

	cycle, err := s.cycleDB.CreateCycle(ctx, CycleCreate{
		BranchID:        in.Body.BranchID,
		Name:            in.Body.Name,
		Status:          models.CycleDraft,
		ApplicationType: appType,
		OpensAt:         in.Body.OpensAt,
		ClosesAt:        in.Body.ClosesAt,
	})
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	return &CycleOutput{Body: cycle}, nil
}

func (s *cycleService) list(ctx context.Context, in *ListCyclesInput) (*CyclesOutput, error) {
	filter := CycleFilter{BranchID: in.BranchID, Listable: s.access.ListableCycles(ctx)}
	if in.Status != "" {
		parsed := models.CycleStatus(in.Status)
		if !parsed.Valid() {
			return nil, huma.Error422UnprocessableEntity("invalid status")
		}
		filter.Status = parsed
	}

	cycles, err := s.cycleDB.ListCycles(ctx, filter)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	return &CyclesOutput{Body: cycles}, nil
}

func (s *cycleService) templateSummary(ctx context.Context, in *CycleIDInput) (*CycleTemplateSummaryOutput, error) {
	if err := s.access.CanCycle(ctx, access.ReviewCycle, in.ID); err != nil {
		return nil, err
	}
	summaries, err := s.cycleDB.CycleRoleSummaries(ctx, []string{in.ID})
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	return &CycleTemplateSummaryOutput{Body: summaries}, nil
}

// templateSummaries skips cycles the caller can't review rather than failing the batch.
func (s *cycleService) templateSummaries(ctx context.Context, in *TemplateSummariesInput) (*CycleTemplateSummaryOutput, error) {
	requested := utils.SplitIDs(in.CycleIDs)
	if len(requested) > maxBulkCycles {
		return nil, huma.Error422UnprocessableEntity("too many cycle_ids")
	}
	var visible []string
	if len(requested) > 0 {
		if err := s.access.VisibleCycleIDs(ctx, access.Review).Where("c.id IN ?", requested).Pluck("c.id", &visible).Error; err != nil {
			return nil, utils.StoreErr(err)
		}
	}
	ids := slices.DeleteFunc(requested, func(id string) bool { return !slices.Contains(visible, id) })
	summaries, err := s.cycleDB.CycleRoleSummaries(ctx, ids)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	return &CycleTemplateSummaryOutput{Body: summaries}, nil
}

func (s *cycleService) get(ctx context.Context, in *CycleIDInput) (*CycleOutput, error) {
	cycle, err := s.cycleDB.GetCycle(ctx, in.ID, CycleFilter{Listable: s.access.ListableCycles(ctx)})
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	return &CycleOutput{Body: cycle}, nil
}

func (s *cycleService) update(ctx context.Context, in *UpdateCycleInput) (*CycleOutput, error) {
	if err := access.RequireAdmin(ctx); err != nil {
		return nil, err
	}
	if in.Body.ApplicationType != nil && !in.Body.ApplicationType.Valid() {
		return nil, huma.Error422UnprocessableEntity("invalid application_type")
	}

	if in.Body.Status != nil {
		current, err := s.cycleDB.GetCycle(ctx, in.ID, CycleFilter{})
		if err != nil {
			return nil, utils.StoreErr(err)
		}
		if current.Status == models.CycleClosed && *in.Body.Status == models.CycleOpen {
			err = s.workflow.AdminOverride(ctx, in.ID, models.StepDecisions, "",
				huma.Error409Conflict("Reopening a closed cycle lets its applicants and work change again"))
		} else {
			err = archiveOnly(current.Status, *in.Body.Status)
		}
		if err != nil {
			return nil, err
		}
	}
	cycle, err := s.cycleDB.UpdateCycle(ctx, in.ID, CycleUpdate{
		Name:            in.Body.Name,
		Status:          in.Body.Status,
		ApplicationType: in.Body.ApplicationType,
		OpensAt:         in.Body.OpensAt,
		ClosesAt:        in.Body.ClosesAt,
	})
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	return &CycleOutput{Body: cycle}, nil
}

// archiveOnly keeps open and close on the workflow: releasing applications opens a cycle and closing it is a workflow action.
func archiveOnly(from, to models.CycleStatus) error {
	switch {
	case !to.Valid():
		return huma.Error422UnprocessableEntity("invalid status")
	case from == to:
		return nil
	case from == models.CycleClosed && to == models.CycleArchived, from == models.CycleArchived && to == models.CycleClosed:
		return nil
	}
	return huma.Error409Conflict("only a closed cycle can be archived, restored or reopened; open and close a cycle from its workflow")
}
