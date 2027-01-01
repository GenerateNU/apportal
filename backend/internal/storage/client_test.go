package storage

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
)

func TestEnsureBucketCreatesBothAndScriptImagesArePublic(t *testing.T) {
	var mu sync.Mutex
	created := map[string]map[string]any{}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		var b map[string]any
		_ = json.Unmarshal(body, &b)
		mu.Lock()
		created[b["id"].(string)] = b
		mu.Unlock()
		w.WriteHeader(http.StatusOK)
	}))
	defer srv.Close()

	if err := NewClient(srv.URL, "key").EnsureBucket(context.Background()); err != nil {
		t.Fatal(err)
	}
	if created[Bucket]["public"] != false {
		t.Errorf("application uploads must stay private: %v", created[Bucket])
	}
	images := created[ScriptImageBucket]
	if images["public"] != true {
		t.Errorf("script images should be public: %v", images)
	}
	if types, _ := images["allowed_mime_types"].([]any); len(types) != 4 {
		t.Errorf("want png, jpeg, gif, webp, got %v", images["allowed_mime_types"])
	}
}

func TestScriptImageUploadAndPublicURL(t *testing.T) {
	var gotPath string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotPath = r.URL.Path
		_, _ = w.Write([]byte(`{"url":"/object/upload/sign/script-images/cycles/c/x.png?token=t"}`))
	}))
	defer srv.Close()

	c := NewClient(srv.URL, "key")
	up, err := c.CreateScriptImageUploadURL(context.Background(), "cycles/c/x.png")
	if err != nil {
		t.Fatal(err)
	}
	if gotPath != "/storage/v1/object/upload/sign/script-images/cycles/c/x.png" {
		t.Errorf("signed the wrong bucket or path: %s", gotPath)
	}
	if !strings.HasPrefix(up, srv.URL+"/storage/v1/object/upload/sign/script-images/") {
		t.Errorf("upload url: %s", up)
	}
	if got := c.ScriptImageURL("cycles/c/x.png"); got != srv.URL+"/storage/v1/object/public/script-images/cycles/c/x.png" {
		t.Errorf("public url: %s", got)
	}
}
