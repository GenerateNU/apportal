package cycleworkflow

import (
	"context"
	"testing"

	"github.com/GenerateNU/apportal/backend/internal/handlers/application"
	"github.com/GenerateNU/apportal/backend/internal/models"
)

func TestReturnerComesFromHistoryOrTheFlag(t *testing.T) {
	f := newFixture(t)
	f.exec("UPDATE cycles SET created_at = now() - interval '1 year' WHERE id = ?", f.cycleB)
	f.exec("UPDATE applications SET stage = 'accepted' WHERE id = ?", f.appB)
	var alum string
	f.must(f.db.Raw("SELECT user_nuid FROM applications WHERE id = ?", f.appB).Scan(&alum).Error)
	sameRole, otherRole := "aaaaaaaa-0000-4000-8000-000000000001", "aaaaaaaa-0000-4000-8000-000000000002"
	f.exec("INSERT INTO applications (id, cycle_id, user_nuid, role_id, stage, submitted_at) VALUES (?, ?, ?, ?, 'submitted', now()), (?, ?, ?, ?, 'submitted', now())",
		sameRole, f.cycleA, alum, f.roleA, otherRole, f.cycleA, alum, f.roleA2)
	f.exec("UPDATE applications SET returner_kind = 'generate' WHERE id = ?", f.apps[1])

	check := func(filter application.ReturnerFilter, want map[string][2]bool) {
		t.Helper()
		rows, err := application.NewApplicationDB(f.db).ListApplications(context.Background(),
			application.ApplicationFilter{CycleID: f.cycleA, Returner: filter})
		f.must(err)
		got := map[string][2]bool{}
		for _, r := range rows {
			got[r.ID] = [2]bool{r.Returner, r.RoleReturner}
		}
		if len(got) != len(want) {
			t.Fatalf("filter %q: got %v, want %v", filter, got, want)
		}
		for id, w := range want {
			if got[id] != w {
				t.Errorf("filter %q, app %s: [returner, role_returner] = %v, want %v", filter, id, got[id], w)
			}
		}
	}
	all := map[string][2]bool{
		f.apps[0]: {false, false},
		f.apps[1]: {true, false},
		sameRole:  {true, true},
		otherRole: {true, false},
	}
	check("", all)
	for id, w := range all {
		app := models.Application{ID: id}
		f.must(application.NewApplicationDB(f.db).FillReturner(context.Background(), &app))
		if got := [2]bool{app.Returner, app.RoleReturner}; got != w {
			t.Errorf("single app %s: %v, want %v", id, got, w)
		}
	}
	check(application.ReturnerSameRole, map[string][2]bool{sameRole: all[sameRole]})
	check(application.ReturnerNone, map[string][2]bool{f.apps[0]: all[f.apps[0]]})

	appDB := application.NewApplicationDB(f.db)
	kindOf := func(a models.Application) string {
		if a.ReturnerKind == nil {
			return ""
		}
		return string(*a.ReturnerKind)
	}
	data := models.ReturnerData
	got, err := appDB.SetReturner(context.Background(), f.apps[0], &data)
	f.must(err)
	if !got.Returner || kindOf(got) != "data" {
		t.Errorf("chief picks data: returner=%v kind=%q", got.Returner, kindOf(got))
	}
	got, err = appDB.SetReturner(context.Background(), f.apps[0], nil)
	f.must(err)
	if got.Returner || kindOf(got) != "" {
		t.Errorf("chief clears it: returner=%v kind=%q", got.Returner, kindOf(got))
	}
	off, err := appDB.SetReturner(context.Background(), otherRole, nil)
	f.must(err)
	if !off.Returner || kindOf(off) != "" {
		t.Errorf("history still counts with no hand-set kind: returner=%v kind=%q", off.Returner, kindOf(off))
	}

	f.exec("UPDATE cycles SET created_at = now() + interval '1 year' WHERE id = ?", f.cycleB)
	check(application.ReturnerAny, map[string][2]bool{f.apps[1]: all[f.apps[1]]})

	// One person, two applications, two different kinds.
	gen, sw := models.Returner, models.ReturnerSoftware
	_, err = appDB.SetReturner(context.Background(), sameRole, &gen)
	f.must(err)
	_, err = appDB.SetReturner(context.Background(), otherRole, &sw)
	f.must(err)
	for id, want := range map[string]string{sameRole: "generate", otherRole: "software"} {
		app := models.Application{ID: id}
		f.must(appDB.FillReturner(context.Background(), &app))
		if kindOf(app) != want {
			t.Errorf("app %s: kind %q, want %q (kinds must not leak between one person's applications)", id, kindOf(app), want)
		}
	}
}
