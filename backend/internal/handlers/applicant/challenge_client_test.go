package applicant

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"slices"
	"testing"
)

func TestGitHubUsernames(t *testing.T) {
	got := githubUsernames([]string{
		"https://github.com/Ann-Lee",
		"see github.com/orgs/foo and https://www.github.com/ann-lee/repo, also github.com/bo",
	})
	if !slices.Equal(got, []string{"Ann-Lee", "bo"}) {
		t.Errorf("got %v", got)
	}
}

func TestChallengeLookup(t *testing.T) {
	var gotAuth string
	var gotBody lookupRequest
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotAuth = r.Header.Get("Authorization")
		_ = json.NewDecoder(r.Body).Decode(&gotBody)
		_, _ = w.Write([]byte(`{"reposChecked":true,
			"repos":[{"githubUsername":"bo","name":"s27-challenge-bo-li-bo","url":"https://github.com/o/r","pushedAt":"2026-12-20T00:00:00Z"}],
			"candidates":[
				{"candidateId":"c1","nuid":"001","backendRequests":3,"tracks":["backend"]},
				{"candidateId":"c2","nuid":"001","backendRequests":40,"frontendRequests":2,"tracks":["backend","frontend"],"bestAccuracy":92.5,"advances":14,
				 "runs":[{"runId":"r2","status":"active","advance":3,"requestCount":9},{"runId":"r1","status":"finished","advance":14,"accuracy":92.5,"score":80}]}]}`))
	}))
	defer srv.Close()

	if res, err := NewChallengeClient(srv.URL, "").Lookup(context.Background(), "001", nil); res != nil || err != nil {
		t.Fatalf("unconfigured: %v %v", res, err)
	}
	res, err := NewChallengeClient(srv.URL+"/", "tok").Lookup(context.Background(), "001", []string{"ann", "bo"})
	if err != nil {
		t.Fatal(err)
	}
	if gotAuth != "Bearer tok" || !slices.Equal(gotBody.NUIDs, []string{"001"}) || len(gotBody.GitHubUsernames) != 2 {
		t.Errorf("request: %q %+v", gotAuth, gotBody)
	}
	if res.Repo == nil || res.Repo.URL != "https://github.com/o/r" || *res.GitHubUsername != "bo" || !res.ReposChecked {
		t.Errorf("repo: %+v", res)
	}
	c := res.Candidate
	if c == nil || c.BackendRequests != 40 || *c.BestAccuracy != 92.5 || c.Advances != 14 {
		t.Errorf("candidate: %+v", c)
	}
	if len(c.Runs) != 2 || c.Runs[0].ID != "r2" || c.Runs[0].Advance != 3 || c.Runs[1].Accuracy == nil || *c.Runs[1].Score != 80 {
		t.Errorf("runs: %+v", c.Runs)
	}
}
