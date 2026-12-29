package interview

import (
	"context"
	"encoding/json"

	"github.com/GenerateNU/apportal/backend/internal/handlers/role"
	"github.com/GenerateNU/apportal/backend/internal/utils"
	"github.com/danielgtaylor/huma/v2"

	"github.com/GenerateNU/apportal/backend/internal/access"
	"github.com/GenerateNU/apportal/backend/internal/workflow"
)

type interviewScriptService struct {
	workflow    *workflow.Service
	access      *access.Checker
	interviewDB *InterviewDB
	roleDB      *role.RoleDB
}

func (s *interviewScriptService) get(ctx context.Context, in *GetInterviewScriptInput) (*InterviewScriptOutput, error) {
	if err := s.access.CanCycle(ctx, access.ReviewCycle, in.ID); err != nil {
		return nil, err
	}
	if err := s.workflow.RequireSetupVisible(ctx, in.ID, workflow.SetupInterviewScript); err != nil {
		return nil, err
	}
	if err := role.RequireCycleRole(ctx, s.roleDB, in.ID, in.RoleID); err != nil {
		return nil, err
	}
	script, err := s.interviewDB.GetOrCreateInterviewScript(ctx, in.ID, in.RoleID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	return &InterviewScriptOutput{Body: script}, nil
}

func (s *interviewScriptService) update(ctx context.Context, in *UpdateInterviewScriptInput) (*InterviewScriptOutput, error) {
	if err := role.ParseRoleID(in.RoleID); err != nil {
		return nil, err
	}
	if err := s.access.CanCycle(ctx, access.ManageCycle, in.ID); err != nil {
		return nil, err
	}
	if err := s.workflow.RequireSetupEditable(ctx, in.ID, in.RoleID, workflow.SetupInterviewScript); err != nil {
		return nil, err
	}
	upd, err := scriptUpdate(ctx, in.Body)
	if err != nil {
		return nil, err
	}
	script, err := s.interviewDB.UpdateInterviewScript(ctx, upd, "cycle_id = ? AND role_id = ? AND name = ''", in.ID, in.RoleID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	return &InterviewScriptOutput{Body: script}, nil
}

func scriptUpdate(ctx context.Context, b ScriptBody) (InterviewScriptUpdate, error) {
	if !json.Valid(b.Questions) {
		return InterviewScriptUpdate{}, huma.Error422UnprocessableEntity("questions must be valid JSON")
	}
	if !json.Valid(b.ChallengeTracks) {
		return InterviewScriptUpdate{}, huma.Error422UnprocessableEntity("challenge_tracks must be valid JSON")
	}
	if !json.Valid(b.PostInterviewChecklist) {
		return InterviewScriptUpdate{}, huma.Error422UnprocessableEntity("post_interview_checklist must be valid JSON")
	}
	return InterviewScriptUpdate{
		IntroSpeech:            b.IntroSpeech,
		RecordingReminder:      b.RecordingReminder,
		Questions:              b.Questions,
		ClosingNote:            b.ClosingNote,
		ChallengeIntro:         b.ChallengeIntro,
		ChallengeTracks:        b.ChallengeTracks,
		PostInterviewChecklist: b.PostInterviewChecklist,
		UpdatedBy:              utils.CurrentActor(ctx).NUID,
	}, nil
}
