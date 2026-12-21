package models

import "time"

// ChallengeResult is an applicant's technical challenge as the challenge server sees it.
type ChallengeResult struct {
	GitHubUsername *string            `json:"github_username,omitempty" doc:"From a github.com link in their application"`
	Repo           *ChallengeRepo     `json:"repo,omitempty"`
	ReposChecked   bool               `json:"repos_checked" doc:"False when GitHub couldn't be checked, so a missing repo means unknown"`
	Candidate      *ChallengeActivity `json:"candidate,omitempty" doc:"Nil until they register with the challenge API"`
}

type ChallengeRepo struct {
	Name      string    `json:"name"`
	URL       string    `json:"url"`
	CreatedAt time.Time `json:"created_at"`
	PushedAt  time.Time `json:"pushed_at"`
}

type ChallengeActivity struct {
	Email            string     `json:"email"`
	RegisteredAt     time.Time  `json:"registered_at"`
	Tracks           []string   `json:"tracks" doc:"backend, frontend: the challenges they've made requests for"`
	RunCount         int        `json:"run_count"`
	FinishedRuns     int        `json:"finished_runs"`
	BestAccuracy     *float64   `json:"best_accuracy,omitempty"`
	LastAccuracy     *float64   `json:"last_accuracy,omitempty"`
	BackendRequests  int        `json:"backend_requests"`
	FrontendRequests int        `json:"frontend_requests"`
	LastActiveAt     *time.Time `json:"last_active_at,omitempty"`
	AdminURL         string     `json:"admin_url"`
}
