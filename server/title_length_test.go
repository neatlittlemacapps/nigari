package server

import (
	"encoding/json"
	"net/http/httptest"
	"strings"
	"testing"
)

// A page title over maxTitleLen is refused on every door that takes one
// (#730). The REST routes refused it, the MCP tools stored any length; and a
// database template copied from a page skipped the check on both. Each door is
// tried one character past the limit, and nothing that long may be stored.
func TestTitleLengthIsCheckedOnBothDoors(t *testing.T) {
	s := testServer(t)
	uid, cookie := signedIn(t, s, "titles@example.test")
	u := &user{ID: uid, Name: "Test"}
	ws := s.firstWorkspaceOf(t, uid)
	doc := s.makePage(t, ws, uid, "", "Doc", `{}`)
	db := s.makeCollection(t, ws, uid, "Tasks", `[]`)
	row := s.makeRow(t, ws, uid, db, "Row", `{}`)
	tpl, err := s.addDatabaseTemplate(uid, db, "Template", "")
	if err != nil {
		t.Fatalf("make a template: %v", err)
	}

	// Counted in characters, not bytes: "é" is two bytes.
	atLimit := strings.Repeat("é", maxTitleLen)
	tooLong := atLimit + "x"

	stored := func() int {
		var n int
		if err := s.db.QueryRow(`SELECT COUNT(*) FROM pages WHERE length(title) > ?`, maxTitleLen).Scan(&n); err != nil {
			t.Fatalf("count titles: %v", err)
		}
		return n
	}
	args := func(m map[string]any) string {
		b, _ := json.Marshal(m)
		return string(b)
	}

	mcp := []struct {
		name, tool string
		args       map[string]any
	}{
		{"create a page", "create_page", map[string]any{"title": tooLong, "workspace_id": ws}},
		{"create a row", "create_page", map[string]any{"title": tooLong, "parent_id": db}},
		{"create a row from a template", "create_page", map[string]any{"title": tooLong, "template_id": tpl}},
		{"rename a page", "update_page", map[string]any{"page_id": doc, "title": tooLong}},
		{"create rows", "create_rows", map[string]any{"page_id": db, "rows": []map[string]any{{"title": "Fine"}, {"title": tooLong}}}},
		{"create a database", "create_database", map[string]any{"title": tooLong, "workspace_id": ws}},
		{"add a template", "database_templates", map[string]any{"action": "add", "database_id": db, "title": tooLong}},
		{"add a template from a row", "database_templates", map[string]any{"action": "add", "database_id": db, "title": tooLong, "from_page_id": row}},
		{"rename a template", "database_templates", map[string]any{"action": "rename", "database_id": db, "template_id": tpl, "title": tooLong}},
	}
	for _, c := range mcp {
		_, err := callTool(t, s, u, c.tool, args(c.args))
		if err == nil {
			t.Errorf("MCP %s: a title over the limit was taken", c.name)
		} else if !strings.Contains(err.Error(), "limited to") {
			t.Errorf("MCP %s: the refusal does not say why: %v", c.name, err)
		}
	}
	// create_rows checks every row before it makes the first one.
	var rows int
	s.db.QueryRow(`SELECT COUNT(*) FROM pages WHERE parent_id = ? AND title = 'Fine'`, db).Scan(&rows)
	if rows != 0 {
		t.Errorf("create_rows made %d row(s) before refusing a later one", rows)
	}

	rest := func(method, path string, body map[string]any) int {
		rec := httptest.NewRecorder()
		req := httptest.NewRequest(method, path, strings.NewReader(args(body)))
		req.Header.Set("Cookie", cookie)
		req.Header.Set("Content-Type", "application/json")
		s.ServeHTTP(rec, req)
		return rec.Code
	}
	if code := rest("PATCH", "/api/pages/"+doc, map[string]any{"title": tooLong}); code != 400 {
		t.Errorf("REST rename: a title over the limit answered %d", code)
	}
	// The snapshot path skipped the check on this door too.
	if code := rest("POST", "/api/collections/"+db+"/templates", map[string]any{"title": tooLong, "fromPageId": row}); code != 400 {
		t.Errorf("REST template from a row: a title over the limit answered %d", code)
	}

	if n := stored(); n != 0 {
		t.Errorf("%d page(s) were stored with a title over the limit", n)
	}

	// At the limit, both doors take it.
	if _, err := callTool(t, s, u, "update_page", args(map[string]any{"page_id": doc, "title": atLimit})); err != nil {
		t.Errorf("MCP refused a title at the limit: %v", err)
	}
	if code := rest("PATCH", "/api/pages/"+row, map[string]any{"title": atLimit}); code != 200 {
		t.Errorf("REST refused a title at the limit: %d", code)
	}
}

// A description over maxDescLen is trimmed on save, by the REST route as it
// always was and now over MCP too, where it was stored whole (found with
// #730). Trimmed, not refused: both doors keep the first maxDescLen
// characters.
func TestDescriptionIsTrimmedOnBothDoors(t *testing.T) {
	s := testServer(t)
	uid, cookie := signedIn(t, s, "desc@example.test")
	u := &user{ID: uid, Name: "Test"}
	ws := s.firstWorkspaceOf(t, uid)
	viaREST := s.makePage(t, ws, uid, "", "REST", `{}`)
	viaMCP := s.makePage(t, ws, uid, "", "MCP", `{}`)

	long := strings.Repeat("é", maxDescLen) + "tail"
	want := strings.Repeat("é", maxDescLen)

	b, _ := json.Marshal(map[string]string{"description": long})
	rec := httptest.NewRecorder()
	req := httptest.NewRequest("PATCH", "/api/pages/"+viaREST, strings.NewReader(string(b)))
	req.Header.Set("Cookie", cookie)
	req.Header.Set("Content-Type", "application/json")
	s.ServeHTTP(rec, req)
	if rec.Code != 200 {
		t.Fatalf("REST description: %d %s", rec.Code, rec.Body.String())
	}
	b, _ = json.Marshal(map[string]string{"page_id": viaMCP, "description": long})
	if _, err := callTool(t, s, u, "update_page", string(b)); err != nil {
		t.Fatalf("MCP description: %v", err)
	}
	b, _ = json.Marshal(map[string]string{"title": "Made", "workspace_id": ws, "description": long})
	if _, err := callTool(t, s, u, "create_page", string(b)); err != nil {
		t.Fatalf("MCP create_page with a description: %v", err)
	}

	rows, err := s.db.Query(`SELECT title, description FROM pages WHERE title IN ('REST', 'MCP', 'Made')`)
	if err != nil {
		t.Fatal(err)
	}
	got := map[string]string{}
	for rows.Next() {
		var title, d string
		rows.Scan(&title, &d)
		got[title] = d
	}
	rows.Close()
	for _, title := range []string{"REST", "MCP", "Made"} {
		if got[title] != want {
			t.Errorf("%s: description stored with %d characters, want %d", title, len([]rune(got[title])), maxDescLen)
		}
	}
}

// create_rows refuses an empty title before it makes any row (#730 review).
// The check sat in the insert loop, so a batch with an empty second row made
// the first and then answered "nothing was created".
func TestCreateRowsRefusesAnEmptyTitleBeforeAnyRow(t *testing.T) {
	s := testServer(t)
	uid, _ := signedIn(t, s, "rows@example.test")
	u := &user{ID: uid, Name: "Test"}
	ws := s.firstWorkspaceOf(t, uid)
	db := s.makeCollection(t, ws, uid, "Tasks", `[]`)

	b, _ := json.Marshal(map[string]any{"page_id": db, "rows": []map[string]any{{"title": "First"}, {"title": "  "}}})
	_, err := callTool(t, s, u, "create_rows", string(b))
	if err == nil || !strings.Contains(err.Error(), "row 2 is empty") {
		t.Fatalf("want the empty second row refused, got %v", err)
	}
	var n int
	s.db.QueryRow(`SELECT COUNT(*) FROM pages WHERE parent_id = ?`, db).Scan(&n)
	if n != 0 {
		t.Errorf("%d row(s) were made before the refusal that says nothing was created", n)
	}
}
