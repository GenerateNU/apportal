package applicant

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/GenerateNU/apportal/backend/internal/models"
)

// ChallengeClient calls the s27-technical-challenge server's POST /admin/lookup.
type ChallengeClient struct {
	serverURL  string
	adminToken string
	httpClient *http.Client
}

func NewChallengeClient(serverURL, adminToken string) *ChallengeClient {
	return &ChallengeClient{
		serverURL:  strings.TrimRight(serverURL, "/"),
		adminToken: adminToken,
		httpClient: &http.Client{Timeout: 10 * time.Second},
	}
}

func (c *ChallengeClient) Configured() bool { return c.serverURL != "" && c.adminToken != "" }

type lookupRequest struct {
	NUIDs           []string `json:"nuids,omitempty"`
	GitHubUsernames []string `json:"githubUsernames,omitempty"`
}

type lookupResponse struct {
	Candidates []struct {
		NUID             string     `json:"nuid"`
		Email            string     `json:"email"`
		RegisteredAt     time.Time  `json:"registeredAt"`
		Tracks           []string   `json:"tracks"`
		RunCount         int        `json:"runCount"`
		FinishedRuns     int        `json:"finishedRuns"`
		BestAccuracy     *float64   `json:"bestAccuracy"`
		LastAccuracy     *float64   `json:"lastAccuracy"`
		BackendRequests  int        `json:"backendRequests"`
		FrontendRequests int        `json:"frontendRequests"`
		LastActiveAt     *time.Time `json:"lastActiveAt"`
		Advances         int        `json:"advances"`
		Runs             []struct {
			RunID        string     `json:"runId"`
			Status       string     `json:"status"`
			Advance      int        `json:"advance"`
			Score        *float64   `json:"score"`
			Accuracy     *float64   `json:"accuracy"`
			RequestCount int        `json:"requestCount"`
			CreatedAt    time.Time  `json:"createdAt"`
			FinishedAt   *time.Time `json:"finishedAt"`
		} `json:"runs"`
	} `json:"candidates"`
	Repos []struct {
		GitHubUsername string    `json:"githubUsername"`
		Name           string    `json:"name"`
		URL            string    `json:"url"`
		CreatedAt      time.Time `json:"createdAt"`
		PushedAt       time.Time `json:"pushedAt"`
	} `json:"repos"`
	ReposChecked bool `json:"reposChecked"`
}

// Lookup returns nil when the client isn't configured.
func (c *ChallengeClient) Lookup(ctx context.Context, nuid string, usernames []string) (*models.ChallengeResult, error) {
	if !c.Configured() {
		return nil, nil
	}
	body, err := json.Marshal(lookupRequest{NUIDs: []string{nuid}, GitHubUsernames: usernames})
	if err != nil {
		return nil, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.serverURL+"/admin/lookup", bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+c.adminToken)
	req.Header.Set("Content-Type", "application/json")
	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("challenge server lookup: unexpected status %d", resp.StatusCode)
	}
	var parsed lookupResponse
	if err := json.NewDecoder(resp.Body).Decode(&parsed); err != nil {
		return nil, err
	}

	out := &models.ChallengeResult{ReposChecked: parsed.ReposChecked}
	for _, r := range parsed.Repos {
		u := r.GitHubUsername
		out.GitHubUsername = &u
		out.Repo = &models.ChallengeRepo{Name: r.Name, URL: r.URL, CreatedAt: r.CreatedAt, PushedAt: r.PushedAt}
		break
	}
	if out.GitHubUsername == nil && len(usernames) > 0 {
		out.GitHubUsername = &usernames[0]
	}
	// One NUID can register under several emails; the most active one wins.
	for _, cand := range parsed.Candidates {
		if out.Candidate != nil && cand.BackendRequests+cand.FrontendRequests <= out.Candidate.BackendRequests+out.Candidate.FrontendRequests {
			continue
		}
		tracks := cand.Tracks
		if tracks == nil {
			tracks = []string{}
		}
		runs := make([]models.ChallengeRun, 0, len(cand.Runs))
		for _, r := range cand.Runs {
			runs = append(runs, models.ChallengeRun{
				ID: r.RunID, Status: r.Status, Advance: r.Advance, Accuracy: r.Accuracy, Score: r.Score,
				RequestCount: r.RequestCount, CreatedAt: r.CreatedAt, FinishedAt: r.FinishedAt,
			})
		}
		out.Candidate = &models.ChallengeActivity{
			Email: cand.Email, RegisteredAt: cand.RegisteredAt, Tracks: tracks,
			RunCount: cand.RunCount, FinishedRuns: cand.FinishedRuns, BestAccuracy: cand.BestAccuracy, LastAccuracy: cand.LastAccuracy,
			BackendRequests: cand.BackendRequests, FrontendRequests: cand.FrontendRequests, LastActiveAt: cand.LastActiveAt,
			Advances: cand.Advances, Runs: runs,
		}
	}
	return out, nil
}
