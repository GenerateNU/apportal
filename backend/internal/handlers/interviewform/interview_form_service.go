package interviewform

import (
	"context"
	"errors"
	"strings"

	"github.com/danielgtaylor/huma/v2"

	"github.com/GenerateNU/apportal/backend/internal/access"
	"github.com/GenerateNU/apportal/backend/internal/handlers/reviewquestion"
	"github.com/GenerateNU/apportal/backend/internal/handlers/role"
	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/utils"
	"github.com/GenerateNU/apportal/backend/internal/workflow"
)

type interviewFormService struct {
	access   *access.Checker
	formDB   *InterviewFormDB
	roleDB   *role.RoleDB
	workflow *workflow.Service
}

func (s *interviewFormService) requireEditable(ctx context.Context, cycleID, roleID string) error {
	return s.workflow.RequireSetupEditable(ctx, cycleID, roleID, workflow.SetupInterviewForm)
}

func (s *interviewFormService) get(ctx context.Context, in *GetInterviewFormInput) (*InterviewFormOutput, error) {
	if err := s.access.CanCycle(ctx, access.ReviewCycle, in.ID); err != nil {
		return nil, err
	}
	if err := s.workflow.RequireSetupVisible(ctx, in.ID, workflow.SetupInterviewForm); err != nil {
		return nil, err
	}
	var roleID *string
	if in.RoleID != "" {
		if err := role.ParseRoleID(in.RoleID); err != nil {
			return nil, err
		}
		roleID = &in.RoleID
	}
	form, err := s.formDB.GetForm(ctx, in.ID, roleID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	return &InterviewFormOutput{Body: form}, nil
}

func (s *interviewFormService) createSection(ctx context.Context, in *CreateInterviewSectionInput) (*InterviewSectionOutput, error) {
	if err := s.access.CanCycle(ctx, access.ManageCycle, in.ID); err != nil {
		return nil, err
	}
	name := strings.TrimSpace(in.Body.Name)
	if name == "" {
		return nil, huma.Error422UnprocessableEntity("name is required")
	}
	if err := role.RequireCycleRole(ctx, s.roleDB, in.ID, in.Body.RoleID); err != nil {
		return nil, err
	}
	if err := s.requireEditable(ctx, in.ID, in.Body.RoleID); err != nil {
		return nil, err
	}
	section := models.InterviewSection{CycleID: in.ID, RoleID: in.Body.RoleID, Name: name, DisplayOrder: in.Body.DisplayOrder}
	if err := s.formDB.CreateSection(ctx, &section); err != nil {
		return nil, utils.StoreErr(err)
	}
	return &InterviewSectionOutput{Body: section}, nil
}

func (s *interviewFormService) existingSection(ctx context.Context, id string) (models.InterviewSection, error) {
	if err := s.access.CanCycleOf(ctx, access.ManageCycle, "interview_sections", id); err != nil {
		return models.InterviewSection{}, err
	}
	section, err := s.formDB.GetSection(ctx, id)
	if err != nil {
		return section, utils.StoreErr(err)
	}
	return section, s.requireEditable(ctx, section.CycleID, section.RoleID)
}

func (s *interviewFormService) updateSection(ctx context.Context, in *UpdateInterviewSectionInput) (*InterviewSectionOutput, error) {
	if _, err := s.existingSection(ctx, in.ID); err != nil {
		return nil, err
	}
	name := in.Body.Name
	if name != nil {
		trimmed := strings.TrimSpace(*name)
		if trimmed == "" {
			return nil, huma.Error422UnprocessableEntity("name can't be empty")
		}
		name = &trimmed
	}
	section, err := s.formDB.UpdateSection(ctx, in.ID, name, in.Body.DisplayOrder)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	return &InterviewSectionOutput{Body: section}, nil
}

func (s *interviewFormService) deleteSection(ctx context.Context, in *DeleteInterviewSectionInput) (*struct{}, error) {
	if _, err := s.existingSection(ctx, in.ID); err != nil {
		return nil, err
	}
	if err := s.formDB.DeleteSection(ctx, in.ID, in.DeleteQuestions); err != nil {
		return nil, utils.StoreErr(err)
	}
	return nil, nil
}

func (s *interviewFormService) requireSectionOf(ctx context.Context, sectionID, cycleID, roleID string) error {
	section, err := s.formDB.GetSection(ctx, sectionID)
	if errors.Is(err, utils.ErrNotFound) || (err == nil && (section.CycleID != cycleID || section.RoleID != roleID)) {
		return huma.Error422UnprocessableEntity("section_id is not a section of this position's interview form")
	}
	if err != nil {
		return utils.StoreErr(err)
	}
	return nil
}

func (s *interviewFormService) createQuestion(ctx context.Context, in *CreateInterviewQuestionInput) (*InterviewQuestionOutput, error) {
	if err := s.access.CanCycle(ctx, access.ManageCycle, in.ID); err != nil {
		return nil, err
	}
	qType := in.Body.QuestionType
	if qType == "" {
		qType = models.QuestionLongAnswer
	}
	if !qType.Valid() || qType.ApplicationOnly() {
		return nil, huma.Error422UnprocessableEntity("invalid question_type")
	}
	if err := role.RequireCycleRole(ctx, s.roleDB, in.ID, in.Body.RoleID); err != nil {
		return nil, err
	}
	if in.Body.SectionID != nil {
		if err := utils.RequireUUIDs("section_id", *in.Body.SectionID); err != nil {
			return nil, err
		}
		if err := s.requireSectionOf(ctx, *in.Body.SectionID, in.ID, in.Body.RoleID); err != nil {
			return nil, err
		}
	}
	if err := s.requireEditable(ctx, in.ID, in.Body.RoleID); err != nil {
		return nil, err
	}
	scoreMin, scoreMax, err := reviewquestion.ResolveScale(qType, in.Body.ScoreMin, in.Body.ScoreMax)
	if err != nil {
		return nil, err
	}
	required, ranked := true, true
	if in.Body.IsRequired != nil {
		required = *in.Body.IsRequired
	}
	if in.Body.Ranked != nil {
		ranked = *in.Body.Ranked
	}

	q := models.InterviewQuestion{
		CycleID:      in.ID,
		RoleID:       in.Body.RoleID,
		SectionID:    in.Body.SectionID,
		QuestionText: in.Body.QuestionText,
		QuestionType: qType,
		IsRequired:   required,
		DisplayOrder: in.Body.DisplayOrder,
		Options:      in.Body.Options,
		Description:  in.Body.Description,
		ScoreMin:     scoreMin,
		ScoreMax:     scoreMax,
		Ranked:       ranked,
	}
	if err := s.formDB.CreateQuestion(ctx, &q); err != nil {
		return nil, utils.StoreErr(err)
	}
	return &InterviewQuestionOutput{Body: q}, nil
}

func (s *interviewFormService) updateQuestion(ctx context.Context, in *UpdateInterviewQuestionInput) (*InterviewQuestionOutput, error) {
	if err := s.access.CanCycleOf(ctx, access.ManageCycle, "interview_questions", in.ID); err != nil {
		return nil, err
	}
	cur, err := s.formDB.GetQuestion(ctx, in.ID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	if err := s.requireEditable(ctx, cur.CycleID, cur.RoleID); err != nil {
		return nil, err
	}
	b := in.Body
	if b.QuestionType != nil && (!b.QuestionType.Valid() || b.QuestionType.ApplicationOnly()) {
		return nil, huma.Error422UnprocessableEntity("invalid question_type")
	}
	if b.SectionID != nil && !b.ClearSection {
		if err := utils.RequireUUIDs("section_id", *b.SectionID); err != nil {
			return nil, err
		}
		if err := s.requireSectionOf(ctx, *b.SectionID, cur.CycleID, cur.RoleID); err != nil {
			return nil, err
		}
	}

	upd := InterviewQuestionUpdate{
		SectionID:        b.SectionID,
		ClearSection:     b.ClearSection,
		QuestionText:     b.QuestionText,
		QuestionType:     b.QuestionType,
		IsRequired:       b.IsRequired,
		DisplayOrder:     b.DisplayOrder,
		Options:          b.Options,
		Description:      b.Description,
		ClearDescription: b.ClearDescription,
		Ranked:           b.Ranked,
	}
	if b.QuestionType != nil || b.ScoreMin != nil || b.ScoreMax != nil {
		upd.ScoreMin, upd.ScoreMax, err = reviewquestion.MergeScale(cur.QuestionType, cur.ScoreMin, cur.ScoreMax, b.QuestionType, b.ScoreMin, b.ScoreMax)
		if err != nil {
			return nil, err
		}
		upd.SetScale = true
	}

	q, err := s.formDB.UpdateQuestion(ctx, in.ID, upd)
	if errors.Is(err, reviewquestion.ErrScaleLocked) {
		return nil, huma.Error409Conflict("this question's scale can't change after interviews have scored it")
	}
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	return &InterviewQuestionOutput{Body: q}, nil
}

func (s *interviewFormService) deleteQuestion(ctx context.Context, in *DeleteInterviewQuestionInput) (*struct{}, error) {
	if err := s.access.CanCycleOf(ctx, access.ManageCycle, "interview_questions", in.ID); err != nil {
		return nil, err
	}
	cur, err := s.formDB.GetQuestion(ctx, in.ID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	if err := s.requireEditable(ctx, cur.CycleID, cur.RoleID); err != nil {
		return nil, err
	}
	if err := s.formDB.DeleteQuestion(ctx, in.ID); err != nil {
		return nil, utils.StoreErr(err)
	}
	return nil, nil
}
