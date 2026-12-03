package access

import (
	"context"

	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/utils"
)

// PreferenceListsReadable is which of a cycle's preference lists the caller may see.
type PreferenceListsReadable struct {
	All bool
	Own map[string]bool
}

func (r PreferenceListsReadable) Has(id string) bool { return r.All || r.Own[id] }

// ReadablePreferenceLists gives managers every list; a lead sees only their own
// groups until one of them is submitted.
func (c *Checker) ReadablePreferenceLists(ctx context.Context, cycle CycleAccess, cycleID string) (PreferenceListsReadable, error) {
	out := PreferenceListsReadable{Own: map[string]bool{}}
	if cycle.Allows(ManageCycle) {
		out.All = true
		return out, nil
	}
	var rows []struct {
		ID     string
		Status models.PreferenceListStatus
	}
	err := c.db.WithContext(ctx).Table("preference_lists pl").Select("pl.id, pl.status").
		Joins("JOIN preference_list_members m ON m.preference_list_id = pl.id").
		Where("pl.cycle_id = ? AND m.lead_nuid = ?", cycleID, utils.CurrentActor(ctx).NUID).
		Scan(&rows).Error
	if err != nil {
		return out, utils.StoreErr(err)
	}
	for _, r := range rows {
		out.Own[r.ID] = true
		out.All = out.All || r.Status == models.PreferenceListSubmitted
	}
	return out, nil
}
