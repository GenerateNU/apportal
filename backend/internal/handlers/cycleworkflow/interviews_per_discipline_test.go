package cycleworkflow

import (
	"errors"
	"net/http"
	"testing"

	"gorm.io/gorm"

	"github.com/GenerateNU/apportal/backend/internal/handlers/interview"
	"github.com/GenerateNU/apportal/backend/internal/handlers/interviewassignment"
	"github.com/GenerateNU/apportal/backend/internal/handlers/reviewranking"
	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/staffing"
	"github.com/GenerateNU/apportal/backend/internal/testutil"
)

func TestInterviewPerDiscipline(t *testing.T) {
	f := newFixture(t)
	ctx := f.as(f.chiefA)
	store := interviewassignment.NewInterviewAssignmentDB(f.db)
	routes := reviewranking.NewRankingDB(f.db)
	guard := staffing.NewGuard()
	add := func(app, option, nuid string) error {
		_, err := store.AddInterviewer(ctx, app, option, nuid, f.chiefA.NUID, func(tx *gorm.DB, opt string) error {
			return guard.CheckAddInterview(ctx, tx, app, opt, nuid, models.KindInterviewer)
		})
		return staffing.HTTPError(err)
	}
	interviews := func(app string) map[string]int {
		var rows []struct {
			RouteOption string
			N           int
		}
		f.must(f.db.Raw(`SELECT i.route_option, count(x.id) AS n FROM interviews i
			LEFT JOIN interviewers x ON x.interview_id = i.id WHERE i.application_id = ? GROUP BY 1`, app).Scan(&rows).Error)
		out := map[string]int{}
		for _, r := range rows {
			out[r.RouteOption] = r.N
		}
		return out
	}

	f.exec("INSERT INTO step_assignments (cycle_id, step, kind, per_applicant) VALUES (?, 'interviews', 'interviewer', 1)", f.cycleA)
	app := f.application(f.cycleA, f.roleA, models.StageInterview)
	f.must(add(app, "", f.leadA.NUID))

	// Routing to two disciplines keeps the existing interview under the first and opens a second.
	f.must(routes.SetInterviewRoutes(ctx, map[string][]string{app: {"ME", "ID"}}, f.chiefA.NUID))
	if got := interviews(app); len(got) != 1 || got["ME"] != 1 {
		t.Fatalf("the unlabelled interview moves to ME: %v", got)
	}
	testutil.WantStatus(t, add(app, "", f.chiefA.NUID), http.StatusUnprocessableEntity)
	testutil.WantStatus(t, add(app, "EE", f.chiefA.NUID), http.StatusUnprocessableEntity)
	f.must(add(app, "ID", f.chiefA.NUID))
	if got := interviews(app); got["ME"] != 1 || got["ID"] != 1 {
		t.Fatalf("each discipline counts its own interviewers: %v", got)
	}

	// Leads write on the interview they're on; the option defaults to theirs.
	ivs := interview.NewInterviewDB(f.db)
	writeup := "Strong mechanical intuition"
	option, err := ivs.SaveInterview(f.as(f.leadA), interview.InterviewUpsert{
		ApplicationID: app, InterviewerNUID: f.leadA.NUID, AssignedOnly: true, Writeup: &writeup,
	}, func(*gorm.DB, *models.Interview) error { return nil }, func(*gorm.DB) error { return nil })
	f.must(err)
	if option != "ME" {
		t.Fatalf("leadA's write-up goes to their ME interview, got %q", option)
	}
	_, err = ivs.SaveInterview(f.as(f.leadA), interview.InterviewUpsert{
		ApplicationID: app, RouteOption: "ID", InterviewerNUID: f.leadA.NUID, AssignedOnly: true, Writeup: &writeup,
	}, func(*gorm.DB, *models.Interview) error { return nil }, func(*gorm.DB) error { return nil })
	if err == nil {
		t.Fatal("leadA isn't on the ID interview")
	}

	// Dropping a discipline whose interview has people on it is refused; an empty one just goes.
	if err := routes.SetInterviewRoutes(ctx, map[string][]string{app: {"ME"}}, f.chiefA.NUID); !errors.Is(err, reviewranking.ErrInterviewInUse) {
		t.Fatalf("want ErrInterviewInUse, got %v", err)
	}
	f.exec("DELETE FROM interviewers WHERE interview_id IN (SELECT id FROM interviews WHERE application_id = ? AND route_option = 'ID')", app)
	f.must(routes.SetInterviewRoutes(ctx, map[string][]string{app: {"ME"}}, f.chiefA.NUID))
	if got := interviews(app); len(got) != 1 || got["ME"] != 1 {
		t.Fatalf("the empty ID interview is gone: %v", got)
	}
}
