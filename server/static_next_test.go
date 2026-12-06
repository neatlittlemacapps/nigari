package server

import (
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
)

// Spec 031: a second frontend (web-next/) is served in place of the current one
// only when main.go calls ServeFrontend (NIGARI_NEXT=1). These tests guard
// what the spec promises around that switch.

func twoBuilds() (current, next fstest.MapFS) {
	current = fstest.MapFS{
		"index.html":            {Data: []byte(`<html><link rel="stylesheet" href="/assets/current.css">current</html>`)},
		"assets/current-abc.js": {Data: []byte("current")},
		"assets/current.css":    {Data: []byte("css")},
		"sw.js":                 {Data: []byte("current worker")},
		"manifest.webmanifest":  {Data: []byte("{}")},
	}
	next = fstest.MapFS{
		"index.html":         {Data: []byte(`<html>next</html>`)},
		"assets/next-def.js": {Data: []byte("next")},
		"sw.js":              {Data: []byte("removing worker")},
	}
	return
}

func get(s *Server, path string) *httptest.ResponseRecorder {
	rec := httptest.NewRecorder()
	s.ServeHTTP(rec, httptest.NewRequest("GET", path, nil))
	return rec
}

// With the setting on, every address that falls through to the frontend gets
// the second build, with the caching rules the current build has (FR-002,
// FR-003). Server routes still answer first (spec edge case).
func TestTheSecondFrontendIsServedAfterServeFrontend(t *testing.T) {
	current, next := twoBuilds()
	s, err := New(t.TempDir(), current)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { s.Close() })
	s.ServeFrontend(next)

	for _, p := range []string{"/", "/p/abc123", "/settings"} {
		if rec := get(s, p); !strings.Contains(rec.Body.String(), "next") || rec.Header().Get("Cache-Control") != "no-cache" {
			t.Errorf("%s: got %q with Cache-Control %q, want the second build's index.html, no-cache", p, rec.Body.String(), rec.Header().Get("Cache-Control"))
		}
	}
	if rec := get(s, "/assets/next-def.js"); rec.Body.String() != "next" || !strings.Contains(rec.Header().Get("Cache-Control"), "immutable") {
		t.Errorf("hashed asset: got %q, Cache-Control %q", rec.Body.String(), rec.Header().Get("Cache-Control"))
	}
	// The worker that removes the current one must replace it, so it is
	// served by its own name, never cached (research R3).
	if rec := get(s, "/sw.js"); rec.Body.String() != "removing worker" || rec.Header().Get("Cache-Control") != "no-cache" {
		t.Errorf("sw.js: got %q, Cache-Control %q", rec.Body.String(), rec.Header().Get("Cache-Control"))
	}
	// The current build's index.html and worker are never reached: an app
	// route and /sw.js are the new build's (checked above). Its other files
	// are, beneath the new build: share pages link its stylesheet (FR-004).
	if rec := get(s, s.publicCSS); rec.Code != 200 || rec.Body.String() != "css" {
		t.Errorf("the share pages' stylesheet %s answered %d %q, want the current build's file", s.publicCSS, rec.Code, rec.Body.String())
	}
	if rec := get(s, "/api/health"); !strings.Contains(rec.Body.String(), `"status"`) {
		t.Errorf("/api/health answered %q: a server route lost to the frontend", rec.Body.String())
	}
	// Share pages keep linking the current build's stylesheet (FR-004).
	if s.publicCSS != "/assets/current.css" {
		t.Errorf("share pages link %q, want the current build's stylesheet", s.publicCSS)
	}
}

// Without the setting nothing changes: the second build is not reachable at
// all, and the current one is served as before (US2, FR-002).
func TestWithoutTheSettingTheSecondFrontendIsNotReachable(t *testing.T) {
	current, _ := twoBuilds()
	s, err := New(t.TempDir(), current)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { s.Close() })

	if rec := get(s, "/assets/next-def.js"); rec.Code != 404 {
		t.Errorf("a file of the second build answered %d, want 404", rec.Code)
	}
	if rec := get(s, "/"); !strings.Contains(rec.Body.String(), "current") {
		t.Errorf("/ answered %q, want the current build", rec.Body.String())
	}
	if rec := get(s, "/sw.js"); rec.Body.String() != "current worker" {
		t.Errorf("sw.js answered %q, want the current worker", rec.Body.String())
	}
	if rec := get(s, "/manifest.webmanifest"); rec.Header().Get("Cache-Control") != "no-cache" {
		t.Errorf("manifest Cache-Control %q, want no-cache as before", rec.Header().Get("Cache-Control"))
	}
}
