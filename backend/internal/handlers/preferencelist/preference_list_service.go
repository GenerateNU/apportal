package preferencelist

import (
	"context"
	"fmt"
	"strings"

	"github.com/danielgtaylor/huma/v2"

	"github.com/GenerateNU/apportal/backend/internal/handlers/application"
	"github.com/GenerateNU/apportal/backend/internal/handlers/role"
	"github.com/GenerateNU/apportal/backend/internal/handlers/user"
	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/utils"

	"github.com/GenerateNU/apportal/backend/internal/access"
	"github.com/GenerateNU/apportal/backend/internal/workflow"
)

type preferenceListService struct {
	access           *access.Checker
	applicationDB    *application.ApplicationDB
	preferenceListDB *PreferenceListDB
	userDB           *user.UserDB
	roleDB           *role.RoleDB
	workflow         *workflow.Service
}

var validMeetingDays = map[string]bool{
	"monday":    true,
	"tuesday":   true,
	"wednesday": true,
	"thursday":  true,
}

// requireAccess lets managers of the list's cycle in, and reviewers only when
// they're on the list. Non-members get 404 so the list's existence doesn't leak.
func (s *preferenceListService) requireAccess(ctx context.Context, listID string) error {
	cycle, err := s.access.CycleOf(ctx, "preference_lists", listID)
	if err != nil {
		return err
	}
	if err := cycle.Can(access.ReviewCycle); err != nil {
		return err
	}
	if cycle.Allows(access.ManageCycle) {
		return nil
	}
	actor := utils.CurrentActor(ctx)
	isMember, err := s.preferenceListDB.IsPreferenceListMember(ctx, listID, actor.NUID)
	if err != nil {
		return utils.StoreErr(err)
	}
	if !isMember {
		return huma.Error404NotFound("preference list not found")
	}
	return nil
}

func (s *preferenceListService) checkEntryNotLocked(ctx context.Context, cycleID, roleID string) error {
	return s.workflow.RequireOpeningWorkEditable(ctx, cycleID, roleID, workflow.WorkPreferenceList)
}

// checkGroupNotLocked lets group-level edits through while any opening can still edit, since a group spans roles.
func (s *preferenceListService) checkGroupNotLocked(ctx context.Context, cycleID string) error {
	return s.workflow.RequireAnyOpeningWorkEditable(ctx, cycleID, workflow.WorkPreferenceList)
}

// reviewableCycle is the caller's access to a cycle they must at least review.
func (s *preferenceListService) reviewableCycle(ctx context.Context, cycleID string) (access.CycleAccess, error) {
	if cycleID == "" {
		return access.CycleAccess{}, huma.Error422UnprocessableEntity("cycle_id is required")
	}
	cycle, err := s.access.Cycle(ctx, cycleID)
	if err != nil {
		return access.CycleAccess{}, err
	}
	return cycle, cycle.Can(access.ReviewCycle)
}

func (s *preferenceListService) create(ctx context.Context, in *CreatePreferenceListInput) (*PreferenceListOutput, error) {
	if in.ID == "" || strings.TrimSpace(in.Body.Name) == "" {
		return nil, huma.Error422UnprocessableEntity("cycle_id and name are required")
	}
	cycle, err := s.reviewableCycle(ctx, in.ID)
	if err != nil {
		return nil, err
	}
	if err := s.checkGroupNotLocked(ctx, in.ID); err != nil {
		return nil, err
	}
	join := !cycle.Allows(access.ManageCycle)
	if join {
		if err := s.requireNoOtherTeam(ctx, in.ID, utils.CurrentActor(ctx).NUID, "", "You're"); err != nil {
			return nil, err
		}
	}
	list, err := s.preferenceListDB.CreatePreferenceList(ctx, PreferenceListCreate{
		CycleID:   in.ID,
		Name:      strings.TrimSpace(in.Body.Name),
		CreatedBy: utils.CurrentActor(ctx).NUID,
		Join:      join,
	})
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	return &PreferenceListOutput{Body: list}, nil
}

func (s *preferenceListService) list(ctx context.Context, in *ListPreferenceListsInput) (*PreferenceListsOutput, error) {
	cycle, err := s.reviewableCycle(ctx, in.ID)
	if err != nil {
		return nil, err
	}
	actor := utils.CurrentActor(ctx)
	includeAll := cycle.Allows(access.ManageCycle)
	items, err := s.preferenceListDB.ListPreferenceLists(ctx, in.ID, actor.NUID, includeAll)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	return &PreferenceListsOutput{Body: items}, nil
}

func (s *preferenceListService) listDetails(ctx context.Context, in *ListPreferenceListsInput) (*PreferenceListDetailsOutput, error) {
	cycle, err := s.reviewableCycle(ctx, in.ID)
	if err != nil {
		return nil, err
	}
	readable, err := s.access.ReadablePreferenceLists(ctx, cycle, in.ID)
	if err != nil {
		return nil, err
	}
	all, err := s.preferenceListDB.ListPreferenceListDetails(ctx, in.ID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	items := []models.PreferenceListDetail{}
	for _, d := range all {
		if readable.Has(d.ID) {
			items = append(items, d)
		}
	}
	// Comparing your group's picks against every other group is what leads
	// open this for, and a ranked list is the shared artifact. Personal
	// lists and in-group comments are private working notes, so they stay
	// chief/admin only — the side-by-side board never rendered them anyway.
	if !cycle.Allows(access.ManageCycle) {
		for i := range items {
			items[i].PersonalEntries = []models.PreferenceListPersonalEntryDetail{}
			items[i].Comments = []models.PreferenceListCommentDetail{}
		}
	}
	return &PreferenceListDetailsOutput{Body: items}, nil
}

func (s *preferenceListService) get(ctx context.Context, in *utils.IDInput) (*PreferenceListDetailOutput, error) {
	if err := s.requireAccess(ctx, in.ID); err != nil {
		return nil, err
	}
	detail, err := s.preferenceListDB.GetPreferenceListDetail(ctx, in.ID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	return &PreferenceListDetailOutput{Body: detail}, nil
}

func (s *preferenceListService) update(ctx context.Context, in *UpdatePreferenceListInput) (*PreferenceListOutput, error) {
	if err := s.requireAccess(ctx, in.ID); err != nil {
		return nil, err
	}
	if in.Body.Status != nil && !in.Body.Status.Valid() {
		return nil, huma.Error422UnprocessableEntity("status is invalid")
	}
	list, err := s.preferenceListDB.GetPreferenceList(ctx, in.ID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	if err := s.checkGroupNotLocked(ctx, list.CycleID); err != nil {
		return nil, err
	}
	updated, err := s.preferenceListDB.UpdatePreferenceList(ctx, in.ID, PreferenceListUpdate{
		Name:   in.Body.Name,
		Status: in.Body.Status,
	})
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	return &PreferenceListOutput{Body: updated}, nil
}

func (s *preferenceListService) delete(ctx context.Context, in *utils.IDInput) (*struct{}, error) {
	if err := s.access.CanCycleOf(ctx, access.ManageCycle, "preference_lists", in.ID); err != nil {
		return nil, err
	}
	if err := s.preferenceListDB.DeletePreferenceList(ctx, in.ID); err != nil {
		return nil, utils.StoreErr(err)
	}
	return nil, nil
}

func (s *preferenceListService) addMember(ctx context.Context, in *AddPreferenceListMemberInput) (*PreferenceListMemberOutput, error) {
	if err := s.requireAccess(ctx, in.ID); err != nil {
		return nil, err
	}
	if in.Body.LeadNUID == "" {
		return nil, huma.Error422UnprocessableEntity("lead_nuid is required")
	}
	list, err := s.preferenceListDB.GetPreferenceList(ctx, in.ID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	if err := s.checkGroupNotLocked(ctx, list.CycleID); err != nil {
		return nil, err
	}
	target, err := s.userDB.GetUser(ctx, in.Body.LeadNUID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	targetCycle, err := s.access.UserCycle(ctx, target, list.CycleID)
	if err != nil {
		return nil, err
	}
	if !targetCycle.Allows(access.ReviewCycle) {
		return nil, huma.Error422UnprocessableEntity("target user can't review this cycle")
	}
	if err := s.requireNoOtherTeam(ctx, list.CycleID, in.Body.LeadNUID, in.ID, target.FullName+" is"); err != nil {
		return nil, err
	}
	member, err := s.preferenceListDB.AddPreferenceListMember(ctx, in.ID, in.Body.LeadNUID, utils.CurrentActor(ctx).NUID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	return &PreferenceListMemberOutput{Body: member}, nil
}

func (s *preferenceListService) removeMember(ctx context.Context, in *PreferenceListMemberScopedInput) (*struct{}, error) {
	if err := s.requireAccess(ctx, in.ID); err != nil {
		return nil, err
	}
	list, err := s.preferenceListDB.GetPreferenceList(ctx, in.ID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	if err := s.checkGroupNotLocked(ctx, list.CycleID); err != nil {
		return nil, err
	}
	if err := s.preferenceListDB.RemovePreferenceListMember(ctx, in.ID, in.MemberID); err != nil {
		return nil, utils.StoreErr(err)
	}
	return nil, nil
}

func (s *preferenceListService) upsertEntry(ctx context.Context, in *UpsertPreferenceListEntryInput) (*PreferenceListEntryOutput, error) {
	if err := s.requireAccess(ctx, in.ID); err != nil {
		return nil, err
	}
	list, err := s.preferenceListDB.GetPreferenceList(ctx, in.ID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	app, err := s.applicationDB.GetApplication(ctx, in.ApplicationID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	if app.CycleID != list.CycleID {
		return nil, huma.Error422UnprocessableEntity("application is not in this list's cycle")
	}
	if err := s.checkEntryNotLocked(ctx, list.CycleID, app.RoleID); err != nil {
		return nil, err
	}
	entry, err := s.preferenceListDB.UpsertPreferenceListEntry(ctx, PreferenceListEntryUpsert{
		PreferenceListID: in.ID,
		ApplicationID:    in.ApplicationID,
		RoleID:           app.RoleID,
		Reasoning:        in.Body.Reasoning,
		UpdatedBy:        utils.CurrentActor(ctx).NUID,
	})
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	return &PreferenceListEntryOutput{Body: entry}, nil
}

func (s *preferenceListService) deleteEntry(ctx context.Context, in *PreferenceListEntryScopedInput) (*struct{}, error) {
	if err := s.requireAccess(ctx, in.ID); err != nil {
		return nil, err
	}
	list, err := s.preferenceListDB.GetPreferenceList(ctx, in.ID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	app, err := s.applicationDB.GetApplication(ctx, in.ApplicationID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	if app.CycleID != list.CycleID {
		return nil, huma.Error422UnprocessableEntity("application is not in this list's cycle")
	}
	if err := s.checkEntryNotLocked(ctx, list.CycleID, app.RoleID); err != nil {
		return nil, err
	}
	if err := s.preferenceListDB.DeletePreferenceListEntry(ctx, in.ID, in.ApplicationID); err != nil {
		return nil, utils.StoreErr(err)
	}
	return nil, nil
}

func (s *preferenceListService) reorderEntries(ctx context.Context, in *ReorderPreferenceListEntriesInput) (*PreferenceListEntriesDetailOutput, error) {
	if err := s.requireAccess(ctx, in.ID); err != nil {
		return nil, err
	}
	list, err := s.preferenceListDB.GetPreferenceList(ctx, in.ID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	if len(in.Body.ApplicationIDs) == 0 {
		return nil, huma.Error422UnprocessableEntity("application_ids is required")
	}
	roles, err := s.applicationDB.DistinctApplicationRoles(ctx, in.Body.ApplicationIDs, list.CycleID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	if len(roles) != 1 {
		return nil, huma.Error422UnprocessableEntity("application_ids must all share one role within this list's cycle")
	}
	if err := s.checkEntryNotLocked(ctx, list.CycleID, roles[0]); err != nil {
		return nil, err
	}
	current, err := s.preferenceListDB.ListPreferenceListEntryApplicationIDs(ctx, in.ID, roles[0])
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	if !samePermutation(current, in.Body.ApplicationIDs) {
		return nil, huma.Error422UnprocessableEntity("application_ids must include every current entry exactly once")
	}
	if err := s.preferenceListDB.ReorderPreferenceListEntries(ctx, in.ID, in.Body.ApplicationIDs); err != nil {
		return nil, utils.StoreErr(err)
	}
	detail, err := s.preferenceListDB.GetPreferenceListDetail(ctx, in.ID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	return &PreferenceListEntriesDetailOutput{Body: detail.Entries}, nil
}

func samePermutation(a, b []string) bool {
	if len(a) != len(b) {
		return false
	}
	counts := make(map[string]int, len(a))
	for _, id := range a {
		counts[id]++
	}
	for _, id := range b {
		counts[id]--
		if counts[id] < 0 {
			return false
		}
	}
	return true
}

func (s *preferenceListService) setMeetingDay(ctx context.Context, in *SetPreferenceListMeetingDayInput) (*PreferenceListOutput, error) {
	if err := s.requireAccess(ctx, in.ID); err != nil {
		return nil, err
	}
	if in.Body.MeetingDay != nil && !validMeetingDays[*in.Body.MeetingDay] {
		return nil, huma.Error422UnprocessableEntity("meeting_day must be monday, tuesday, wednesday, or thursday")
	}
	list, err := s.preferenceListDB.GetPreferenceList(ctx, in.ID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	if err := s.checkGroupNotLocked(ctx, list.CycleID); err != nil {
		return nil, err
	}
	updated, err := s.preferenceListDB.UpdatePreferenceListMeetingDay(ctx, in.ID, in.Body.MeetingDay)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	return &PreferenceListOutput{Body: updated}, nil
}

// Auto-assign keeps teammates apart, so a lead belongs to one team per cycle.
func (s *preferenceListService) requireNoOtherTeam(ctx context.Context, cycleID, leadNUID, exceptListID, who string) error {
	team, err := s.preferenceListDB.TeamOf(ctx, cycleID, leadNUID, exceptListID)
	if err != nil {
		return utils.StoreErr(err)
	}
	if team != "" {
		return huma.Error409Conflict(fmt.Sprintf("%s already on %s. Each lead can be on one team per cycle.", who, team))
	}
	return nil
}
