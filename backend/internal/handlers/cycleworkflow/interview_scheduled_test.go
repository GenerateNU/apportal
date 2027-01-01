package cycleworkflow

import (
	"testing"
	"time"

	"gorm.io/gorm"

	"github.com/GenerateNU/apportal/backend/internal/handlers/application"
	"github.com/GenerateNU/apportal/backend/internal/handlers/interview"
	"github.com/GenerateNU/apportal/backend/internal/handlers/interviewassignment"
	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/staffing"
)

func TestSchedulingMovesToInterviewScheduled(t *testing.T) {
	f := newFixture(t)
	ctx := f.as(f.chiefA)
	guard := staffing.NewGuard()
	store := interviewassignment.NewInterviewAssignmentDB(f.db)
	f.exec("INSERT INTO step_assignments (cycle_id, step, kind, per_applicant) VALUES (?, 'interviews', 'interviewer', 1)", f.cycleA)

	ivs := interview.NewInterviewDB(f.db)
	save := func(app string, in interview.InterviewUpsert) {
		t.Helper()
		lead := f.as(f.leadA)
		in.ApplicationID, in.InterviewerNUID, in.AssignedOnly = app, f.leadA.NUID, true
		_, err := ivs.SaveInterview(lead, in, func(*gorm.DB, *models.Interview) error { return nil },
			func(tx *gorm.DB) error {
				if in.ScheduledAt != nil {
					return application.AdvanceToInterviewScheduled(lead, tx, app)
				}
				return nil
			})
		f.must(err)
	}
	newApp := func(s models.ApplicationStage) string {
		app := f.application(f.cycleA, f.roleA, s)
		_, err := store.AddInterviewer(ctx, app, "", f.leadA.NUID, f.chiefA.NUID, func(tx *gorm.DB, opt string) error {
			return guard.CheckAddInterview(ctx, tx, app, opt, f.leadA.NUID, models.KindInterviewer)
		})
		f.must(staffing.HTTPError(err))
		return app
	}

	app := newApp(models.StageInterview)
	save(app, interview.InterviewUpsert{Requested: ptr(true)})
	if got := f.stage(app); got != models.StageInterview {
		t.Fatalf("a sent request isn't a scheduled interview, got %s", got)
	}
	at := time.Now().Add(24 * time.Hour)
	save(app, interview.InterviewUpsert{ScheduledAt: &at})
	if got := f.stage(app); got != models.StageInterviewScheduled {
		t.Fatalf("setting a time should move to interview_scheduled, got %s", got)
	}

	// A hand-set later stage stays put when the time changes.
	later := newApp(models.StageInterviewConducted)
	save(later, interview.InterviewUpsert{ScheduledAt: &at})
	if got := f.stage(later); got != models.StageInterviewConducted {
		t.Fatalf("rescheduling shouldn't pull an applicant back, got %s", got)
	}
}
