package draft

import (
	"context"
	"errors"
	"fmt"
	"slices"

	"github.com/danielgtaylor/huma/v2"

	"github.com/GenerateNU/apportal/backend/internal/handlers/role"
	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/realtime"
	"github.com/GenerateNU/apportal/backend/internal/utils"

	"github.com/GenerateNU/apportal/backend/internal/access"
	"github.com/GenerateNU/apportal/backend/internal/workflow"
)

// draftService runs the snake draft: one board per (cycle, applicant role),
// teams are preference_lists groups, and a single operator drives it. Reads
// are open to the cycle's reviewers so the room can follow along; writes need
// Manage on the cycle.
type draftService struct {
	access   *access.Checker
	draftDB  *DraftDB
	roleDB   *role.RoleDB
	workflow *workflow.Service
	realtime *realtime.Broadcaster
}

func (s *draftService) requireDraftEditable(ctx context.Context, draftID string) error {
	draft, err := s.draftDB.GetDraftByID(ctx, draftID)
	if err != nil {
		return utils.StoreErr(err)
	}
	if draft.Status == models.DraftComplete {
		left, err := s.draftDB.CountUndecided(ctx, draft.CycleID, draft.RoleID)
		if err != nil {
			return utils.StoreErr(err)
		}
		if left == 0 {
			return huma.Error409Conflict("This draft is finalized.")
		}
	}
	roles, err := s.boardRoles(ctx, draft.CycleID, draft.RoleID)
	if err != nil {
		return err
	}
	for _, r := range roles {
		if err := s.workflow.RequireOpeningWorkEditable(ctx, draft.CycleID, r, workflow.WorkDraft); err != nil {
			return err
		}
	}
	return nil
}

func (s *draftService) boardRoles(ctx context.Context, cycleID string, roleID *string) ([]string, error) {
	if roleID != nil {
		return []string{*roleID}, nil
	}
	roles, err := s.roleDB.ListCycleRoles(ctx, cycleID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	ids := make([]string, len(roles))
	for i, r := range roles {
		ids[i] = r.ID
	}
	return ids, nil
}

// maxDraftRounds bounds the board so one bad number can't render thousands of
// empty slots.
const (
	maxDraftRounds = 50
	maxBoardRoles  = 50
)

func (s *draftService) board(ctx context.Context, in *DraftScopedInput) (*DraftBoardOutput, error) {
	if err := role.ParseRoleID(in.RoleID); err != nil {
		return nil, err
	}
	if err := s.access.CanCycle(ctx, access.ReviewCycle, in.ID); err != nil {
		return nil, err
	}
	draft, err := s.draftDB.GetDraft(ctx, in.ID, in.RoleID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	board, err := s.draftDB.DraftBoard(ctx, draft)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	if !s.managesCycle(ctx, in.ID) {
		board = withoutUnreleased(board)
	}
	return &DraftBoardOutput{Body: board}, nil
}

func (s *draftService) boards(ctx context.Context, in *ListDraftBoardsInput) (*DraftBoardsOutput, error) {
	roleIDs, err := utils.UUIDList("role_ids", utils.SplitIDs(in.RoleIDs))
	if err != nil {
		return nil, err
	}
	if len(roleIDs) > maxBoardRoles {
		return nil, huma.Error422UnprocessableEntity("too many role_ids")
	}
	if err := s.access.CanCycle(ctx, access.ReviewCycle, in.ID); err != nil {
		return nil, err
	}
	boards, err := s.draftDB.DraftBoards(ctx, in.ID, roleIDs)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	if !s.managesCycle(ctx, in.ID) {
		for i := range boards {
			boards[i] = withoutUnreleased(boards[i])
		}
	}
	return &DraftBoardsOutput{Body: boards}, nil
}

func (s *draftService) open(ctx context.Context, in *OpenDraftInput) (*DraftOutput, error) {
	if err := s.access.CanCycle(ctx, access.ManageCycle, in.ID); err != nil {
		return nil, err
	}
	var roleID *string
	switch {
	case in.Body.AllRoles && in.Body.RoleID != "":
		return nil, huma.Error422UnprocessableEntity("send role_id or all_roles, not both")
	case !in.Body.AllRoles:
		if err := role.ParseRoleID(in.Body.RoleID); err != nil {
			return nil, err
		}
		roleID = &in.Body.RoleID
	}
	roles, err := s.boardRoles(ctx, in.ID, roleID)
	if err != nil {
		return nil, err
	}
	if len(roles) == 0 {
		return nil, huma.Error422UnprocessableEntity("this cycle has no positions to draft")
	}
	for _, r := range roles {
		if err := s.workflow.RequireOpeningWorkEditable(ctx, in.ID, r, workflow.WorkDraft); err != nil {
			return nil, err
		}
		if err := s.workflow.RequirePreferenceListClosed(ctx, in.ID, r); err != nil {
			return nil, err
		}
	}
	rounds := in.Body.Rounds
	if rounds == 0 {
		rounds = 1
	}
	if rounds > maxDraftRounds {
		return nil, huma.Error422UnprocessableEntity("rounds is too large")
	}
	perTeam := in.Body.PlacementsPerTeam
	if perTeam == 0 {
		perTeam = defaultPlacementsPerTeam
	}
	if perTeam > maxDraftRounds {
		return nil, huma.Error422UnprocessableEntity("placements per team is too large")
	}
	if roleID != nil {
		if err := role.RequireCycleRole(ctx, s.roleDB, in.ID, *roleID); err != nil {
			return nil, err
		}
	}
	draft, err := s.draftDB.CreateDraft(ctx, in.ID, roleID, rounds, in.Body.PlacementsEnabled, perTeam, utils.CurrentActor(ctx).NUID)
	switch {
	case errors.Is(err, ErrPerRoleBoardsExist):
		return nil, huma.Error409Conflict("positions already have their own boards; delete them to draft every position together")
	case errors.Is(err, ErrAllRolesBoardExists):
		return nil, huma.Error409Conflict("this cycle drafts every position together on one board")
	case err != nil:
		return nil, utils.StoreErr(err)
	}
	return &DraftOutput{Body: draft}, nil
}

func (s *draftService) update(ctx context.Context, in *UpdateDraftInput) (*DraftOutput, error) {
	if err := s.access.CanCycleOf(ctx, access.ManageCycle, "drafts", in.ID); err != nil {
		return nil, err
	}
	if err := s.requireDraftEditable(ctx, in.ID); err != nil {
		return nil, err
	}
	if in.Body.Status != nil && !in.Body.Status.Valid() {
		return nil, huma.Error422UnprocessableEntity("status must be 'setup', 'active', or 'complete'")
	}
	if in.Body.Rounds != nil && *in.Body.Rounds > maxDraftRounds {
		return nil, huma.Error422UnprocessableEntity("rounds is too large")
	}
	if in.Body.PlacementsPerTeam != nil && *in.Body.PlacementsPerTeam > maxDraftRounds {
		return nil, huma.Error422UnprocessableEntity("placements per team is too large")
	}
	draft, err := s.draftDB.GetDraftByID(ctx, in.ID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	picks, err := s.draftDB.ListDraftPicks(ctx, draft.ID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	teams, err := s.draftDB.ListDraftTeams(ctx, draft.ID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	next := draft
	if in.Body.PlacementsEnabled != nil && *in.Body.PlacementsEnabled != draft.PlacementsEnabled {
		if draft.Status != models.DraftSetup || draft.PlacementsReleasedAt != nil {
			return nil, huma.Error409Conflict("placements can only be turned on or off before they're released")
		}
		if !*in.Body.PlacementsEnabled && len(picks) > 0 {
			return nil, huma.Error409Conflict("remove the placed applicants before turning placements off")
		}
		next.PlacementsEnabled = *in.Body.PlacementsEnabled
	}
	if in.Body.PlacementsPerTeam != nil && *in.Body.PlacementsPerTeam != draft.PlacementsPerTeam {
		if draft.Status != models.DraftSetup || draft.PlacementsReleasedAt != nil {
			return nil, huma.Error409Conflict("placements per team can only change before they're released")
		}
		next.PlacementsPerTeam = *in.Body.PlacementsPerTeam
		if placedBeyondSlots(next, len(teams), picks) {
			return nil, huma.Error409Conflict("remove the placed applicants beyond the new count first")
		}
	}
	if in.Body.Rounds != nil {
		next.Rounds = *in.Body.Rounds
	}
	if len(teams) > 0 {
		highest := 0
		for _, p := range picks {
			if p.PickNumber > highest {
				highest = p.PickNumber
			}
		}
		if totalRounds(next)*len(teams) < highest {
			return nil, huma.Error422UnprocessableEntity("rounds would cut off picks already made")
		}
	}
	change := DraftUpdate{
		Status:            in.Body.Status,
		Rounds:            in.Body.Rounds,
		PlacementsEnabled: in.Body.PlacementsEnabled,
		PlacementsPerTeam: in.Body.PlacementsPerTeam,
	}
	starting := in.Body.Status != nil && *in.Body.Status == models.DraftActive && draft.Status == models.DraftSetup
	if !starting {
		updated, err := s.draftDB.UpdateDraft(ctx, in.ID, change)
		if err != nil {
			return nil, utils.StoreErr(err)
		}
		return &DraftOutput{Body: updated}, nil
	}
	if next.PlacementsEnabled {
		if !placementsFilled(next, len(teams), picks) {
			return nil, huma.Error409Conflict(fmt.Sprintf("place %d applicants on every team before starting", placementRounds(next)))
		}
		if draft.PlacementsReleasedAt == nil {
			return nil, huma.Error409Conflict("release the placements to the teams before starting")
		}
	}
	updated, err := s.draftDB.StartDraft(ctx, in.ID, change)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	return &DraftOutput{Body: updated}, nil
}

func (s *draftService) setTeams(ctx context.Context, in *SetDraftTeamsInput) (*DraftBoardOutput, error) {
	if err := s.access.CanCycleOf(ctx, access.ManageCycle, "drafts", in.ID); err != nil {
		return nil, err
	}
	if err := s.requireDraftEditable(ctx, in.ID); err != nil {
		return nil, err
	}
	draft, err := s.draftDB.GetDraftByID(ctx, in.ID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	// Mid-draft the order can still be corrected, but the team set can't:
	// dropping a team cascades its picks away, losing the stage changes they
	// made. A pick already made keeps the team that made it (see
	// SlotOwners), so reordering only moves who's up next.
	picks, err := s.draftDB.ListDraftPicks(ctx, draft.ID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	switch {
	case draft.Status == models.DraftComplete:
		return nil, huma.Error409Conflict("a completed draft's order can't be changed")
	case draft.Status == models.DraftActive || len(picks) > 0:
		existing, err := s.draftDB.ListDraftTeams(ctx, in.ID)
		if err != nil {
			return nil, utils.StoreErr(err)
		}
		if !sameTeams(existing, in.Body.PreferenceListIDs) {
			if !keepsTeams(existing, in.Body.PreferenceListIDs) {
				return nil, huma.Error409Conflict("teams can't be removed once picking has started; they can only be reordered")
			}
			if err := s.workflow.AdminOverride(ctx, draft.CycleID, models.StepDecisions, "",
				huma.Error409Conflict("Adding a team after picking has started changes who's up next")); err != nil {
				return nil, err
			}
		}
	}
	if err := s.draftDB.SetDraftTeams(ctx, in.ID, in.Body.PreferenceListIDs); err != nil {
		return nil, utils.StoreErr(err)
	}
	board, err := s.draftDB.DraftBoard(ctx, draft)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	return &DraftBoardOutput{Body: board}, nil
}

func (s *draftService) setTeamMaxPicks(ctx context.Context, in *SetDraftTeamMaxPicksInput) (*DraftBoardOutput, error) {
	return s.setMaxPicks(ctx, in.ID, func(draftID string) error {
		return s.draftDB.SetTeamMaxPicks(ctx, draftID, in.TeamID, in.Body.MaxPicks)
	})
}

func (s *draftService) setAllMaxPicks(ctx context.Context, in *SetDraftMaxPicksInput) (*DraftBoardOutput, error) {
	return s.setMaxPicks(ctx, in.ID, func(draftID string) error {
		return s.draftDB.SetAllTeamsMaxPicks(ctx, draftID, in.Body.MaxPicks)
	})
}

func (s *draftService) setMaxPicks(ctx context.Context, id string, set func(draftID string) error) (*DraftBoardOutput, error) {
	if err := s.access.CanCycleOf(ctx, access.ManageCycle, "drafts", id); err != nil {
		return nil, err
	}
	if err := s.requireDraftEditable(ctx, id); err != nil {
		return nil, err
	}
	draft, err := s.draftDB.GetDraftByID(ctx, id)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	if draft.Status == models.DraftComplete {
		return nil, huma.Error409Conflict("reopen the draft to change a team's limit")
	}
	if err := set(draft.ID); err != nil {
		if errors.Is(err, ErrBelowPicksMade) {
			return nil, huma.Error422UnprocessableEntity("a team already has more picks than that; remove some first")
		}
		return nil, utils.StoreErr(err)
	}
	board, err := s.draftDB.DraftBoard(ctx, draft)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	return &DraftBoardOutput{Body: board}, nil
}

// sameTeams reports whether ids names exactly the teams already seated, in
// any order.
// keepsTeams is true when ids still seats every existing team: adding never drops a pick.
func keepsTeams(existing []models.DraftTeamDetail, ids []string) bool {
	for _, t := range existing {
		if !slices.Contains(ids, t.PreferenceListID) {
			return false
		}
	}
	return true
}

func sameTeams(existing []models.DraftTeamDetail, ids []string) bool {
	if len(existing) != len(ids) {
		return false
	}
	seated := make(map[string]bool, len(existing))
	for _, t := range existing {
		seated[t.PreferenceListID] = true
	}
	for _, id := range ids {
		if !seated[id] {
			return false
		}
		delete(seated, id)
	}
	return len(seated) == 0
}

func (s *draftService) pick(ctx context.Context, in *MakeDraftPickInput) (*DraftPickOutput, error) {
	if err := s.access.CanCycleOf(ctx, access.ManageCycle, "drafts", in.ID); err != nil {
		return nil, err
	}
	if err := s.requireDraftEditable(ctx, in.ID); err != nil {
		return nil, err
	}
	if in.Body.ApplicationID == "" {
		return nil, huma.Error422UnprocessableEntity("application_id is required")
	}
	draft, err := s.draftDB.GetDraftByID(ctx, in.ID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	if draft.Status == models.DraftSetup {
		if err := s.requirePlacementSlot(ctx, draft, in.Body.PickNumber); err != nil {
			return nil, err
		}
	} else if draft.Status != models.DraftActive {
		return nil, huma.Error409Conflict("the draft isn't active")
	}
	pick, err := s.draftDB.MakeDraftPick(ctx, draft, in.Body.PickNumber, in.Body.ApplicationID, utils.CurrentActor(ctx).NUID)
	if err != nil {
		if errors.Is(err, ErrDraftSlotTaken) {
			return nil, huma.Error409Conflict("that slot has already been filled")
		}
		return nil, utils.StoreErr(err)
	}
	return &DraftPickOutput{Body: pick}, nil
}

func (s *draftService) replacePick(ctx context.Context, in *ReplaceDraftPickInput) (*DraftPickOutput, error) {
	if err := s.access.CanCycleOf(ctx, access.ManageCycle, "drafts", in.ID); err != nil {
		return nil, err
	}
	if err := s.requireDraftEditable(ctx, in.ID); err != nil {
		return nil, err
	}
	if in.Body.ApplicationID == "" {
		return nil, huma.Error422UnprocessableEntity("application_id is required")
	}
	draft, err := s.draftDB.GetDraftByID(ctx, in.ID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	if err := s.requireSlotChangeable(ctx, draft, in.PickNumber); err != nil {
		return nil, err
	}
	pick, err := s.draftDB.ReplaceDraftPick(ctx, draft, in.PickNumber, in.Body.ApplicationID, utils.CurrentActor(ctx).NUID)
	if err != nil {
		switch {
		case errors.Is(err, ErrNoChange):
			// Re-picking the applicant already in the slot is a no-op, not a
			// failure — hand back the slot as it stands.
			picks, listErr := s.draftDB.ListDraftPicks(ctx, draft.ID)
			if listErr != nil {
				return nil, utils.StoreErr(listErr)
			}
			for _, p := range picks {
				if p.PickNumber == in.PickNumber {
					return &DraftPickOutput{Body: p.DraftPick}, nil
				}
			}
			return nil, huma.Error404NotFound("not found")
		case errors.Is(err, ErrDraftAlreadyPicked):
			return nil, huma.Error409Conflict("that applicant is already picked in another slot")
		}
		return nil, utils.StoreErr(err)
	}
	return &DraftPickOutput{Body: pick}, nil
}

func (s *draftService) removePick(ctx context.Context, in *RemoveDraftPickInput) (*struct{}, error) {
	if err := s.access.CanCycleOf(ctx, access.ManageCycle, "drafts", in.ID); err != nil {
		return nil, err
	}
	if err := s.requireDraftEditable(ctx, in.ID); err != nil {
		return nil, err
	}
	draft, err := s.draftDB.GetDraftByID(ctx, in.ID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	if err := s.requireSlotChangeable(ctx, draft, in.PickNumber); err != nil {
		return nil, err
	}
	if err := s.draftDB.RemoveDraftPick(ctx, in.ID, in.PickNumber); err != nil {
		return nil, utils.StoreErr(err)
	}
	return nil, nil
}

func (s *draftService) reset(ctx context.Context, in *DraftIDInput) (*DraftBoardOutput, error) {
	if err := s.access.CanCycleOf(ctx, access.ManageCycle, "drafts", in.ID); err != nil {
		return nil, err
	}
	if err := s.requireDraftEditable(ctx, in.ID); err != nil {
		return nil, err
	}
	if err := s.draftDB.ResetDraft(ctx, in.ID); err != nil {
		return nil, utils.StoreErr(err)
	}
	draft, err := s.draftDB.GetDraftByID(ctx, in.ID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	board, err := s.draftDB.DraftBoard(ctx, draft)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	return &DraftBoardOutput{Body: board}, nil
}

func (s *draftService) delete(ctx context.Context, in *DraftIDInput) (*struct{}, error) {
	if err := s.access.CanCycleOf(ctx, access.ManageCycle, "drafts", in.ID); err != nil {
		return nil, err
	}
	if err := s.requireDraftEditable(ctx, in.ID); err != nil {
		return nil, err
	}
	if err := s.draftDB.DeleteDraft(ctx, in.ID); err != nil {
		return nil, utils.StoreErr(err)
	}
	return nil, nil
}

func (s *draftService) drafted(ctx context.Context, in *utils.CycleScopedInput) (*DraftedApplicationsOutput, error) {
	if err := s.access.CanCycle(ctx, access.ReviewCycle, in.ID); err != nil {
		return nil, err
	}
	taken, err := s.draftDB.DraftedApplicationIDs(ctx, in.ID, s.managesCycle(ctx, in.ID))
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	return &DraftedApplicationsOutput{Body: taken}, nil
}

// finish turns down everyone the draft didn't pick for its position, which closes Decisions once nobody's left.
func (s *draftService) finish(ctx context.Context, in *DraftIDInput) (*FinishDraftOutput, error) {
	if err := s.access.CanCycleOf(ctx, access.ManageCycle, "drafts", in.ID); err != nil {
		return nil, err
	}
	draft, err := s.draftDB.GetDraftByID(ctx, in.ID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	if draft.Status != models.DraftComplete {
		return nil, huma.Error409Conflict("finish the draft before closing out decisions")
	}
	roles, err := s.boardRoles(ctx, draft.CycleID, draft.RoleID)
	if err != nil {
		return nil, err
	}
	out := &FinishDraftOutput{}
	for _, r := range roles {
		rejected, _, err := s.workflow.Decide(ctx, draft.CycleID, r, nil)
		if err != nil {
			return nil, workflow.HTTPErr(err)
		}
		out.Body.Rejected += len(rejected)
	}
	return out, nil
}

func (s *draftService) managesCycle(ctx context.Context, cycleID string) bool {
	cycle, err := s.access.Cycle(ctx, cycleID)
	return err == nil && cycle.Allows(access.ManageCycle)
}

func (s *draftService) requirePlacementSlot(ctx context.Context, draft models.Draft, slot int) error {
	teams, err := s.draftDB.ListDraftTeams(ctx, draft.ID)
	if err != nil {
		return utils.StoreErr(err)
	}
	return requirePlacementEditable(draft, len(teams), slot)
}

func (s *draftService) setPlacementsReleased(ctx context.Context, draftID string, released bool) (*DraftBoardOutput, error) {
	if err := s.access.CanCycleOf(ctx, access.ManageCycle, "drafts", draftID); err != nil {
		return nil, err
	}
	if err := s.requireDraftEditable(ctx, draftID); err != nil {
		return nil, err
	}
	draft, err := s.draftDB.GetDraftByID(ctx, draftID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	if !draft.PlacementsEnabled {
		return nil, huma.Error409Conflict("this draft doesn't use placements")
	}
	if draft.Status != models.DraftSetup {
		return nil, huma.Error409Conflict("the draft has already started")
	}
	if released {
		board, err := s.draftDB.DraftBoard(ctx, draft)
		if err != nil {
			return nil, utils.StoreErr(err)
		}
		if !placementsFilled(draft, len(board.Teams), board.Picks) {
			return nil, huma.Error409Conflict(fmt.Sprintf("place %d applicants on every team before releasing", placementRounds(draft)))
		}
	}
	updated, err := s.draftDB.SetPlacementsReleased(ctx, draftID, released)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	board, err := s.draftDB.DraftBoard(ctx, updated)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	return &DraftBoardOutput{Body: board}, nil
}

func (s *draftService) releasePlacements(ctx context.Context, in *DraftIDInput) (*DraftBoardOutput, error) {
	return s.setPlacementsReleased(ctx, in.ID, true)
}

func (s *draftService) unreleasePlacements(ctx context.Context, in *DraftIDInput) (*DraftBoardOutput, error) {
	return s.setPlacementsReleased(ctx, in.ID, false)
}

func (s *draftService) requireSlotChangeable(ctx context.Context, draft models.Draft, slot int) error {
	if draft.Status == models.DraftSetup {
		return s.requirePlacementSlot(ctx, draft, slot)
	}
	if !draft.PlacementsEnabled {
		return nil
	}
	teams, err := s.draftDB.ListDraftTeams(ctx, draft.ID)
	if err != nil {
		return utils.StoreErr(err)
	}
	if isPlacementSlot(draft, len(teams), slot) {
		return huma.Error409Conflict("placements are locked once the draft starts")
	}
	return nil
}
