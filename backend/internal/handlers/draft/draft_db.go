package draft

import (
	"context"
	"errors"
	"slices"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/utils"
	"github.com/GenerateNU/apportal/backend/internal/workflow"
)

type DraftDB struct {
	db *gorm.DB
}

func NewDraftDB(db *gorm.DB) *DraftDB {
	return &DraftDB{db: db}
}

// ErrDraftSlotTaken is returned when the requested slot already holds a pick —
// two operators submitting at once, or a stale board.
var ErrDraftSlotTaken = errors.New("draft slot already filled")

// ErrNoChange means the write asked for the state the row is already in.
var ErrNoChange = errors.New("nothing to change")

// ErrDraftAlreadyPicked is returned when the applicant is already claimed in
// another slot on the same board.
var ErrDraftAlreadyPicked = errors.New("applicant already drafted on this board")

var ErrBelowPicksMade = errors.New("team already has more picks than that")

var (
	ErrPerRoleBoardsExist  = errors.New("the cycle already has a board per position")
	ErrAllRolesBoardExists = errors.New("the cycle already drafts every position together")
)

// SnakePosition maps a 1-based pick number to a 0-based seat in the order.
// Odd rounds run down the order, even rounds back up it — so the team in the
// last seat picks the end of one round and the start of the next.
func SnakePosition(pickNumber, teamCount int) int {
	if teamCount <= 0 || pickNumber <= 0 {
		return 0
	}
	index := (pickNumber - 1) % teamCount
	if round := (pickNumber-1)/teamCount + 1; round%2 == 0 {
		return teamCount - 1 - index
	}
	return index
}

// SlotOwners maps every slot on the board to the team that owns it.
//
// With no picks made this is the plain snake. It can't stay that way once a
// chief reorders a live board: a pick already made belongs to whoever made
// it, not to whoever now sits in that seat. So each round keeps its made
// picks with their pickers and hands that round's remaining slots to the
// teams yet to pick in it, in the new order.
func SlotOwners(teams []models.DraftTeamDetail, picks []models.DraftPickDetail, rounds int) []models.DraftSlot {
	count := len(teams)
	if count == 0 || rounds <= 0 {
		return nil
	}
	pickerBySlot := make(map[int]string, len(picks))
	for _, p := range picks {
		pickerBySlot[p.PickNumber] = p.DraftTeamID
	}
	left := map[string]int{}
	for _, t := range teams {
		if t.MaxPicks != nil {
			left[t.ID] = *t.MaxPicks
		}
	}
	for _, p := range picks {
		if _, ok := left[p.DraftTeamID]; ok {
			left[p.DraftTeamID]--
		}
	}

	owners := make([]models.DraftSlot, 0, rounds*count)
	for round := 1; round <= rounds; round++ {
		first := (round-1)*count + 1

		// The seats this round runs through, in pick order — down the order
		// on odd rounds, back up it on even ones.
		seats := make([]string, count)
		for k := range seats {
			seats[k] = teams[SnakePosition(first+k, count)].ID
		}

		assigned := make([]string, count)
		picked := make(map[string]bool, count)
		open := make([]int, 0, count)
		for k := 0; k < count; k++ {
			if teamID, ok := pickerBySlot[first+k]; ok {
				assigned[k] = teamID
				picked[teamID] = true
				continue
			}
			open = append(open, k)
		}

		next := 0
		for _, teamID := range seats {
			n, isCapped := left[teamID]
			if picked[teamID] || next >= len(open) || (isCapped && n <= 0) {
				continue
			}
			if isCapped {
				left[teamID]--
			}
			assigned[open[next]] = teamID
			next++
		}

		for k, teamID := range assigned {
			if teamID == "" {
				continue
			}
			owners = append(owners, models.DraftSlot{
				PickNumber:  first + k,
				DraftTeamID: teamID,
			})
		}
	}
	return owners
}

// ownerOf is the team holding a given slot, or "" if the board has no such
// slot.
func ownerOf(owners []models.DraftSlot, slot int) string {
	for _, o := range owners {
		if o.PickNumber == slot {
			return o.DraftTeamID
		}
	}
	return ""
}

func (d *DraftDB) GetDraft(ctx context.Context, cycleID string, role string) (models.Draft, error) {
	var draft models.Draft
	err := d.db.WithContext(ctx).Where("cycle_id = ? AND (role_id = ? OR role_id IS NULL)", cycleID, role).Take(&draft).Error
	return draft, utils.DBErr(err)
}

func (d *DraftDB) GetDraftByID(ctx context.Context, id string) (models.Draft, error) {
	var draft models.Draft
	err := d.db.WithContext(ctx).Where("id = ?", id).Take(&draft).Error
	return draft, utils.DBErr(err)
}

// CreateDraft opens the board for a (cycle, role). A second call returns the
// existing board, so two chiefs opening the page at once don't race.
func (d *DraftDB) CreateDraft(ctx context.Context, cycleID string, role *string, rounds int, placementsEnabled bool, placementsPerTeam int, createdBy string) (models.Draft, error) {
	draft := models.Draft{CycleID: cycleID, RoleID: role, Rounds: rounds, PlacementsEnabled: placementsEnabled, PlacementsPerTeam: placementsPerTeam, CreatedBy: createdBy}
	err := d.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.Exec("SELECT 1 FROM cycles WHERE id = ? FOR UPDATE", cycleID).Error; err != nil {
			return err
		}
		var otherKind int64
		other := tx.Model(&models.Draft{}).Where("cycle_id = ?", cycleID)
		if role == nil {
			other = other.Where("role_id IS NOT NULL")
		} else {
			other = other.Where("role_id IS NULL")
		}
		if err := other.Count(&otherKind).Error; err != nil {
			return err
		}
		if otherKind > 0 && role == nil {
			return ErrPerRoleBoardsExist
		}
		if otherKind > 0 {
			return ErrAllRolesBoardExists
		}
		res := tx.Select("cycle_id", "role_id", "rounds", "placements_enabled", "placements_per_team", "created_by").
			Clauses(clause.OnConflict{DoNothing: true}, clause.Returning{}).Create(&draft)
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			existing := tx.Where("cycle_id = ? AND role_id IS NULL", cycleID)
			if role != nil {
				existing = tx.Where("cycle_id = ? AND role_id = ?", cycleID, *role)
			}
			if err := existing.Take(&draft).Error; err != nil {
				return utils.DBErr(err)
			}
		}
		if draft.Status != "" && draft.Status != models.DraftSetup {
			return nil
		}
		return tx.Exec(`INSERT INTO draft_teams (draft_id, preference_list_id, position)
			SELECT ?, id, row_number() OVER (ORDER BY created_at, name) - 1 FROM preference_lists
			WHERE cycle_id = ? AND NOT EXISTS (SELECT 1 FROM draft_teams WHERE draft_id = ?)`,
			draft.ID, cycleID, draft.ID).Error
	})
	return draft, err
}

// CountUndecided is how many of the board's applicants are still in Decisions.
func (d *DraftDB) CountUndecided(ctx context.Context, cycleID string, roleID *string) (int64, error) {
	var n int64
	q := d.db.WithContext(ctx).Model(&models.Application{}).
		Where("cycle_id = ? AND stage IN ?", cycleID, workflow.Stages(models.StepDecisions))
	if roleID != nil {
		q = q.Where("role_id = ?", *roleID)
	}
	err := q.Count(&n).Error
	return n, err
}

func (d *DraftDB) UpdateDraft(ctx context.Context, id string, in DraftUpdate) (models.Draft, error) {
	updates := map[string]any{}
	utils.SetIf(updates, "status", in.Status)
	utils.SetIf(updates, "rounds", in.Rounds)
	utils.SetIf(updates, "placements_enabled", in.PlacementsEnabled)
	utils.SetIf(updates, "placements_per_team", in.PlacementsPerTeam)
	return utils.UpdateReturning[models.Draft](d.db.WithContext(ctx), updates, "id = ?", id)
}

func (d *DraftDB) StartDraft(ctx context.Context, id string, in DraftUpdate) (models.Draft, error) {
	var draft models.Draft
	err := d.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := lockDraft(tx, id); err != nil {
			return utils.DBErr(err)
		}
		var picks []models.DraftPick
		if err := tx.Where("draft_id = ?", id).Find(&picks).Error; err != nil {
			return err
		}
		for _, p := range picks {
			var stage models.ApplicationStage
			if err := tx.Model(&models.Application{}).Select("stage").Where("id = ?", p.ApplicationID).Scan(&stage).Error; err != nil {
				return err
			}
			if stage == models.StageAccepted {
				continue
			}
			if err := accept(ctx, tx, p.ApplicationID); err != nil {
				return err
			}
		}
		updates := map[string]any{}
		utils.SetIf(updates, "status", in.Status)
		utils.SetIf(updates, "rounds", in.Rounds)
		var err error
		draft, err = utils.UpdateReturning[models.Draft](tx, updates, "id = ?", id)
		return err
	})
	return draft, err
}

func (d *DraftDB) SetPlacementsReleased(ctx context.Context, id string, released bool) (models.Draft, error) {
	value := any(nil)
	if released {
		value = gorm.Expr("NOW()")
	}
	return utils.UpdateReturning[models.Draft](d.db.WithContext(ctx), map[string]any{"placements_released_at": value}, "id = ?", id)
}

// teamsInDraftCycle counts the lists that belong to the draft's own cycle, so
// a team can't be seated from another cycle.
func teamsInDraftCycle(db *gorm.DB, draftID string, preferenceListIDs []string) *gorm.DB {
	return db.Model(&models.PreferenceList{}).
		Where("id IN ? AND cycle_id = (SELECT cycle_id FROM drafts WHERE id = ?)", preferenceListIDs, draftID)
}

// SetDraftTeams replaces the order with the given preference lists. Teams
// that drop out take their picks with them (cascade), which is why the
// handler fixes the team set once picking starts.
func (d *DraftDB) SetDraftTeams(ctx context.Context, draftID string, preferenceListIDs []string) error {
	return d.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		dropped := tx.Where("draft_id = ?", draftID)
		if len(preferenceListIDs) > 0 {
			dropped = dropped.Where("preference_list_id NOT IN ?", preferenceListIDs)
		}
		if err := dropped.Delete(&models.DraftTeam{}).Error; err != nil {
			return err
		}
		if len(preferenceListIDs) == 0 {
			return nil
		}
		var inCycle int64
		if err := teamsInDraftCycle(tx, draftID, preferenceListIDs).Count(&inCycle).Error; err != nil {
			return err
		}
		if int(inCycle) != len(preferenceListIDs) {
			return utils.ErrNotFound
		}
		teams := make([]models.DraftTeam, len(preferenceListIDs))
		for i, id := range preferenceListIDs {
			teams[i] = models.DraftTeam{DraftID: draftID, PreferenceListID: id, Position: i}
		}
		return tx.Select("draft_id", "preference_list_id", "position").
			Clauses(clause.OnConflict{
				Columns:   []clause.Column{{Name: "draft_id"}, {Name: "preference_list_id"}},
				DoUpdates: clause.AssignmentColumns([]string{"position"}),
			}).
			Create(&teams).Error
	})
}

func (d *DraftDB) SetTeamMaxPicks(ctx context.Context, draftID, teamID string, maxPicks *int) error {
	return d.setMaxPicks(ctx, draftID, &teamID, maxPicks)
}

func (d *DraftDB) SetAllTeamsMaxPicks(ctx context.Context, draftID string, maxPicks *int) error {
	return d.setMaxPicks(ctx, draftID, nil, maxPicks)
}

func (d *DraftDB) setMaxPicks(ctx context.Context, draftID string, teamID *string, maxPicks *int) error {
	return d.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := lockDraft(tx, draftID); err != nil {
			return utils.DBErr(err)
		}
		picks := tx.Model(&models.DraftPick{}).Select("count(*)").Where("draft_id = ?", draftID).Group("draft_team_id")
		teams := tx.Model(&models.DraftTeam{}).Where("draft_id = ?", draftID)
		if teamID != nil {
			picks = picks.Where("draft_team_id = ?", *teamID)
			teams = teams.Where("id = ?", *teamID)
		}
		var most int64
		if err := tx.Table("(?) AS c", picks).Select("COALESCE(MAX(count), 0)").Scan(&most).Error; err != nil {
			return err
		}
		if maxPicks != nil && int64(*maxPicks) < most {
			return ErrBelowPicksMade
		}
		res := teams.Update("max_picks", maxPicks)
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			return utils.ErrNotFound
		}
		return fitRoundsToLimits(tx, draftID)
	})
}

func fitRoundsToLimits(tx *gorm.DB, draftID string) error {
	var t struct {
		Teams int
		Unset int
		Most  int
	}
	err := tx.Model(&models.DraftTeam{}).
		Select("count(*) AS teams, count(*) FILTER (WHERE max_picks IS NULL) AS unset, COALESCE(MAX(max_picks), 0) AS most").
		Where("draft_id = ?", draftID).Scan(&t).Error
	if err != nil || t.Teams == 0 || t.Unset > 0 {
		return err
	}
	var highest int
	if err := tx.Model(&models.DraftPick{}).Select("COALESCE(MAX(pick_number), 0)").Where("draft_id = ?", draftID).Scan(&highest).Error; err != nil {
		return err
	}
	rounds := max(t.Most, (highest+t.Teams-1)/t.Teams, 1)
	return tx.Model(&models.Draft{}).Where("id = ?", draftID).Update("rounds", rounds).Error
}

func (d *DraftDB) ListDraftTeams(ctx context.Context, draftID string) ([]models.DraftTeamDetail, error) {
	return d.draftTeams(ctx, []string{draftID})
}

func (d *DraftDB) ListDraftPicks(ctx context.Context, draftID string) ([]models.DraftPickDetail, error) {
	return d.draftPicks(ctx, []string{draftID})
}

func (d *DraftDB) draftTeams(ctx context.Context, draftIDs []string) ([]models.DraftTeamDetail, error) {
	teams := []models.DraftTeamDetail{}
	err := d.db.WithContext(ctx).Table("draft_teams t").
		Select("t.*, pl.name, COALESCE((SELECT array_agg(u.full_name ORDER BY u.full_name) "+
			"FROM preference_list_members m JOIN users u ON u.nuid = m.lead_nuid "+
			"WHERE m.preference_list_id = pl.id), '{}') AS member_names").
		Joins("JOIN preference_lists pl ON pl.id = t.preference_list_id").
		Where("t.draft_id IN ?", draftIDs).
		Order("t.position").
		Find(&teams).Error
	return teams, err
}

func (d *DraftDB) draftPicks(ctx context.Context, draftIDs []string) ([]models.DraftPickDetail, error) {
	picks := []models.DraftPickDetail{}
	err := d.db.WithContext(ctx).Table("draft_picks p").
		Select("p.*, COALESCE(u.full_name, '') AS full_name, COALESCE(u.email, '') AS email, a.role_id::text AS role_id").
		Joins("JOIN applications a ON a.id = p.application_id").
		Joins("LEFT JOIN users u ON u.nuid = a.user_nuid").
		Where("p.draft_id IN ?", draftIDs).
		Order("p.pick_number").
		Find(&picks).Error
	return picks, err
}

func (d *DraftDB) DraftBoards(ctx context.Context, cycleID string, roleIDs []string) ([]models.DraftBoard, error) {
	q := d.db.WithContext(ctx).Table("drafts dr").Select("dr.*").
		Joins("LEFT JOIN roles r ON r.id = dr.role_id").
		Where("dr.cycle_id = ?", cycleID).
		Order("r.created_at NULLS FIRST").Order("dr.id")
	if len(roleIDs) > 0 {
		q = q.Where("dr.role_id IN ? OR dr.role_id IS NULL", roleIDs)
	}
	var drafts []models.Draft
	if err := q.Find(&drafts).Error; err != nil {
		return nil, err
	}
	boards := make([]models.DraftBoard, 0, len(drafts))
	if len(drafts) == 0 {
		return boards, nil
	}
	ids := make([]string, len(drafts))
	for i, dr := range drafts {
		ids[i] = dr.ID
	}
	teams, err := d.draftTeams(ctx, ids)
	if err != nil {
		return nil, err
	}
	picks, err := d.draftPicks(ctx, ids)
	if err != nil {
		return nil, err
	}
	teamsOf := map[string][]models.DraftTeamDetail{}
	for _, t := range teams {
		teamsOf[t.DraftID] = append(teamsOf[t.DraftID], t)
	}
	picksOf := map[string][]models.DraftPickDetail{}
	for _, p := range picks {
		picksOf[p.DraftID] = append(picksOf[p.DraftID], p)
	}
	for _, dr := range drafts {
		t, p := teamsOf[dr.ID], picksOf[dr.ID]
		if t == nil {
			t = []models.DraftTeamDetail{}
		}
		if p == nil {
			p = []models.DraftPickDetail{}
		}
		boards = append(boards, assembleBoard(dr, t, p))
	}
	return boards, nil
}

// DraftBoard assembles the order, the picks, and which slot is on the clock.
func (d *DraftDB) DraftBoard(ctx context.Context, draft models.Draft) (models.DraftBoard, error) {
	teams, err := d.ListDraftTeams(ctx, draft.ID)
	if err != nil {
		return models.DraftBoard{Draft: draft}, err
	}
	picks, err := d.ListDraftPicks(ctx, draft.ID)
	if err != nil {
		return models.DraftBoard{Draft: draft}, err
	}
	return assembleBoard(draft, teams, picks), nil
}

func assembleBoard(draft models.Draft, teams []models.DraftTeamDetail, picks []models.DraftPickDetail) models.DraftBoard {
	board := models.DraftBoard{Draft: draft, Teams: teams, Picks: picks, PlacementRounds: placementRounds(draft)}
	board.Slots = SlotOwners(teams, picks, totalRounds(draft))
	if draft.Status != models.DraftActive || len(teams) == 0 {
		return board
	}
	slot := nextOpenSlot(board.Slots, pickNumbers(picks))
	if slot == 0 {
		return board
	}
	board.OnTheClock = slot
	board.OnTheClockTeamID = ownerOf(board.Slots, slot)
	return board
}

// nextOpenSlot is the lowest unfilled pick number, so undoing a pick mid-board
// puts that slot back on the clock instead of the end of the board. 0 when
// every slot is filled.
func nextOpenSlot(owners []models.DraftSlot, taken []int) int {
	filled := make(map[int]bool, len(taken))
	for _, n := range taken {
		filled[n] = true
	}
	for _, o := range owners {
		if !filled[o.PickNumber] {
			return o.PickNumber
		}
	}
	return 0
}

func pickNumbers(picks []models.DraftPickDetail) []int {
	out := make([]int, len(picks))
	for i, p := range picks {
		out[i] = p.PickNumber
	}
	return out
}

// lockDraft serializes picks on one board, so two operators can't both read
// the same open slot and race to fill it.
func lockDraft(tx *gorm.DB, draftID string) error {
	var draft models.Draft
	return tx.Clauses(clause.Locking{Strength: "UPDATE"}).Select("id").Where("id = ?", draftID).Take(&draft).Error
}

// boardStage reads an applicant's stage, requiring them to be in the board's
// cycle and role, so an undo has somewhere to put them back.
func boardStage(tx *gorm.DB, draft models.Draft, applicationID string) (string, error) {
	var app models.Application
	q := tx.Select("stage").Where("id = ? AND cycle_id = ?", applicationID, draft.CycleID)
	if draft.RoleID != nil {
		q = q.Where("role_id = ?", *draft.RoleID)
	}
	err := q.Take(&app).Error
	return string(app.Stage), utils.DBErr(err)
}

func accept(ctx context.Context, tx *gorm.DB, applicationID string) error {
	if err := workflow.GuardMoves(ctx, tx, workflow.Move{ApplicationID: applicationID, To: models.StageAccepted}); err != nil {
		return err
	}
	return tx.Model(&models.Application{}).Where("id = ?", applicationID).UpdateColumn("stage", models.StageAccepted).Error
}

// guardRestores checks only the picks still accepted, since the restore leaves the rest alone.
func guardRestores(ctx context.Context, tx *gorm.DB, picks ...models.DraftPick) error {
	ids := make([]string, 0, len(picks))
	for _, p := range picks {
		ids = append(ids, p.ApplicationID)
	}
	var accepted []string
	if err := tx.Model(&models.Application{}).Where("id IN ? AND stage = ?", ids, models.StageAccepted).Pluck("id", &accepted).Error; err != nil {
		return err
	}
	moves := []workflow.Move{}
	for _, p := range picks {
		if slices.Contains(accepted, p.ApplicationID) {
			moves = append(moves, workflow.Move{ApplicationID: p.ApplicationID, To: models.ApplicationStage(p.PreviousStage), Restore: true})
		}
	}
	return workflow.GuardMoves(ctx, tx, moves...)
}

// MakeDraftPick fills the slot (0 means whichever is on the clock) and moves
// the applicant to accepted, recording their old stage for undo.
func (d *DraftDB) MakeDraftPick(ctx context.Context, draft models.Draft, slot int, applicationID, pickedBy string) (models.DraftPick, error) {
	var pick models.DraftPick
	err := d.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := lockDraft(tx, draft.ID); err != nil {
			return utils.DBErr(err)
		}
		teams, err := d.ListDraftTeams(ctx, draft.ID)
		if err != nil {
			return err
		}
		if len(teams) == 0 {
			return utils.ErrNotFound
		}
		picks, err := d.ListDraftPicks(ctx, draft.ID)
		if err != nil {
			return err
		}
		owners := SlotOwners(teams, picks, totalRounds(draft))
		if slot == 0 {
			slot = nextOpenSlot(owners, pickNumbers(picks))
		}
		owner := ownerOf(owners, slot)
		if owner == "" {
			return utils.ErrNotFound
		}
		for _, p := range picks {
			if p.PickNumber == slot {
				return ErrDraftSlotTaken
			}
		}

		previousStage, err := boardStage(tx, draft, applicationID)
		if err != nil {
			return err
		}
		pick = models.DraftPick{
			DraftID:       draft.ID,
			PickNumber:    slot,
			DraftTeamID:   owner,
			ApplicationID: applicationID,
			PreviousStage: previousStage,
			PickedBy:      pickedBy,
		}
		err = utils.Insert(tx, &pick, "draft_id", "pick_number", "draft_team_id", "application_id", "previous_stage", "picked_by")
		if err != nil {
			return err
		}
		if draft.Status == models.DraftSetup {
			return nil
		}
		return accept(ctx, tx, applicationID)
	})
	return pick, err
}

// ReplaceDraftPick swaps the applicant in a filled slot in place. Removing and
// re-picking would open the slot, putting the board back on the clock there.
// The outgoing applicant returns to their old stage.
func (d *DraftDB) ReplaceDraftPick(ctx context.Context, draft models.Draft, pickNumber int, applicationID, pickedBy string) (models.DraftPick, error) {
	var pick models.DraftPick
	err := d.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := lockDraft(tx, draft.ID); err != nil {
			return utils.DBErr(err)
		}
		var current models.DraftPick
		err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).
			Where("draft_id = ? AND pick_number = ?", draft.ID, pickNumber).Take(&current).Error
		if err != nil {
			return utils.DBErr(err)
		}
		if current.ApplicationID == applicationID {
			return ErrNoChange
		}

		// The unique constraint would catch this, but a named error tells the
		// operator what actually happened.
		var elsewhere int64
		err = tx.Model(&models.DraftPick{}).
			Where("draft_id = ? AND application_id = ? AND pick_number <> ?", draft.ID, applicationID, pickNumber).
			Count(&elsewhere).Error
		if err != nil {
			return err
		}
		if elsewhere > 0 {
			return ErrDraftAlreadyPicked
		}

		newPreviousStage, err := boardStage(tx, draft, applicationID)
		if err != nil {
			return err
		}
		// Restore the outgoing applicant first, so a swap between two rows
		// can't leave both in the same stage.
		if err := guardRestores(ctx, tx, current); err != nil {
			return err
		}
		err = tx.Model(&models.Application{}).
			Where("id = ? AND stage = ?", current.ApplicationID, models.StageAccepted).
			UpdateColumn("stage", current.PreviousStage).Error
		if err != nil {
			return err
		}

		err = tx.Model(&pick).Clauses(clause.Returning{}).
			Where("draft_id = ? AND pick_number = ?", draft.ID, pickNumber).
			UpdateColumns(map[string]any{
				"application_id": applicationID,
				"previous_stage": newPreviousStage,
				"picked_by":      pickedBy,
				"picked_at":      gorm.Expr("NOW()"),
			}).Error
		if err != nil {
			return err
		}
		if draft.Status == models.DraftSetup {
			return nil
		}
		return accept(ctx, tx, applicationID)
	})
	return pick, err
}

// RemoveDraftPick empties a slot and restores the applicant's old stage, but
// only while they're still accepted, so a later deliberate move survives.
func (d *DraftDB) RemoveDraftPick(ctx context.Context, draftID string, pickNumber int) error {
	return d.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var pick models.DraftPick
		res := tx.Clauses(clause.Returning{}).Where("draft_id = ? AND pick_number = ?", draftID, pickNumber).Delete(&pick)
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			return utils.ErrNotFound
		}
		if err := guardRestores(ctx, tx, pick); err != nil {
			return err
		}
		return tx.Model(&models.Application{}).
			Where("id = ? AND stage = ?", pick.ApplicationID, models.StageAccepted).
			UpdateColumn("stage", pick.PreviousStage).Error
	})
}

// restoreDraftedStages returns every applicant the board claimed to their old
// stage, skipping any moved since, as RemoveDraftPick does for one pick.
func restoreDraftedStages(ctx context.Context, tx *gorm.DB, draftID string) error {
	var picks []models.DraftPick
	if err := tx.Where("draft_id = ?", draftID).Find(&picks).Error; err != nil {
		return err
	}
	if err := guardRestores(ctx, tx, picks...); err != nil {
		return err
	}
	picked := tx.Model(&models.DraftPick{}).Select("application_id").Where("draft_id = ?", draftID)
	return tx.Model(&models.Application{}).
		Where("stage = ? AND id IN (?)", models.StageAccepted, picked).
		UpdateColumn("stage", gorm.Expr(
			"(SELECT p.previous_stage FROM draft_picks p WHERE p.draft_id = ? AND p.application_id = applications.id)", draftID)).
		Error
}

// ResetDraft clears every pick and returns the board to setup, undoing the
// stage changes. The team order survives, so a rehearsal is cheap to wipe.
func (d *DraftDB) ResetDraft(ctx context.Context, draftID string) error {
	return d.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := restoreDraftedStages(ctx, tx, draftID); err != nil {
			return err
		}
		if err := tx.Where("draft_id = ?", draftID).Delete(&models.DraftPick{}).Error; err != nil {
			return err
		}
		res := tx.Model(&models.Draft{}).Where("id = ?", draftID).UpdateColumns(map[string]any{"status": models.DraftSetup, "placements_released_at": nil})
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			return utils.ErrNotFound
		}
		return nil
	})
}

// DeleteDraft removes the board. Picks cascade, so their stage changes are
// undone first or applicants would sit in accepted with no record of why.
func (d *DraftDB) DeleteDraft(ctx context.Context, draftID string) error {
	return d.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := restoreDraftedStages(ctx, tx, draftID); err != nil {
			return err
		}
		res := tx.Where("id = ?", draftID).Delete(&models.Draft{})
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			return utils.ErrNotFound
		}
		return nil
	})
}

// DraftedApplicationIDs maps every application claimed on any board in the
// cycle to its team name, for greying them out on preference lists.
func (d *DraftDB) DraftedApplicationIDs(ctx context.Context, cycleID string, includeUnreleased bool) (map[string]string, error) {
	var rows []struct {
		ApplicationID string
		Name          string
	}
	q := d.db.WithContext(ctx).Table("draft_picks p").
		Select("p.application_id, pl.name").
		Joins("JOIN drafts d ON d.id = p.draft_id").
		Joins("JOIN draft_teams t ON t.id = p.draft_team_id").
		Joins("JOIN preference_lists pl ON pl.id = t.preference_list_id").
		Where("d.cycle_id = ?", cycleID)
	if !includeUnreleased {
		q = q.Where("(d.status <> ? OR d.placements_released_at IS NOT NULL)", models.DraftSetup)
	}
	err := q.Scan(&rows).Error
	out := make(map[string]string, len(rows))
	for _, r := range rows {
		out[r.ApplicationID] = r.Name
	}
	return out, err
}
