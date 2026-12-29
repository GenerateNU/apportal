package interviewboard

import (
	"context"

	"github.com/GenerateNU/apportal/backend/internal/access"
	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/utils"
)

type RatingInterviewer struct {
	NUID     string `json:"nuid"`
	FullName string `json:"full_name"`
}

type InterviewRatingRow struct {
	ApplicationID string                  `json:"application_id"`
	RouteOption   string                  `json:"route_option" doc:"The discipline this interview is for; empty when the applicant has one interview"`
	FullName      string                  `json:"full_name"`
	RoleID        string                  `json:"role_id"`
	Stage         models.ApplicationStage `json:"stage"`
	Rating        *models.InterviewRating `json:"rating,omitempty"`
	Done          bool                    `json:"done" doc:"Interview submitted"`
	Interviewers  []RatingInterviewer     `json:"interviewers"`
}

type RatingsInput struct {
	ID string `path:"id" doc:"Cycle ID"`
}

type RatingsOutput struct {
	Body struct {
		Rows []InterviewRatingRow `json:"rows"`
	}
}

func (s *interviewBoardService) ratings(ctx context.Context, in *RatingsInput) (*RatingsOutput, error) {
	if err := utils.RequireUUIDs("cycle id", in.ID); err != nil {
		return nil, err
	}
	if err := s.gate.CanCycle(ctx, access.ReviewCycle, in.ID); err != nil {
		return nil, err
	}
	db := s.db.WithContext(ctx)
	rows, _, err := boardApplicants(db, in.ID, "", true, 0, nil)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	if rows, err = interviewRows(db, rows); err != nil {
		return nil, utils.StoreErr(err)
	}
	out := &RatingsOutput{}
	out.Body.Rows = make([]InterviewRatingRow, 0, len(rows))
	if len(rows) == 0 {
		return out, nil
	}
	ids := make([]string, len(rows))
	for i, r := range rows {
		ids[i] = r.ApplicationID
	}
	interviewers, err := boardPeople(db, "interviewers", "interviewer_nuid", "FALSE", ids)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	states, err := interviewStates(db, ids)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	for _, r := range rows {
		k := unitKey(r.ApplicationID, r.RouteOption)
		st := states[k]
		row := InterviewRatingRow{
			ApplicationID: r.ApplicationID, RouteOption: r.RouteOption, FullName: r.FullName, RoleID: r.RoleID, Stage: r.Stage,
			Rating: st.Rating, Done: st.Done, Interviewers: []RatingInterviewer{},
		}
		for _, p := range interviewers[k] {
			row.Interviewers = append(row.Interviewers, RatingInterviewer{NUID: p.NUID, FullName: p.FullName})
		}
		out.Body.Rows = append(out.Body.Rows, row)
	}
	return out, nil
}
