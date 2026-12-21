package applicant

import (
	"context"
	"net/http"
	"regexp"
	"slices"
	"strings"

	"github.com/danielgtaylor/huma/v2"

	"github.com/GenerateNU/apportal/backend/internal/access"
	"github.com/GenerateNU/apportal/backend/internal/models"
	"github.com/GenerateNU/apportal/backend/internal/utils"
)

type challengeService struct {
	access      *access.Checker
	applicantDB *ApplicantDB
	challenge   *ChallengeClient
}

type ChallengeResultOutput struct {
	Body *models.ChallengeResult
}

func registerChallenge(api huma.API, s *challengeService) {
	huma.Register(api, huma.Operation{
		OperationID: "get-challenge-result",
		Method:      http.MethodGet,
		Path:        "/applicants/{nuid}/challenge",
		Summary:     "Get an applicant's technical challenge",
		Description: "Reviewer only. Their challenge repo (matched by the GitHub link in their application), which challenge they're doing, and backend scores, from the challenge server. Null when the lookup isn't configured.",
		Tags:        []string{"Applicants"},
		Errors:      []int{http.StatusUnauthorized, http.StatusBadGateway},
	}, s.get)
}

func (s *challengeService) get(ctx context.Context, in *ApplicantNUIDInput) (*ChallengeResultOutput, error) {
	if err := s.access.RequireApplicant(ctx, in.NUID, access.Review); err != nil {
		return nil, err
	}
	if !s.challenge.Configured() {
		return &ChallengeResultOutput{}, nil
	}
	appIDs, err := s.applicantDB.ApplicationIDs(ctx, in.NUID)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	visible, err := s.access.VisibleApplicationIDs(ctx, appIDs, access.Review)
	if err != nil {
		return nil, err
	}
	texts, err := s.applicantDB.GitHubAnswers(ctx, visible)
	if err != nil {
		return nil, utils.StoreErr(err)
	}
	res, err := s.challenge.Lookup(ctx, in.NUID, githubUsernames(texts))
	if err != nil {
		return nil, huma.Error502BadGateway("couldn't reach the challenge server")
	}
	return &ChallengeResultOutput{Body: res}, nil
}

var githubLink = regexp.MustCompile(`(?i)github\.com/([a-z\d](?:[a-z\d]|-[a-z\d]){0,38})`)

// Path segments that are GitHub pages, not usernames.
var notUsernames = []string{"orgs", "settings", "features", "about", "pricing", "login", "join", "topics", "marketplace", "sponsors", "apps"}

func githubUsernames(texts []string) []string {
	out := []string{}
	for _, t := range texts {
		for _, m := range githubLink.FindAllStringSubmatch(t, -1) {
			u := m[1]
			if slices.Contains(notUsernames, strings.ToLower(u)) || slices.ContainsFunc(out, func(o string) bool { return strings.EqualFold(o, u) }) {
				continue
			}
			out = append(out, u)
		}
	}
	return out
}
