package staffing

import (
	"context"

	"gorm.io/gorm"
)

type membership struct {
	ListID   string
	LeadNUID string
}

// Teammates maps each lead on a Teams-page team to a team key; a lead on two teams merges them.
func Teammates(ctx context.Context, db *gorm.DB, cycleID string) (map[string]string, error) {
	var rows []membership
	err := db.WithContext(ctx).Table("preference_list_members m").
		Select("m.preference_list_id AS list_id, m.lead_nuid").
		Joins("JOIN preference_lists l ON l.id = m.preference_list_id").
		Where("l.cycle_id = ?", cycleID).Order("m.preference_list_id").Order("m.lead_nuid").Scan(&rows).Error
	if err != nil {
		return nil, err
	}
	return mergeTeams(rows), nil
}

func mergeTeams(rows []membership) map[string]string {
	parent := map[string]string{}
	var find func(string) string
	find = func(x string) string {
		if p, ok := parent[x]; ok && p != x {
			parent[x] = find(p)
			return parent[x]
		}
		parent[x] = x
		return x
	}
	first := map[string]string{}
	for _, r := range rows {
		if f, ok := first[r.LeadNUID]; ok {
			a, b := find(f), find(r.ListID)
			parent[max(a, b)] = min(a, b)
		} else {
			first[r.LeadNUID] = r.ListID
		}
	}
	out := make(map[string]string, len(first))
	for n, l := range first {
		out[n] = find(l)
	}
	return out
}
