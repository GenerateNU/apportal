package draft

import (
	"net/http"

	"github.com/danielgtaylor/huma/v2"
	"gorm.io/gorm"

	"github.com/GenerateNU/apportal/backend/internal/handlers/role"
	"github.com/GenerateNU/apportal/backend/internal/realtime"

	"github.com/GenerateNU/apportal/backend/internal/access"
	"github.com/GenerateNU/apportal/backend/internal/workflow"
)

func Route(api huma.API, db *gorm.DB, broadcaster *realtime.Broadcaster) {
	draftDB := NewDraftDB(db)
	s := &draftService{access: access.NewChecker(db), draftDB: draftDB, roleDB: role.NewRoleDB(db), workflow: workflow.NewService(db), realtime: broadcaster}

	huma.Register(api, huma.Operation{
		OperationID: "get-draft-board",
		Method:      http.MethodGet,
		Path:        "/cycles/{id}/draft",
		Summary:     "The draft board for a cycle and applicant role",
		Description: "Reviewer only. The team order, every pick made, and which slot is on the clock. 404 until a chief opens the board.",
		Tags:        []string{"Draft"},
		Errors:      []int{http.StatusUnauthorized, http.StatusNotFound, http.StatusUnprocessableEntity},
	}, s.board)

	huma.Register(api, huma.Operation{
		OperationID: "list-draft-boards",
		Method:      http.MethodGet,
		Path:        "/cycles/{id}/draft-boards",
		Summary:     "Every opened draft board for a cycle",
		Description: "Reviewer only. The boards get-draft-board returns, for several roles in one request; roles with no board are left out.",
		Tags:        []string{"Draft"},
		Errors:      []int{http.StatusUnauthorized, http.StatusNotFound, http.StatusUnprocessableEntity},
	}, s.boards)

	huma.Register(api, huma.Operation{
		OperationID: "open-draft",
		Method:      http.MethodPost,
		Path:        "/cycles/{id}/draft",
		Summary:     "Open the draft board for a cycle and applicant role",
		Description: "Chief only. Idempotent — opening an existing board returns it rather than failing.",
		Tags:        []string{"Draft"},
		Errors:      []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusUnprocessableEntity},
	}, s.openAndAnnounce)

	huma.Register(api, huma.Operation{
		OperationID: "update-draft",
		Method:      http.MethodPut,
		Path:        "/drafts/{id}",
		Summary:     "Set a draft's status or round count",
		Description: "Chief only. Moving to active starts the picking; rounds may be raised mid-draft but never below the picks already made.",
		Tags:        []string{"Draft"},
		Errors:      []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusUnprocessableEntity},
	}, announceDraft(s, func(in *UpdateDraftInput) string { return in.ID }, s.update))

	huma.Register(api, huma.Operation{
		OperationID: "set-draft-teams",
		Method:      http.MethodPut,
		Path:        "/drafts/{id}/teams",
		Summary:     "Set the draft order",
		Description: "Chief only. In setup the given preference list groups become the seats, in the given order. While the draft is active the order may still be changed, but the set of teams may not: picks already made stay with the team that made them, and the rest of the round goes to the teams yet to pick in it.",
		Tags:        []string{"Draft"},
		Errors:      []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusConflict, http.StatusUnprocessableEntity},
	}, announceDraft(s, func(in *SetDraftTeamsInput) string { return in.ID }, s.setTeams))

	huma.Register(api, huma.Operation{
		OperationID: "set-draft-team-max-picks",
		Method:      http.MethodPut,
		Path:        "/drafts/{id}/teams/{team_id}/max-picks",
		Summary:     "Set how many applicants a team takes",
		Description: "Chief only. A team that reaches its limit drops out of the snake and its remaining slots go away. Null means no limit; the limit can't go below the picks the team already has.",
		Tags:        []string{"Draft"},
		Errors:      []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusConflict, http.StatusUnprocessableEntity},
	}, announceDraft(s, func(in *SetDraftTeamMaxPicksInput) string { return in.ID }, s.setTeamMaxPicks))

	huma.Register(api, huma.Operation{
		OperationID: "set-draft-max-picks",
		Method:      http.MethodPut,
		Path:        "/drafts/{id}/max-picks",
		Summary:     "Set the same limit on every team",
		Description: "Chief only. Like set-draft-team-max-picks for every team at once; refused if any team already has more picks than the limit.",
		Tags:        []string{"Draft"},
		Errors:      []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusConflict, http.StatusUnprocessableEntity},
	}, announceDraft(s, func(in *SetDraftMaxPicksInput) string { return in.ID }, s.setAllMaxPicks))

	huma.Register(api, huma.Operation{
		OperationID: "make-draft-pick",
		Method:      http.MethodPost,
		Path:        "/drafts/{id}/picks",
		Summary:     "Claim an applicant for the team on the clock",
		Description: "Chief only. Fills the lowest open slot unless pick_number names another, and moves the applicant to the accepted stage.",
		Tags:        []string{"Draft"},
		Errors:      []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusConflict, http.StatusUnprocessableEntity},
	}, announceDraft(s, func(in *MakeDraftPickInput) string { return in.ID }, s.pick))

	huma.Register(api, huma.Operation{
		OperationID: "replace-draft-pick",
		Method:      http.MethodPut,
		Path:        "/drafts/{id}/picks/{pick_number}",
		Summary:     "Swap the applicant in a slot that's already been picked",
		Description: "Chief only. Done in place, so the slot never reopens and the team on the clock doesn't change. The outgoing applicant returns to their previous stage and the incoming one moves to accepted.",
		Tags:        []string{"Draft"},
		Errors:      []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusConflict, http.StatusUnprocessableEntity},
	}, announceDraft(s, func(in *ReplaceDraftPickInput) string { return in.ID }, s.replacePick))

	huma.Register(api, huma.Operation{
		OperationID:   "remove-draft-pick",
		Method:        http.MethodDelete,
		Path:          "/drafts/{id}/picks/{pick_number}",
		Summary:       "Empty a slot and undo its stage change",
		Description:   "Chief only. The applicant returns to the stage they were in before the pick, and the slot goes back on the clock.",
		Tags:          []string{"Draft"},
		DefaultStatus: http.StatusNoContent,
		Errors:        []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound},
	}, announceDraft(s, func(in *RemoveDraftPickInput) string { return in.ID }, s.removePick))

	huma.Register(api, huma.Operation{
		OperationID: "finish-draft",
		Method:      http.MethodPost,
		Path:        "/drafts/{id}/finish",
		Summary:     "Turn down everyone the draft didn't pick",
		Description: "Chief only, once the draft is complete. Drafted applicants are already accepted; everyone left in Decisions for the position is rejected, and Decisions closes once nobody's left.",
		Tags:        []string{"Draft"},
		Errors:      []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusConflict},
	}, announceDraft(s, func(in *DraftIDInput) string { return in.ID }, s.finish))

	huma.Register(api, huma.Operation{
		OperationID: "reset-draft",
		Method:      http.MethodPost,
		Path:        "/drafts/{id}/reset",
		Summary:     "Clear every pick and return the board to setup",
		Description: "Chief only. Each applicant goes back to the stage they were in before their pick; the team order is kept, so a rehearsal can be wiped without rebuilding it.",
		Tags:        []string{"Draft"},
		Errors:      []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound},
	}, announceDraft(s, func(in *DraftIDInput) string { return in.ID }, s.reset))

	huma.Register(api, huma.Operation{
		OperationID:   "delete-draft",
		Method:        http.MethodDelete,
		Path:          "/drafts/{id}",
		Summary:       "Delete a draft board",
		Description:   "Chief only. Undoes every pick's stage change, then removes the board, its order, and its picks.",
		Tags:          []string{"Draft"},
		DefaultStatus: http.StatusNoContent,
		Errors:        []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound},
	}, announceDraft(s, func(in *DraftIDInput) string { return in.ID }, s.delete))

	huma.Register(api, huma.Operation{
		OperationID: "release-draft-placements",
		Method:      http.MethodPost,
		Path:        "/drafts/{id}/placements/release",
		Summary:     "Show the placed applicants to every team",
		Description: "Chief only. Every placement slot must be filled. Leads see placements only once they're released.",
		Tags:        []string{"Draft"},
		Errors:      []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusConflict},
	}, s.releasePlacements)

	huma.Register(api, huma.Operation{
		OperationID: "unrelease-draft-placements",
		Method:      http.MethodDelete,
		Path:        "/drafts/{id}/placements/release",
		Summary:     "Hide the placed applicants again",
		Description: "Chief only, before the draft starts, so placements can be changed.",
		Tags:        []string{"Draft"},
		Errors:      []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusConflict},
	}, s.unreleasePlacements)

	huma.Register(api, huma.Operation{
		OperationID: "list-drafted-applications",
		Method:      http.MethodGet,
		Path:        "/cycles/{id}/drafted",
		Summary:     "Which applicants a cycle's drafts have already claimed",
		Description: "Reviewer only. Application id to the team name that took them, for marking them as taken wherever they're still listed.",
		Tags:        []string{"Draft"},
		Errors:      []int{http.StatusUnauthorized},
	}, s.drafted)
}
