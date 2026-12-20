package chiefreview

import (
	"context"
	"strings"

	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/utils"
	"github.com/danielgtaylor/huma/v2"

	"github.com/GenerateNU/apportal/backend/internal/access"
	"github.com/GenerateNU/apportal/backend/internal/workflow"
)

type chiefReviewService struct {
	access        *access.Checker
	chiefReviewDB *ChiefReviewDB
	workflow      *workflow.Service
}

// readableIDs parses a comma-separated id list and keeps those the caller may see.
func readableIDs(ctx context.Context, checker *access.Checker, raw string) ([]string, error) {
	ids := make([]string, 0, 8)
	for _, id := range strings.Split(raw, ",") {
		if id = strings.TrimSpace(id); id != "" {
			ids = append(ids, id)
		}
	}
	if len(ids) == 0 {
		return nil, nil
	}
	if len(ids) > utils.MaxBulkApplications {
		return nil, huma.Error422UnprocessableEntity("too many application_ids")
	}
	r, err := checker.Readable(ctx, ids, access.Manage, workflow.WorkChiefReview)
	if err != nil {
		return nil, err
	}
	return r.IDs, nil
}

func (s *chiefReviewService) listBulk(ctx context.Context, in *ListChiefReviewsBulkInput) (*ChiefReviewsOutput, error) {
	ids, err := readableIDs(ctx, s.access, in.ApplicationIDs)
	if err != nil {
		return nil, err
	}
	if len(ids) == 0 {
		return &ChiefReviewsOutput{Body: []models.ChiefReviewDetail{}}, nil
	}
	items, err := s.chiefReviewDB.ListChiefReviewsForApplications(ctx, ids)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	return &ChiefReviewsOutput{Body: items}, nil
}

func (s *chiefReviewService) upsert(ctx context.Context, in *UpsertChiefReviewInput) (*ChiefReviewOutput, error) {
	if err := s.access.CanApplication(ctx, access.ManageApplication, in.ID); err != nil {
		return nil, err
	}
	if in.Body.Vote != nil && !in.Body.Vote.Valid() {
		return nil, huma.Error422UnprocessableEntity("invalid vote")
	}
	if err := s.workflow.RequireWorkEditable(ctx, in.ID, workflow.WorkChiefReview); err != nil {
		return nil, err
	}
	review, err := s.chiefReviewDB.UpsertChiefReview(ctx, ChiefReviewUpsert{
		ApplicationID: in.ID,
		ReviewerNUID:  utils.CurrentActor(ctx).NUID,
		Vote:          in.Body.Vote,
	})
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	return &ChiefReviewOutput{Body: review}, nil
}

func (s *chiefReviewService) list(ctx context.Context, in *utils.ApplicationScopedInput) (*ChiefReviewsOutput, error) {
	r, err := s.access.CanRead(ctx, in.ID, access.ManageApplication, access.Manage, workflow.WorkChiefReview)
	if err != nil {
		return nil, err
	}
	if !r.Has(in.ID) {
		return &ChiefReviewsOutput{Body: []models.ChiefReviewDetail{}}, nil
	}
	items, err := s.chiefReviewDB.ListChiefReviews(ctx, in.ID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	return &ChiefReviewsOutput{Body: items}, nil
}
