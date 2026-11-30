package cycleworkflow

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/GenerateNU/apportal/backend/internal/middleware"
	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/workflow"
)

var allSteps = []models.Step{models.StepApplications, models.StepReviews, models.StepInterviews, models.StepDecisions, models.StepFeedback}

func newBareFixture(t *testing.T) *fixture {
	f := newFixture(t)
	var branch string
	f.must(f.db.Raw("SELECT branch_id FROM cycles WHERE id = ?", f.cycleA).Scan(&branch).Error)
	f.cycleA, f.roleA, f.roleA2 = uuid.NewString(), uuid.NewString(), ""
	f.exec("INSERT INTO cycles (id, branch_id, name, status, application_type) VALUES (?, ?, 'Bare', 'draft', 'member')", f.cycleA, branch)
	f.must(workflow.EnsureSteps(f.db, f.cycleA))
	f.exec("INSERT INTO roles (id, cycle_id, name) VALUES (?, ?, 'Engineer')", f.roleA, f.cycleA)
	f.apps = []string{f.application(f.cycleA, f.roleA, models.StageSubmitted), f.application(f.cycleA, f.roleA, models.StageSubmitted)}
	return f
}

func (f *fixture) blockedFor(viewer middleware.Actor) map[models.Step]string {
	out := map[models.Step]string{}
	for _, s := range f.seen(viewer).Steps {
		for _, o := range s.Openings {
			if o.RoleID != f.roleA {
				continue
			}
			switch {
			case o.ReleasedAt != nil:
				out[s.Step] = "released"
			case o.ReleaseBlocked != nil:
				out[s.Step] = *o.ReleaseBlocked
			default:
				out[s.Step] = "can release"
			}
		}
	}
	return out
}

func (f *fixture) leadSees() (map[workflow.TaskKind]workflow.Status, error) {
	ov, err := f.s.workflow.Overview(f.as(f.leadA), f.cycleA)
	if err != nil {
		return nil, err
	}
	for _, s := range ov.Steps {
		for _, o := range s.Openings {
			if o.ReleaseBlocked != nil {
				return nil, fmt.Errorf("lead was sent a release reason for %s: %q", s.Step, *o.ReleaseBlocked)
			}
		}
	}
	if len(ov.NextActions) > 0 {
		return nil, fmt.Errorf("lead was sent %d chief next actions", len(ov.NextActions))
	}
	tasks := map[workflow.TaskKind]workflow.Status{}
	for _, t := range ov.Tasks {
		if t.RoleID == nil || *t.RoleID == f.roleA {
			tasks[t.Kind] = t.Status
		}
	}
	return tasks, nil
}

func TestScenarioSetupUnlocksOneByOne(t *testing.T) {
	f := newBareFixture(t)
	viewer := f.admin
	n := 0
	check := func(label string, want map[models.Step]string, lead map[workflow.TaskKind]workflow.Status) {
		t.Helper()
		n++
		got := f.blockedFor(viewer)
		var lines []string
		for _, s := range allSteps {
			lines = append(lines, fmt.Sprintf("      %-12s %s", s, got[s]))
		}
		var leadLine string
		if tasks, err := f.leadSees(); err != nil {
			t.Errorf("step %d (%s): %v", n, label, err)
		} else if lead != nil {
			var parts []string
			for _, k := range []workflow.TaskKind{workflow.TaskReview, workflow.TaskInterview, workflow.TaskRecordingReview, workflow.TaskPreferenceList, workflow.TaskFeedback} {
				if st, ok := tasks[k]; ok {
					parts = append(parts, fmt.Sprintf("%s=%s", k, st))
				}
			}
			leadLine = "\n    lead: " + strings.Join(parts, " ")
			for k, w := range lead {
				if g, ok := tasks[k]; (w == "" && ok) || (w != "" && g != w) {
					t.Errorf("step %d (%s): lead %s=%q, want %q", n, label, k, g, w)
				}
			}
		}
		t.Logf("%2d. %s\n%s%s", n, label, strings.Join(lines, "\n"), leadLine)
		for s, w := range want {
			if !strings.Contains(strings.ToLower(got[s]), strings.ToLower(w)) {
				t.Errorf("step %d (%s): %s is %q, want it to mention %q", n, label, s, got[s], w)
			}
		}
	}
	locked, open := workflow.StatusLocked, workflow.StatusOpen

	check("Nothing set up: no team, no forms, no deadlines", map[models.Step]string{
		models.StepApplications: "add a position and a recruitment team",
		models.StepReviews:      "add a position and a recruitment team",
		models.StepInterviews:   "add a position and a recruitment team",
		models.StepDecisions:    "add a position and a recruitment team",
		models.StepFeedback:     "add a position and a recruitment team",
	}, nil)

	f.exec("INSERT INTO cycle_staff (cycle_id, user_nuid, role) VALUES (?, ?, 'chief'), (?, ?, 'lead')", f.cycleA, f.chiefA.NUID, f.cycleA, f.leadA.NUID)
	viewer = f.chiefA
	check("Chief and lead added to the team", map[models.Step]string{
		models.StepApplications: "applicant deadline",
		models.StepReviews:      "assign reviewers",
		models.StepInterviews:   "assign interviewers",
		models.StepDecisions:    "interviews must close",
		models.StepFeedback:     "finish drafting",
	}, map[workflow.TaskKind]workflow.Status{workflow.TaskReview: ""})

	f.deadline(f.roleA, models.StepApplications, models.KindApplicant, f.now.Add(time.Hour))
	check("Application deadline set", map[models.Step]string{
		models.StepApplications: "add application questions",
	}, nil)

	f.exec("INSERT INTO application_templates (cycle_id, role_id, title) VALUES (?, ?, 'Application')", f.cycleA, f.roleA)
	f.exec("INSERT INTO questions (cycle_id, role_id, question_text) VALUES (?, ?, 'Why?')", f.cycleA, f.roleA)
	check("Application questions added", map[models.Step]string{
		models.StepApplications: "can release",
		models.StepReviews:      "assign reviewers",
	}, nil)

	f.release(f.roleA, models.StepApplications)
	check("Applications released", map[models.Step]string{
		models.StepApplications: "released",
		models.StepReviews:      "assign reviewers",
	}, map[workflow.TaskKind]workflow.Status{workflow.TaskReview: "", workflow.TaskInterview: ""})

	for _, a := range f.apps {
		f.assignReviewer(a)
	}
	check("Reviewers assigned", map[models.Step]string{
		models.StepReviews: "reviewer deadline",
	}, map[workflow.TaskKind]workflow.Status{workflow.TaskReview: locked})

	f.deadline(f.roleA, models.StepReviews, models.KindReviewer, f.now.Add(2*time.Hour))
	check("Review deadline set, applications still open", map[models.Step]string{
		models.StepReviews: "applications must close",
	}, nil)

	f.passApps(f.roleA, f.apps...)
	f.complete(models.StepApplications)
	check("Applications closed and applicants moved on", map[models.Step]string{
		models.StepReviews:    "can release",
		models.StepInterviews: "assign interviewers",
	}, map[workflow.TaskKind]workflow.Status{workflow.TaskReview: locked})

	f.release(f.roleA, models.StepReviews)
	check("Reviews released", map[models.Step]string{
		models.StepReviews:    "released",
		models.StepInterviews: "assign interviewers",
	}, map[workflow.TaskKind]workflow.Status{workflow.TaskReview: open, workflow.TaskInterview: ""})

	f.submitReviews(f.apps...)
	_, err := f.advance(f.confirmed(f.chiefA), models.StepReviews, &f.roleA, f.apps...)
	f.must(err)
	f.complete(models.StepReviews)
	for _, a := range f.apps {
		f.interview(a, f.leadA.NUID, "")
	}
	check("Reviews done, interviewers assigned", map[models.Step]string{
		models.StepInterviews: "interviewer deadline",
	}, map[workflow.TaskKind]workflow.Status{workflow.TaskInterview: locked})

	f.deadline(f.roleA, models.StepInterviews, models.KindInterviewer, f.now.Add(3*time.Hour))
	check("Interview deadline set, no interview form yet", map[models.Step]string{
		models.StepInterviews: "add interview questions",
	}, map[workflow.TaskKind]workflow.Status{workflow.TaskInterview: locked})

	_, err = f.s.workflow.Release(f.confirmed(f.chiefA), f.cycleA, f.roleA, models.StepInterviews)
	if err == nil || !strings.Contains(err.Error(), "add interview questions") {
		t.Fatalf("releasing interviews without a form: got %v", err)
	}

	f.exec("INSERT INTO interview_questions (cycle_id, role_id, question_text, question_type, score_min, score_max) VALUES (?, ?, 'Problem solving', 'score', 1, 5)", f.cycleA, f.roleA)
	check("Interview question added", map[models.Step]string{
		models.StepInterviews: "can release",
	}, nil)

	f.release(f.roleA, models.StepInterviews)
	check("Interviews released", map[models.Step]string{
		models.StepInterviews: "released",
		models.StepDecisions:  "interviews must close",
		models.StepFeedback:   "finish drafting",
	}, map[workflow.TaskKind]workflow.Status{workflow.TaskInterview: open})

	f.exec("UPDATE interviews SET submitted_at = now() WHERE application_id IN ?", f.apps)
	f.deadline(f.roleA, models.StepInterviews, models.KindInterviewer, f.now.Add(-time.Minute))
	_, err = f.advance(f.confirmed(f.chiefA), models.StepInterviews, &f.roleA, f.apps...)
	f.must(err)
	f.complete(models.StepInterviews)
	var list string
	f.must(f.db.Raw("INSERT INTO preference_lists (cycle_id, name, created_by) VALUES (?, 'Team', ?) RETURNING id", f.cycleA, f.chiefA.NUID).Scan(&list).Error)
	f.exec("INSERT INTO preference_list_members (preference_list_id, lead_nuid, added_by) VALUES (?, ?, ?)", list, f.leadA.NUID, f.chiefA.NUID)
	check("Interviews done, everyone in Decisions", map[models.Step]string{
		models.StepFeedback: "finish drafting",
	}, map[workflow.TaskKind]workflow.Status{workflow.TaskInterview: workflow.StatusDone, workflow.TaskPreferenceList: open})

	_, err = f.s.workflow.Release(f.confirmed(f.chiefA), f.cycleA, f.roleA, models.StepFeedback)
	if err == nil || !strings.Contains(err.Error(), "finish drafting") {
		t.Fatalf("releasing feedback before the draft is finished: got %v", err)
	}

	f.closeLists(f.roleA)
	var board string
	f.must(f.db.Raw("INSERT INTO drafts (cycle_id, role_id, status, created_by) VALUES (?, ?, 'complete', ?) RETURNING id", f.cycleA, f.roleA, f.chiefA.NUID).Scan(&board).Error)
	f.exec("INSERT INTO draft_teams (draft_id, preference_list_id, position) VALUES (?, ?, 0)", board, list)
	_, _, err = f.s.workflow.Decide(f.confirmed(f.chiefA), f.cycleA, f.roleA, []string{f.apps[0]})
	f.must(err)
	check("Chief finishes drafting", map[models.Step]string{
		models.StepFeedback: "can release",
	}, map[workflow.TaskKind]workflow.Status{workflow.TaskFeedback: locked})

	f.release(f.roleA, models.StepFeedback)
	check("Feedback released", map[models.Step]string{
		models.StepFeedback: "released",
	}, map[workflow.TaskKind]workflow.Status{workflow.TaskFeedback: open})
}

func TestScenarioDefaultScriptIsNotWritten(t *testing.T) {
	f := newFixture(t)
	f.reviewsDone()
	f.deadline(f.roleA, models.StepInterviews, models.KindInterviewer, f.now.Add(time.Hour))
	needsScript := func() bool {
		f.t.Helper()
		for _, a := range f.seen(f.chiefA).NextActions {
			if a.Setup != nil && *a.Setup == workflow.SetupInterviewScript && a.RoleID != nil && *a.RoleID == f.roleA {
				return true
			}
		}
		return false
	}
	f.exec(`INSERT INTO interview_script (cycle_id, role_id, intro_speech, recording_reminder, questions, closing_note, challenge_intro, challenge_tracks, post_interview_checklist)
		VALUES (?, ?, 'Hi', 'Record', '[{"prompt":"Tell us about yourself."}]', 'Thanks', '', '[]', '[]')`, f.cycleA, f.roleA)
	if !needsScript() {
		t.Fatal("an untouched default script counted as written")
	}
	f.exec("UPDATE interview_script SET updated_by = ? WHERE role_id = ?", f.chiefA.NUID, f.roleA)
	if needsScript() {
		t.Fatal("a script a chief saved still asks to be written")
	}
}
