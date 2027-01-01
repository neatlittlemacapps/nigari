package server

import (
	"net/http/httptest"
	"strings"
	"testing"
)

// #68: "Stop sharing does not revoke a public page". The server side always
// deleted the link; what kept a page public was the menu publishing it again
// when it was opened to check. This pins the server half: a revoked address
// answers 404 at once, and no answer about a shared page may be kept by a cache
// between the visitor and the server, where it would outlive the revoke.

// #1705: a request that cannot be read must not publish the page without the
// password it asked for, and a link that could not be removed or replaced is
// said to be live still.
func TestASharingRequestThatFailsSaysSoAndChangesNothing(t *testing.T) {
	s := testServer(t)
	uid, cookie := signedIn(t, s, "author@example.test")
	page := s.makePage(t, s.firstWorkspaceOf(t, uid), uid, "", "Launch notes", `{}`)
	do := func(method, body string) int {
		req := httptest.NewRequest(method, "/api/pages/"+page+"/share", strings.NewReader(body))
		req.Header.Set("Cookie", cookie)
		rec := httptest.NewRecorder()
		s.ServeHTTP(rec, req)
		return rec.Code
	}
	if code := do("POST", `{"password":1234,"expiresInDays":7}`); code != 400 || s.liveShared([]string{page})[page] {
		t.Errorf("a password that is no text: %d, shared %v", code, s.liveShared([]string{page})[page])
	}
	if code := do("POST", ""); code != 200 {
		t.Errorf("no body is no options: %d", code)
	}
	var before string
	if err := s.db.QueryRow(`SELECT token_hash FROM share_links WHERE page_id = ?`, page).Scan(&before); err != nil {
		t.Fatal(err)
	}
	for _, c := range []struct{ when, method string }{{"DELETE", "DELETE"}, {"INSERT", "POST"}} {
		if _, err := s.db.Exec(`CREATE TRIGGER refuse BEFORE ` + c.when + ` ON share_links BEGIN SELECT RAISE(ABORT, 'no'); END`); err != nil {
			t.Fatal(err)
		}
		if code := do(c.method, "{}"); code != 500 {
			t.Errorf("%s that the database refuses: %d, want 500", c.method, code)
		}
		s.db.Exec(`DROP TRIGGER refuse`)
		var after string
		s.db.QueryRow(`SELECT token_hash FROM share_links WHERE page_id = ?`, page).Scan(&after)
		if after != before {
			t.Errorf("%s failed, and the link that was live is gone", c.method)
		}
	}
}

func TestStopSharingEndsTheAddressAtOnce(t *testing.T) {
	s := testServer(t)
	uid, cookie := signedIn(t, s, "author@example.test")
	ws := s.firstWorkspaceOf(t, uid)
	page := s.makePage(t, ws, uid, "", "Launch notes", `{}`)
	token := shareForTest(t, s, cookie, page)

	get := func(path string) *httptest.ResponseRecorder {
		rec := httptest.NewRecorder()
		s.ServeHTTP(rec, httptest.NewRequest("GET", path, nil))
		return rec
	}
	for _, path := range []string{"/public/" + token, "/api/public/" + token} {
		rec := get(path)
		if rec.Code != 200 {
			t.Fatalf("%s while shared: %d", path, rec.Code)
		}
		if cc := rec.Header().Get("Cache-Control"); !strings.Contains(cc, "no-store") {
			t.Errorf("%s may be cached (Cache-Control %q); a revoke would not reach that copy", path, cc)
		}
	}

	rec := httptest.NewRecorder()
	req := httptest.NewRequest("DELETE", "/api/pages/"+page+"/share", nil)
	req.Header.Set("Cookie", cookie)
	s.ServeHTTP(rec, req)
	if rec.Code != 200 {
		t.Fatalf("stop sharing: %d %s", rec.Code, rec.Body.String())
	}

	for _, path := range []string{"/public/" + token, "/api/public/" + token} {
		rec := get(path)
		if rec.Code != 404 {
			t.Errorf("%s after stop sharing: %d, want 404", path, rec.Code)
		}
		if cc := rec.Header().Get("Cache-Control"); !strings.Contains(cc, "no-store") {
			t.Errorf("%s after stop sharing may be cached (Cache-Control %q)", path, cc)
		}
	}
	if s.liveShared([]string{page})[page] {
		t.Error("the page still counts as shared after stop sharing")
	}
}
