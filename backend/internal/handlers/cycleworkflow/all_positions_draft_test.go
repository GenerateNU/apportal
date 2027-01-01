package cycleworkflow

import (
	"errors"
	"testing"

	"github.com/google/uuid"

	"github.com/GenerateNU/apportal/backend/internal/handlers/draft"
	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/utils"
)

func TestAllPositionsDraftPicksAcrossRoles(t *testing.T) {
	f := newFixture(t)
	drafts := draft.NewDraftDB(f.db)
	ctx := f.as(f.chiefA)
	f.exec("INSERT INTO preference_lists (id, cycle_id, name, created_by) VALUES (?, ?, 'Team', ?)", uuid.NewString(), f.cycleA, f.chiefA.NUID)

	board, err := drafts.CreateDraft(ctx, f.cycleA, nil, 2, false, 2, f.chiefA.NUID)
	f.must(err)
	again, err := drafts.CreateDraft(ctx, f.cycleA, nil, 2, false, 2, f.chiefA.NUID)
	f.must(err)
	if again.ID != board.ID {
		t.Fatalf("reopening made a second board: %s, want %s", again.ID, board.ID)
	}
	if _, err := drafts.CreateDraft(ctx, f.cycleA, &f.roleA, 2, false, 2, f.chiefA.NUID); !errors.Is(err, draft.ErrAllRolesBoardExists) {
		t.Fatalf("per-position board next to an all-positions one: got %v", err)
	}
	found, err := drafts.GetDraft(ctx, f.cycleA, f.roleA2)
	f.must(err)
	if found.ID != board.ID {
		t.Fatalf("looking up by role found %s, want the all-positions board %s", found.ID, board.ID)
	}

	engineer := f.application(f.cycleA, f.roleA, models.StageSelection)
	designer := f.application(f.cycleA, f.roleA2, models.StageSelection)
	otherCycle := f.application(f.cycleB, f.roleB, models.StageSelection)
	f.exec("UPDATE drafts SET status = 'active', rounds = 4 WHERE id = ?", board.ID)
	board, err = drafts.GetDraftByID(ctx, board.ID)
	f.must(err)

	_, err = drafts.MakeDraftPick(ctx, board, 0, engineer, f.chiefA.NUID)
	f.must(err)
	_, err = drafts.MakeDraftPick(ctx, board, 0, designer, f.chiefA.NUID)
	f.must(err)
	f.wantStage(engineer, models.StageAccepted)
	f.wantStage(designer, models.StageAccepted)
	if _, err := drafts.MakeDraftPick(ctx, board, 0, otherCycle, f.chiefA.NUID); !errors.Is(err, utils.ErrNotFound) {
		t.Fatalf("picked an applicant from another cycle: got %v", err)
	}

	full, err := drafts.DraftBoard(ctx, board)
	f.must(err)
	if len(full.Picks) != 2 || full.Picks[0].RoleID != f.roleA || full.Picks[1].RoleID != f.roleA2 {
		t.Fatalf("picks should carry each applicant's role: %+v", full.Picks)
	}
	boards, err := drafts.DraftBoards(ctx, f.cycleA, []string{f.roleA})
	f.must(err)
	if len(boards) != 1 || boards[0].ID != board.ID || boards[0].RoleID != nil {
		t.Fatalf("filtering by role should still return the all-positions board: %+v", boards)
	}

	team, one, two, three := full.Teams[0].ID, 1, 2, 3
	if err := drafts.SetTeamMaxPicks(ctx, board.ID, team, &one); !errors.Is(err, draft.ErrBelowPicksMade) {
		t.Fatalf("limit below picks already made: got %v", err)
	}
	f.must(drafts.SetTeamMaxPicks(ctx, board.ID, team, &two))
	board, err = drafts.GetDraftByID(ctx, board.ID)
	f.must(err)
	if board.Rounds != 2 {
		t.Fatalf("rounds should fit the limit of 2, got %d", board.Rounds)
	}
	done, err := drafts.DraftBoard(ctx, board)
	f.must(err)
	if done.OnTheClock != 0 || len(done.Slots) != 2 {
		t.Fatalf("a team at its limit should have no slots left: clock %d, %d slots", done.OnTheClock, len(done.Slots))
	}
	third := f.application(f.cycleA, f.roleA, models.StageSelection)
	if _, err := drafts.MakeDraftPick(ctx, board, 0, third, f.chiefA.NUID); !errors.Is(err, utils.ErrNotFound) {
		t.Fatalf("picked past a team's limit: got %v", err)
	}

	if err := drafts.SetAllTeamsMaxPicks(ctx, board.ID, &one); !errors.Is(err, draft.ErrBelowPicksMade) {
		t.Fatalf("every-team limit below a team's picks: got %v", err)
	}
	f.must(drafts.SetAllTeamsMaxPicks(ctx, board.ID, &three))
	board, err = drafts.GetDraftByID(ctx, board.ID)
	f.must(err)
	more, err := drafts.DraftBoard(ctx, board)
	f.must(err)
	if board.Rounds != 3 || more.OnTheClock != 3 {
		t.Fatalf("raising every team to 3 should add a round and reopen slot 3: rounds %d, clock %d", board.Rounds, more.OnTheClock)
	}
}

func TestPerPositionBoardBlocksAllPositions(t *testing.T) {
	f := newFixture(t)
	drafts := draft.NewDraftDB(f.db)
	ctx := f.as(f.chiefA)
	_, err := drafts.CreateDraft(ctx, f.cycleA, &f.roleA, 2, false, 2, f.chiefA.NUID)
	f.must(err)
	if _, err := drafts.CreateDraft(ctx, f.cycleA, nil, 2, false, 2, f.chiefA.NUID); !errors.Is(err, draft.ErrPerRoleBoardsExist) {
		t.Fatalf("all-positions board next to a per-position one: got %v", err)
	}
	if _, err := drafts.CreateDraft(ctx, f.cycleB, nil, 2, false, 2, f.chiefB.NUID); err != nil {
		t.Fatalf("another cycle's boards shouldn't block this one: %v", err)
	}
}
