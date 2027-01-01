package server

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

// Reading the versions of a page (spec 037, T015/T016): who wrote each one, on
// both doors, and a body in the shape this instance's pages have.

type listedRevision struct {
	ID      string `json:"id"`
	By      string `json:"by"`
	Current bool   `json:"current"`
}

func listRevisions(t *testing.T, w editWorld, page string) map[string]listedRevision {
	t.Helper()
	rec := requestAs(t, w.s, w.cookie, "GET", "/api/pages/"+page+"/revisions", "")
	if rec.Code != 200 {
		t.Fatalf("list: %d %s", rec.Code, rec.Body)
	}
	var list []listedRevision
	if err := json.Unmarshal(rec.Body.Bytes(), &list); err != nil {
		t.Fatal(err)
	}
	out := map[string]listedRevision{}
	for _, r := range list {
		out[r.ID] = r
	}
	return out
}

func agentsRevisions(t *testing.T, w editWorld, page string) map[string]listedRevision {
	t.Helper()
	res, err := w.s.mcpPageHistory(page, 50)
	if err != nil {
		t.Fatal(err)
	}
	var got struct {
		Revisions []listedRevision `json:"revisions"`
	}
	if err := json.Unmarshal([]byte(res), &got); err != nil {
		t.Fatalf("%v: %s", err, res)
	}
	out := map[string]listedRevision{}
	for _, r := range got.Revisions {
		out[r.ID] = r
	}
	return out
}

// An agent acts as the person it belongs to, and a save from the browser
// leaves no trace in the activity log. So the log's next entry by that person
// can be their agent's, hours later: it marked what they had typed as the
// agent's work, over MCP since the first release of that list (#1699). Each
// way in says for itself who writes.
func TestAVersionSaysWhetherAPersonOrAnAgentWroteIt(t *testing.T) {
	w := newEditWorld(t)
	token := mcpToken(t, w.s, w.u.ID, "write")
	body := `{"content":` + blocksOf(para("a", "Saved over REST")) + `}`
	patch := func(page string, auth func(*http.Request)) {
		r := httptest.NewRequest("PATCH", "/api/pages/"+page, strings.NewReader(body))
		auth(r)
		rec := httptest.NewRecorder()
		w.s.ServeHTTP(rec, r)
		if rec.Code != 200 {
			t.Fatalf("save: %d %s", rec.Code, rec.Body)
		}
	}
	tool := func(name, args string) func(page string) {
		return func(page string) {
			if _, err := callTool(t, w.s, w.u, name, strings.ReplaceAll(args, "PAGE", page)); err != nil {
				t.Fatalf("%s: %v", name, err)
			}
		}
	}
	for name, c := range map[string]struct {
		write func(page string)
		want  string
	}{
		"a person in the browser": {func(page string) {
			if rec := requestAs(t, w.s, w.cookie, "PATCH", "/api/pages/"+page, body); rec.Code != 200 {
				t.Fatalf("save: %d %s", rec.Code, rec.Body)
			}
			// Their agent is at work on the same page a moment later.
			w.s.audit("agent", w.u.ID, w.u.Name, "write_content", page, w.ws, "")
		}, "human"},
		"a script with a token": {func(page string) {
			patch(page, func(r *http.Request) { r.Header.Set("Authorization", "Bearer "+token) })
		}, "agent"},
		"an agent that replaces":  {tool("write_content", `{"page_id":"PAGE","mode":"replace","markdown":"New"}`), "agent"},
		"an agent that adds text": {tool("write_content", `{"page_id":"PAGE","markdown":"More"}`), "agent"},
		"a version from before":   {func(page string) { oldRevision(t, w, page, time.Hour, "Earlier") }, "unknown"},
	} {
		page := w.page(t, blocksOf(para("a", "The present text")))
		c.write(page)
		for door, list := range map[string]map[string]listedRevision{"browser": listRevisions(t, w, page), "agent": agentsRevisions(t, w, page)} {
			if len(list) != 1 {
				t.Fatalf("%s: %d versions, want 1", name, len(list))
			}
			for _, r := range list {
				if r.By != c.want {
					t.Errorf("%s, read by the %s: by %q, want %q", name, door, r.By, c.want)
				}
			}
		}
	}
}

// The version that holds what the page says now is marked, so the history can
// tell it from those there is something to go back to.
func TestTheVersionThatIsThePageNowIsMarked(t *testing.T) {
	w := newEditWorld(t)
	page := w.page(t, blocksOf(para("a", "The present text")))
	same := oldRevision(t, w, page, 3*time.Hour, "The present text")
	other := oldRevision(t, w, page, 2*time.Hour, "Something else")
	again := oldRevision(t, w, page, time.Hour, "The present text")
	list := listRevisions(t, w, page)
	if !list[again].Current || list[other].Current || list[same].Current {
		t.Errorf("only the newest one with the present text is the page now: %+v", list)
	}
}

// Versions from before the conversion keep the old editor's shape. Shown as
// they were stored, the new editor could not draw them (R3).
func TestAVersionIsReadInTheInstancesShape(t *testing.T) {
	for _, converted := range []bool{false, true} {
		w := newEditWorld(t)
		page := w.page(t, blocksOf(para("a", "The present text")))
		rev := oldRevision(t, w, page, time.Hour, "The earlier text")
		if converted {
			w.s.setSetting(blockFormatAtKey, now())
		}
		rec := requestAs(t, w.s, w.cookie, "GET", "/api/pages/"+page+"/revisions/"+rev, "")
		var got struct {
			Content json.RawMessage `json:"content"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &got); rec.Code != 200 || err != nil {
			t.Fatalf("read: %d %s", rec.Code, rec.Body)
		}
		if !w.s.bodyFitsInstance(got.Content) || !strings.Contains(string(got.Content), "The earlier text") {
			t.Errorf("converted=%v: read as %s", converted, got.Content)
		}
	}
}

// Somebody else's private page gives away neither its list nor a version.
func TestVersionsOfAPageTheCallerMayNotRead(t *testing.T) {
	w := newEditWorld(t)
	page := w.page(t, blocksOf(para("a", "The present text")))
	rev := oldRevision(t, w, page, time.Hour, "The earlier text")
	w.s.db.Exec(`UPDATE pages SET visibility = 'private' WHERE id = ?`, page)
	stranger, cookie := signedIn(t, w.s, "stranger@example.test")
	w.s.db.Exec(`INSERT INTO workspace_members (workspace_id, user_id, role) VALUES (?, ?, 'member')`, w.ws, stranger)
	for _, path := range []string{"", "/" + rev} {
		if rec := requestAs(t, w.s, cookie, "GET", "/api/pages/"+page+"/revisions"+path, ""); rec.Code != 404 || strings.Contains(rec.Body.String(), "earlier") {
			t.Errorf("revisions%s: %d %s", path, rec.Code, rec.Body)
		}
	}
	// Nor through a page they may read.
	own := w.s.makePage(t, w.ws, stranger, "", "Mine", `{}`)
	if rec := requestAs(t, w.s, cookie, "GET", "/api/pages/"+own+"/revisions/"+rev, ""); rec.Code != 404 {
		t.Errorf("another page's version: %d %s", rec.Code, rec.Body)
	}
}
