package server

import (
	"encoding/json"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

// The trash says who threw an entry away and when, and shows what is in it
// without restoring it. Both answers are read, not stored: who from the
// activity log, what from the page itself. These tests pin the reading.

func trashReq(t *testing.T, s *Server, method, path, cookie string) *httptest.ResponseRecorder {
	t.Helper()
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(method, path, nil)
	if cookie != "" {
		req.Header.Set("Cookie", cookie)
	}
	s.ServeHTTP(rec, req)
	return rec
}

func trashedList(t *testing.T, s *Server, cookie string) map[string]pageMeta {
	t.Helper()
	rec := trashReq(t, s, "GET", "/api/pages", cookie)
	if rec.Code != 200 {
		t.Fatalf("GET /api/pages: %d %s", rec.Code, rec.Body.String())
	}
	var list []pageMeta
	if err := json.Unmarshal(rec.Body.Bytes(), &list); err != nil {
		t.Fatalf("decode page list: %v", err)
	}
	out := map[string]pageMeta{}
	for _, m := range list {
		out[m.ID] = m
	}
	return out
}

func TestTrashSaysWhoAndWhen(t *testing.T) {
	s := testServer(t)
	uid, cookie := signedIn(t, s, "trash-who@example.test")
	ws := s.firstWorkspaceOf(t, uid)
	byHand := s.makePage(t, ws, uid, "", "Thrown away by hand", `{}`)
	under := s.makePage(t, ws, uid, byHand, "Went along with it", `{}`)
	byAgent := s.makePage(t, ws, uid, "", "Thrown away by an agent", `{}`)
	alive := s.makePage(t, ws, uid, "", "Still here", `{}`)

	if rec := trashReq(t, s, "DELETE", "/api/pages/"+byHand, cookie); rec.Code != 200 {
		t.Fatalf("trash in the browser: %d %s", rec.Code, rec.Body.String())
	}
	if _, err := callTool(t, s, &user{ID: uid, Name: "Test"}, "set_trashed", `{"page_id":"`+byAgent+`","trashed":true}`); err != nil {
		t.Fatalf("trash over MCP: %v", err)
	}

	got := trashedList(t, s, cookie)
	if m := got[byHand]; m.TrashedAt == "" || m.TrashedBy != "Test" || m.TrashedByAgent {
		t.Errorf("thrown by hand: at=%q by=%q agent=%v — want a time, Test, not an agent", m.TrashedAt, m.TrashedBy, m.TrashedByAgent)
	}
	if m := got[byAgent]; m.TrashedAt == "" || m.TrashedBy != "Test (MCP)" || !m.TrashedByAgent {
		t.Errorf("thrown by an agent: at=%q by=%q agent=%v — want a time, Test (MCP), an agent", m.TrashedAt, m.TrashedBy, m.TrashedByAgent)
	}
	// The log names the page that was acted on. A sub-page that went along is
	// in the trash, with the time, but it is not an entry of its own — nobody
	// is named for it, and the sidebar never asks.
	if m := got[under]; m.TrashedAt == "" || m.TrashedBy != "" {
		t.Errorf("sub-page that went along: at=%q by=%q — want a time and nobody", m.TrashedAt, m.TrashedBy)
	}
	if m := got[alive]; m.TrashedAt != "" || m.TrashedBy != "" {
		t.Errorf("a live page carries trash fields: at=%q by=%q", m.TrashedAt, m.TrashedBy)
	}
}

// An agent trashed the page and took it back out; then a person put it in the
// trash again. The person is named, not the agent.
func TestTrashNamesWhoeverPutItThereLast(t *testing.T) {
	s := testServer(t)
	uid, cookie := signedIn(t, s, "trash-last@example.test")
	ws := s.firstWorkspaceOf(t, uid)
	pg := s.makePage(t, ws, uid, "", "Back and forth", `{}`)
	agent := &user{ID: uid, Name: "Test"}

	if _, err := callTool(t, s, agent, "set_trashed", `{"page_id":"`+pg+`","trashed":true}`); err != nil {
		t.Fatalf("agent trashes: %v", err)
	}
	if _, err := callTool(t, s, agent, "set_trashed", `{"page_id":"`+pg+`","trashed":false}`); err != nil {
		t.Fatalf("agent restores: %v", err)
	}
	if rec := trashReq(t, s, "DELETE", "/api/pages/"+pg, cookie); rec.Code != 200 {
		t.Fatalf("person trashes: %d %s", rec.Code, rec.Body.String())
	}
	if m := trashedList(t, s, cookie)[pg]; m.TrashedBy != "Test" || m.TrashedByAgent {
		t.Errorf("by=%q agent=%v — the person put it there last, not the agent", m.TrashedBy, m.TrashedByAgent)
	}
}

func TestPreviewShowsATrashedPageAndRunsNothing(t *testing.T) {
	s := testServer(t)
	uid, cookie := signedIn(t, s, "trash-preview@example.test")
	ws := s.firstWorkspaceOf(t, uid)
	pg := s.makePage(t, ws, uid, "", "Contract notes", `{}`)
	content := `[{"type":"paragraph","content":[{"type":"text","text":"Notice period: three months","styles":{}}]},` +
		`{"type":"paragraph","content":[{"type":"text","text":"<script>alert(1)</script>","styles":{}}]}]`
	if _, err := s.db.Exec(`UPDATE pages SET content = ? WHERE id = ?`, content, pg); err != nil {
		t.Fatal(err)
	}
	if rec := trashReq(t, s, "DELETE", "/api/pages/"+pg, cookie); rec.Code != 200 {
		t.Fatalf("trash: %d", rec.Code)
	}

	rec := trashReq(t, s, "GET", "/api/pages/"+pg+"/preview", cookie)
	if rec.Code != 200 {
		t.Fatalf("preview of a trashed page: %d %s", rec.Code, rec.Body.String())
	}
	body := rec.Body.String()
	for _, want := range []string{"Contract notes", "Notice period: three months"} {
		if !strings.Contains(body, want) {
			t.Errorf("preview is missing %q", want)
		}
	}
	// No script of its own, and the page's text escaped — and even if either
	// failed, the response itself forbids scripts.
	if strings.Contains(strings.ToLower(body), "<script") {
		t.Error("preview contains a <script> element")
	}
	csp := rec.Header().Get("Content-Security-Policy")
	if !strings.Contains(csp, "sandbox") || strings.Contains(csp, "allow-scripts") {
		t.Errorf("CSP %q must sandbox the document without allow-scripts", csp)
	}
	if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "text/html") {
		t.Errorf("Content-Type %q", ct)
	}

	// Reading rules, unchanged: somebody outside the workspace gets nothing, and
	// neither does a caller without a session.
	_, stranger := signedIn(t, s, "trash-stranger@example.test")
	if rec := trashReq(t, s, "GET", "/api/pages/"+pg+"/preview", stranger); rec.Code != 404 {
		t.Errorf("stranger: %d, want 404", rec.Code)
	}
	if rec := trashReq(t, s, "GET", "/api/pages/"+pg+"/preview", ""); rec.Code == 200 {
		t.Error("anonymous caller got the preview")
	}
}

// The case that decides how the log is read. An agent trashed X on its own an
// hour ago and restored it; today a person trashed X's parent, which took X
// along, and X ended up in a batch of its own, so restoring the parent left X
// behind. Until #1141 an agent's restore of the parent alone did that; now
// only data from before it can, so the test moves X's trash time by hand. Everything logged ON X is the agent's: an old trashing and a restore.
// Neither put X where it is, and the entry must say nobody rather than blame
// the agent. Recency would name the restore; any trashing on X would name the
// hour-old one.
func TestTrashNamesNobodyItCannotPlace(t *testing.T) {
	s := testServer(t)
	uid, cookie := signedIn(t, s, "trash-nobody@example.test")
	ws := s.firstWorkspaceOf(t, uid)
	parent := s.makePage(t, ws, uid, "", "Parent", `{}`)
	x := s.makePage(t, ws, uid, parent, "X", `{}`)
	agent := &user{ID: uid, Name: "Test"}

	if _, err := callTool(t, s, agent, "set_trashed", `{"page_id":"`+x+`","trashed":true}`); err != nil {
		t.Fatal(err)
	}
	if _, err := callTool(t, s, agent, "set_trashed", `{"page_id":"`+x+`","trashed":false}`); err != nil {
		t.Fatal(err)
	}
	hourAgo := time.Now().UTC().Add(-time.Hour).Format(time.RFC3339Nano)
	if _, err := s.db.Exec(`UPDATE audit_log SET created_at = ? WHERE page_id = ? AND action = 'trash_page'`, hourAgo, x); err != nil {
		t.Fatal(err)
	}
	if rec := trashReq(t, s, "DELETE", "/api/pages/"+parent, cookie); rec.Code != 200 {
		t.Fatalf("person trashes the parent: %d", rec.Code)
	}
	if _, err := s.db.Exec(`UPDATE pages SET trashed_at = ? WHERE id = ?`, time.Now().UTC().Add(-time.Minute).Format(time.RFC3339Nano), x); err != nil {
		t.Fatal(err)
	}
	if _, err := callTool(t, s, agent, "set_trashed", `{"page_id":"`+parent+`","trashed":false}`); err != nil {
		t.Fatal(err)
	}

	m := trashedList(t, s, cookie)[x]
	if !m.Trashed || m.TrashedAt == "" {
		t.Fatalf("X should still be in the trash: %+v", m)
	}
	if m.TrashedBy != "" || m.TrashedByAgent {
		t.Errorf("by=%q agent=%v — nothing on X put it there; want nobody named", m.TrashedBy, m.TrashedByAgent)
	}
}

// An agent's restore brings back what went to the trash together, as the
// browser's Restore does (#1141): it used to bring back the page alone, and an
// agent undoing its own trash got an empty page. A sub-page trashed on its own
// earlier stays in the trash. Trashing a page already in the trash is refused
// instead of reported as moved.
func TestAnAgentRestoresTheWholeBatch(t *testing.T) {
	s := testServer(t)
	uid, cookie := signedIn(t, s, "trash-batch@example.test")
	ws := s.firstWorkspaceOf(t, uid)
	root := s.makePage(t, ws, uid, "", "Demo trip", `{}`)
	a := s.makePage(t, ws, uid, root, "Flights", `{}`)
	b := s.makePage(t, ws, uid, a, "Seats", `{}`)
	lone := s.makePage(t, ws, uid, root, "Hotel", `{}`)
	agent := &user{ID: uid, Name: "Test"}
	trashed := func(id string) bool {
		var at *string
		s.db.QueryRow(`SELECT trashed_at FROM pages WHERE id = ?`, id).Scan(&at)
		return at != nil
	}

	if _, err := callTool(t, s, agent, "set_trashed", `{"page_id":"`+lone+`","trashed":true}`); err != nil {
		t.Fatal(err)
	}
	time.Sleep(2 * time.Millisecond) // a batch of its own
	out, err := callTool(t, s, agent, "set_trashed", `{"page_id":"`+root+`","trashed":true}`)
	if err != nil || !strings.Contains(out, "(and 2 sub-pages)") {
		t.Fatalf("trash: %q %v, want 2 sub-pages moved (Hotel was already in the trash)", out, err)
	}
	if _, err := callTool(t, s, agent, "set_trashed", `{"page_id":"`+root+`","trashed":true}`); err == nil || !strings.Contains(err.Error(), "already in the trash") {
		t.Errorf("second trash: %v, want 'already in the trash'", err)
	}
	out, err = callTool(t, s, agent, "set_trashed", `{"page_id":"`+root+`","trashed":false}`)
	if err != nil || !strings.Contains(out, "(and 2 sub-pages)") {
		t.Fatalf("restore: %q %v", out, err)
	}
	for _, id := range []string{root, a, b} {
		if trashed(id) {
			t.Errorf("%s still in the trash after the agent's restore", id)
		}
	}
	if !trashed(lone) {
		t.Error("Hotel, trashed on its own earlier, came back with the batch")
	}
	// The browser's Restore answers the same, through the same function. Its
	// trash of a page already there stays a quiet success (a stale tab).
	if rec := trashReq(t, s, "POST", "/api/pages/"+root+"/restore", cookie); rec.Code != 400 {
		t.Errorf("browser restore of a live page: %d, want 400", rec.Code)
	}
	if rec := trashReq(t, s, "DELETE", "/api/pages/"+lone, cookie); rec.Code != 200 {
		t.Errorf("browser trash of a page already in the trash: %d, want 200", rec.Code)
	}
}

// A row restored while its database is still in the trash used to come back as
// a loose top-level page, and stayed one after the database came back (#1143).
// Now the restore is refused, by the browser and by an agent alike, and names
// the database to restore first; the row keeps its place under it.
func TestARowWaitsForItsDatabase(t *testing.T) {
	s := testServer(t)
	uid, cookie := signedIn(t, s, "trash-parent@example.test")
	ws := s.firstWorkspaceOf(t, uid)
	db := s.makeCollection(t, ws, uid, "Tasks", `[]`)
	row := s.makeRow(t, ws, uid, db, "Buy paint", `{}`)
	agent := &user{ID: uid, Name: "Test"}
	parentOf := func(id string) string {
		var p *string
		s.db.QueryRow(`SELECT parent_id FROM pages WHERE id = ?`, id).Scan(&p)
		if p == nil {
			return ""
		}
		return *p
	}
	inTrash := func(id string) bool {
		var at *string
		s.db.QueryRow(`SELECT trashed_at FROM pages WHERE id = ?`, id).Scan(&at)
		return at != nil
	}

	// The row goes first, on its own; later its database follows.
	if rec := trashReq(t, s, "DELETE", "/api/pages/"+row, cookie); rec.Code != 200 {
		t.Fatalf("trash row: %d %s", rec.Code, rec.Body.String())
	}
	time.Sleep(2 * time.Millisecond) // a batch of its own
	if rec := trashReq(t, s, "DELETE", "/api/pages/"+db, cookie); rec.Code != 200 {
		t.Fatalf("trash database: %d %s", rec.Code, rec.Body.String())
	}

	rec := trashReq(t, s, "POST", "/api/pages/"+row+"/restore", cookie)
	var body map[string]any
	json.Unmarshal(rec.Body.Bytes(), &body)
	if rec.Code != 409 || body["code"] != "parent_in_trash" || body["parent"] != "Tasks" {
		t.Fatalf("browser restore of the row: %d %s, want 409 parent_in_trash naming Tasks", rec.Code, rec.Body.String())
	}
	if _, err := callTool(t, s, agent, "set_trashed", `{"page_id":"`+row+`","trashed":false}`); err == nil ||
		!strings.Contains(err.Error(), `parent page "`+db+`"`) || strings.Contains(err.Error(), "Tasks") {
		t.Fatalf("agent restore of the row: %v, want a refusal naming the parent by id only", err)
	}
	if !inTrash(row) || parentOf(row) != db {
		t.Fatalf("refused restore changed the row: in trash %v, parent %q", inTrash(row), parentOf(row))
	}

	// The database first, then the row: it is one of its rows again.
	if rec := trashReq(t, s, "POST", "/api/pages/"+db+"/restore", cookie); rec.Code != 200 {
		t.Fatalf("restore database: %d %s", rec.Code, rec.Body.String())
	}
	if !inTrash(row) {
		t.Fatal("the row, trashed on its own earlier, came back with its database")
	}
	if out, err := callTool(t, s, agent, "set_trashed", `{"page_id":"`+row+`","trashed":false}`); err != nil {
		t.Fatalf("agent restore after the database: %q %v", out, err)
	}
	if inTrash(row) || parentOf(row) != db {
		t.Fatalf("row after restore: in trash %v, parent %q, want under %s", inTrash(row), parentOf(row), db)
	}

	// A parent gone for good still sends the page to the top level.
	orphan := s.makePage(t, ws, uid, "", "Orphan", `{}`)
	gone := s.makePage(t, ws, uid, "", "Gone", `{}`)
	trashReq(t, s, "DELETE", "/api/pages/"+orphan, cookie)
	s.db.Exec(`PRAGMA foreign_keys = OFF`)
	s.db.Exec(`UPDATE pages SET parent_id = ? WHERE id = ?`, gone, orphan)
	s.db.Exec(`DELETE FROM pages WHERE id = ?`, gone)
	s.db.Exec(`PRAGMA foreign_keys = ON`)
	if rec := trashReq(t, s, "POST", "/api/pages/"+orphan+"/restore", cookie); rec.Code != 200 {
		t.Fatalf("restore under a deleted parent: %d %s", rec.Code, rec.Body.String())
	}
	if parentOf(orphan) != "" {
		t.Errorf("page under a deleted parent: parent %q, want the top level", parentOf(orphan))
	}
}

// An agent's acts read in the activity log as a person's do (#1142): a trash
// and a restore told apart, and a new page or database named by the page
// itself rather than by the tool's reply, with its title as the detail so the
// entry still names it once the page is deleted for good.
func TestTheLogSaysWhatAnAgentDid(t *testing.T) {
	s := testServer(t)
	uid, cookie := signedIn(t, s, "agent-log@example.test")
	ws := s.firstWorkspaceOf(t, uid)
	agent := &user{ID: uid, Name: "Test"}
	type entry struct{ action, page, detail string }
	last := func() entry {
		var e entry
		s.db.QueryRow(`SELECT action, COALESCE(page_id, ''), COALESCE(detail, '') FROM audit_log ORDER BY id DESC LIMIT 1`).Scan(&e.action, &e.page, &e.detail)
		return e
	}

	out, err := callTool(t, s, agent, "create_page", `{"title":"Packing \"with id\" list","workspace_id":"`+ws+`"}`)
	if err != nil {
		t.Fatal(err)
	}
	page := createdID(out)
	if page == "" {
		t.Fatalf("no id read from %q", out)
	}
	if e := last(); e != (entry{"create_page", page, `Packing "with id" list`}) {
		t.Errorf("agent's new page logged as %+v, want create_page on the page itself with its title", e)
	}
	out, err = callTool(t, s, agent, "create_database", `{"title":"Trips","workspace_id":"`+ws+`"}`)
	if err != nil {
		t.Fatal(err)
	}
	if e, db := last(), createdID(out); db == "" || e != (entry{"create_page", db, "Trips"}) {
		t.Errorf("agent's new database logged as %+v (reply %q)", e, out)
	}

	if _, err := callTool(t, s, agent, "set_trashed", `{"page_id":"`+page+`","trashed":true}`); err != nil {
		t.Fatal(err)
	}
	if e := last(); e != (entry{"trash_page", page, `Packing "with id" list`}) {
		t.Errorf("agent's trash logged as %+v", e)
	}
	if _, err := callTool(t, s, agent, "set_trashed", `{"page_id":"`+page+`","trashed":false}`); err != nil {
		t.Fatal(err)
	}
	if e := last(); e != (entry{"restore_page", page, `Packing "with id" list`}) {
		t.Errorf("agent's restore logged as %+v", e)
	}

	// A person's restore is logged too, with the same action.
	if rec := trashReq(t, s, "DELETE", "/api/pages/"+page, cookie); rec.Code != 200 {
		t.Fatalf("browser trash: %d", rec.Code)
	}
	if rec := trashReq(t, s, "POST", "/api/pages/"+page+"/restore", cookie); rec.Code != 200 {
		t.Fatalf("browser restore: %d", rec.Code)
	}
	var actor string
	s.db.QueryRow(`SELECT actor_type FROM audit_log ORDER BY id DESC LIMIT 1`).Scan(&actor)
	if e := last(); e != (entry{"restore_page", page, ""}) || actor != "human" {
		t.Errorf("browser restore logged as %+v by %q", e, actor)
	}
}

func TestCreatedIDReadsBothReplies(t *testing.T) {
	id := "0123456789abcdef0123456789abcdef"
	for reply, want := range map[string]string{
		`Created page "Trip" with id ` + id + ` (path: /p/` + id + `)`:                                                       id,
		`Created database "Trips" with id ` + id:                                                                             id,
		`Created page ` + id + ` from template fedcba9876543210fedcba9876543210`:                                             id,
		`Created row ` + id + ` in database fedcba9876543210fedcba9876543210 from template fedcba9876543210fedcba9876543210`: id,
		`Created page "a\" with id ` + id + `" with id ` + "f" + id[1:]:                                                      "f" + id[1:],
		`Moved page ` + id + ` to the trash`:                                                                                 "",
	} {
		if got := createdID(reply); got != want {
			t.Errorf("createdID(%q) = %q, want %q", reply, got, want)
		}
	}
}
