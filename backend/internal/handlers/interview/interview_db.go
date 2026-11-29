package interview

import (
	"context"
	"encoding/json"
	"errors"

	"github.com/GenerateNU/apportal/backend/internal/workflow"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	"github.com/GenerateNU/apportal/backend/internal/handlers/interviewassignment"
	"github.com/GenerateNU/apportal/backend/internal/handlers/user"
	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/utils"
)

type InterviewDB struct {
	db          *gorm.DB
	users       *user.UserDB
	assignments *interviewassignment.InterviewAssignmentDB
}

func NewInterviewDB(db *gorm.DB) *InterviewDB {
	return &InterviewDB{db: db, users: user.NewUserDB(db), assignments: interviewassignment.NewInterviewAssignmentDB(db)}
}

func (i *InterviewDB) SaveInterview(ctx context.Context, in InterviewUpsert, check func(tx *gorm.DB, current *models.Interview) error, after func(tx *gorm.DB) error) error {
	return i.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var app models.Application
		if err := tx.Select("id", "cycle_id").Where("id = ?", in.ApplicationID).Take(&app).Error; err != nil {
			return utils.DBErr(err)
		}
		if err := workflow.HoldCycle(tx, app.CycleID); err != nil {
			return err
		}
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Select("id").Where("id = ?", app.ID).Take(&app).Error; err != nil {
			return err
		}
		var rows []models.Interview
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("application_id = ?", in.ApplicationID).Find(&rows).Error; err != nil {
			return err
		}
		var current *models.Interview
		if len(rows) > 0 {
			current = &rows[0]
		}
		if err := check(tx, current); err != nil {
			return err
		}
		var questions map[string]models.InterviewQuestion
		if len(in.Answers) > 0 || in.Submit {
			var err error
			if questions, err = interviewQuestionsForApplication(tx, in.ApplicationID); err != nil {
				return err
			}
			if err := validateAnswers(in.Answers, questions); err != nil {
				return err
			}
		}
		updates := map[string]any{}
		utils.SetIf(updates, "scheduled_at", in.ScheduledAt)
		utils.SetIf(updates, "conducted_at", in.ConductedAt)
		utils.SetIf(updates, "recording_url", in.RecordingURL)
		utils.SetIf(updates, "notes_url", in.NotesURL)
		utils.SetIf(updates, "rating", in.Rating)
		utils.SetIf(updates, "writeup", in.Writeup)
		if in.Submit {
			updates["submitted_at"] = gorm.Expr("COALESCE(submitted_at, NOW())")
		}
		if current == nil {
			current = &models.Interview{ApplicationID: in.ApplicationID}
			if err := tx.Create(current).Error; err != nil {
				return err
			}
		}
		if err := saveAnswers(tx, current.ID, in.InterviewerNUID, in.Answers); err != nil {
			return err
		}
		if in.Submit {
			if err := requireAnswered(tx, current.ID, questions); err != nil {
				return err
			}
		}
		if len(updates) > 0 {
			updates["updated_at"] = gorm.Expr("NOW()")
			if err := tx.Model(&models.Interview{}).Where("application_id = ?", in.ApplicationID).UpdateColumns(updates).Error; err != nil {
				return err
			}
		}
		return after(tx)
	})
}

func (i *InterviewDB) ListInterviewDetails(ctx context.Context, applicationIDs []string) ([]models.InterviewDetail, error) {
	out := []models.InterviewDetail{}
	if len(applicationIDs) == 0 {
		return out, nil
	}
	var interviews []models.Interview
	err := i.db.WithContext(ctx).Where("application_id IN ?", applicationIDs).Order("application_id").Find(&interviews).Error
	if err != nil {
		return nil, err
	}
	interviewers, err := i.assignments.ListInterviewers(ctx, applicationIDs)
	if err != nil {
		return nil, err
	}
	byInterview := map[string][]models.InterviewerDetail{}
	for _, x := range interviewers {
		byInterview[x.InterviewID] = append(byInterview[x.InterviewID], x)
	}
	ids := make([]string, len(interviews))
	for n, iv := range interviews {
		ids[n] = iv.ID
	}
	answers, err := listAnswers(i.db.WithContext(ctx), ids)
	if err != nil {
		return nil, err
	}
	for _, iv := range interviews {
		out = append(out, models.InterviewDetail{
			Interview:    iv,
			StepRef:      workflow.Ref(models.StepInterviews),
			Interviewers: utils.NonNil(byInterview[iv.ID]),
			Answers:      utils.NonNil(answers[iv.ID]),
		})
	}
	return out, nil
}

func (i *InterviewDB) GetInterviewDetail(ctx context.Context, applicationID string) (models.InterviewDetail, error) {
	list, err := i.ListInterviewDetails(ctx, []string{applicationID})
	if err != nil {
		return models.InterviewDetail{}, err
	}
	if len(list) == 0 {
		return models.InterviewDetail{}, utils.ErrNotFound
	}
	return list[0], nil
}

// defaultIntroSpeech etc. seed a new (cycle, role) script before a chief has
// customized it — bracketed placeholders stand in for cycle-specific details
// (dates, weekly hours) a chief fills in once the cycle's plans are set.
const defaultIntroSpeech = `I will try to keep this part short, but I am just going to run through the job description, some basic requirements, and some information about the overall hiring process before we get started to make sure we're on the same page before we jump into the interview.

Just to clarify, we are here today for an interview for the [role] role in Generate that starts in [cycle start date] and extends through [cycle end date], with a weekly time commitment of roughly [X] hours per week. Does that still sound like something you are willing and able to commit to?

As for the hiring process, we'll be conducting interviews until roughly [interview deadline], at which point I will be working with the rest of the team to make decisions, and acceptance emails should go out at some point before the [semester] starts. Does that all sound ok?

As a reminder, this position is only for students that will be in Boston for the entirety of the [semester] semester. If this is not your case, sadly we will not be able to continue with your candidacy. Can you confirm you will be in Boston for the entire semester (not counting breaks and weekends)?

Now, for the structure of the interview I am going to be asking a few questions that directly relate to the role. The goal of these is absolutely not to put you on the spot, so I highly encourage you to take as much time as needed to prepare your response, and let me know when you're ready. After I ask these questions I will leave plenty of time at the end of the interview for you to ask me questions, whether they be about the role, the organization, or literally anything else.

I expect this interview to take about 30 minutes, but it's important to me that I get a holistic view of your application, so if we go over by any amount that is totally fine.

And just so you know, I will be taking notes as fast as possible during the interview, so if I am looking down at my keys or am on mute or there's an awkward pause after your response just know that's what I'm up to, not anything else.

Do you have any questions about the interview or hiring process?`

const defaultRecordingReminder = `Hit record (choose cloud recording) before moving on to the questions below.`

const defaultClosingNote = `Thank you so much for the thorough answers! That's all I have, so now I'd like to open the floor for you to rapid fire any questions you may have for me.`

var defaultQuestions = json.RawMessage(`[
	{"prompt": "Tell us about yourself.", "followUps": ["What drew you to this role in particular?", "How did that background shape what you're looking for here?"]},
	{"prompt": "Why do you want to join Generate?", "followUps": ["What about our specific projects or mission stood out to you?", "Is there anything about the program structure you're still unsure about?"]},
	{"prompt": "Describe a good or bad experience you had working on a team. Why was that experience positive/negative?", "followUps": ["What would you have done differently, looking back?", "How did you address the situation in the moment?", "What did that experience teach you about your own working style?"]}
]`)

var defaultPostInterviewChecklist = json.RawMessage(`[
	"Stop the recording.",
	"In the Interview section above, summarize your thoughts in Comments.",
	"Set a Rating for this applicant.",
	"Add the recording link (and notes link, if you took any) before submitting.",
	"Submit the interview. This unlocks the recording reviewer's review."
]`)

// GetOrCreateInterviewScript fetches the (cycle, role) script, creating it
// with default content on first access so callers never see a missing row.
func (i *InterviewDB) GetOrCreateInterviewScript(ctx context.Context, cycleID string, role string) (models.InterviewScript, error) {
	db := i.db.WithContext(ctx)
	var script models.InterviewScript
	err := db.Where("cycle_id = ? AND role_id = ?", cycleID, role).Take(&script).Error
	if !errors.Is(err, gorm.ErrRecordNotFound) {
		return script, err
	}

	script = models.InterviewScript{
		CycleID:                cycleID,
		RoleID:                 role,
		IntroSpeech:            defaultIntroSpeech,
		RecordingReminder:      defaultRecordingReminder,
		Questions:              defaultQuestions,
		ClosingNote:            defaultClosingNote,
		ChallengeTracks:        json.RawMessage(`[]`),
		PostInterviewChecklist: defaultPostInterviewChecklist,
	}
	res := db.Select("cycle_id", "role_id", "intro_speech", "recording_reminder", "questions",
		"closing_note", "challenge_intro", "challenge_tracks", "post_interview_checklist").
		Clauses(clause.OnConflict{DoNothing: true}, clause.Returning{}).
		Create(&script)
	if res.Error != nil || res.RowsAffected > 0 {
		return script, res.Error
	}

	// Lost a race with a concurrent create; read what the other writer inserted.
	script = models.InterviewScript{}
	err = db.Where("cycle_id = ? AND role_id = ?", cycleID, role).Take(&script).Error
	return script, err
}

// UpdateInterviewScript replaces a (cycle, role) script's content.
func (i *InterviewDB) UpdateInterviewScript(ctx context.Context, cycleID string, role string, in InterviewScriptUpdate) (models.InterviewScript, error) {
	return utils.UpdateReturning[models.InterviewScript](i.db.WithContext(ctx), map[string]any{
		"intro_speech":             in.IntroSpeech,
		"recording_reminder":       in.RecordingReminder,
		"questions":                models.JSONValue(in.Questions),
		"closing_note":             in.ClosingNote,
		"challenge_intro":          in.ChallengeIntro,
		"challenge_tracks":         models.JSONValue(in.ChallengeTracks),
		"post_interview_checklist": models.JSONValue(in.PostInterviewChecklist),
		"updated_by":               in.UpdatedBy,
		"updated_at":               gorm.Expr("NOW()"),
	}, "cycle_id = ? AND role_id = ?", cycleID, role)
}
