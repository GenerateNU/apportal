package preferencelist

import (
	"testing"

	"github.com/GenerateNU/apportal/backend/internal/staffing"
)

func TestOneTeamPerLead(t *testing.T) {
	f := newBlindFixture(t)
	ctx := t.Context()
	if team, err := f.s.preferenceListDB.TeamOf(ctx, f.cycle, f.lead1, f.list2); err != nil || team == "" {
		t.Errorf("lead1 is on list1, so list2 can't take them: %q %v", team, err)
	}
	if team, _ := f.s.preferenceListDB.TeamOf(ctx, f.cycle, f.lead1, f.list1); team != "" {
		t.Errorf("being on this same team is fine: %q", team)
	}
	if team, _ := f.s.preferenceListDB.TeamOf(ctx, f.cycle, f.solo, ""); team != "" {
		t.Errorf("solo is on no team: %q", team)
	}
}

func TestTeammatesComeFromTeams(t *testing.T) {
	f := newBlindFixture(t)
	f.exec("INSERT INTO preference_list_members (preference_list_id, lead_nuid, added_by) VALUES (?, ?, ?)", f.list1, f.solo, f.chief)
	got, err := staffing.Teammates(t.Context(), f.db, f.cycle)
	if err != nil {
		t.Fatal(err)
	}
	if got[f.lead1] == "" || got[f.lead1] != got[f.solo] || got[f.lead2] == got[f.lead1] || got[f.chief] != "" {
		t.Errorf("lead1 and solo share list1, lead2 is apart: %v", got)
	}
}
