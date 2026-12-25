package server

import (
	"database/sql"
	"encoding/json"
	"strings"
	"testing"
)

// A collection's config arrives in halves now. A browser tab used to send its
// whole copy on every view change, and that copy put back a schema from
// before an agent's new property.
func TestACollectionConfigHalfLeavesTheOtherAlone(t *testing.T) {
	s := testServer(t)
	uid, cookie := signedIn(t, s, "owner@example.test")
	ws := s.firstWorkspaceOf(t, uid)
	col := s.makeCollection(t, ws, uid, "Tasks", `[{"id":"title2","name":"Notes","type":"text"}]`)
	put := func(body string) int {
		return requestAs(t, s, cookie, "PUT", "/api/collections/"+col, body).Code
	}
	stored := func() (schema, views string) {
		s.db.QueryRow(`SELECT schema, views FROM collections WHERE page_id = ?`, col).Scan(&schema, &views)
		return
	}

	// An agent adds a property.
	if _, err := callTool(t, s, &user{ID: uid}, "update_schema", `{"page_id":"`+col+`","properties":[{"name":"Priority","type":"text"}]}`); err != nil {
		t.Fatalf("update_schema: %v", err)
	}
	// A tab that loaded the collection before renames a view: views only.
	if code := put(`{"views":[{"id":"t","name":"Everything","type":"table"}]}`); code != 200 {
		t.Fatalf("views alone: %d", code)
	}
	schema, views := stored()
	if !strings.Contains(schema, "Priority") {
		t.Errorf("a view change took the agent's property away: %s", schema)
	}
	if !strings.Contains(views, "Everything") {
		t.Errorf("the view change was not stored: %s", views)
	}
	// And the schema alone leaves the views.
	if code := put(`{"schema":[{"id":"title2","name":"Notes","type":"text"}]}`); code != 200 {
		t.Fatalf("schema alone: %d", code)
	}
	if _, views := stored(); !strings.Contains(views, "Everything") {
		t.Errorf("a schema change replaced the views: %s", views)
	}
	// Both together still work, and nothing at all is refused.
	if code := put(`{"schema":[],"views":[{"id":"t","name":"T","type":"table"}]}`); code != 200 {
		t.Errorf("both halves: %d", code)
	}
	if code := put(`{}`); code != 400 {
		t.Errorf("an empty body: %d, want 400", code)
	}
	// The answer is what is stored, both halves.
	rec := requestAs(t, s, cookie, "PUT", "/api/collections/"+col, `{"views":[{"id":"t","name":"Again","type":"table"}]}`)
	var got map[string]json.RawMessage
	if json.Unmarshal(rec.Body.Bytes(), &got) != nil || string(got["schema"]) != "[]" || !strings.Contains(string(got["views"]), "Again") {
		t.Errorf("answer: %s", rec.Body.String())
	}
}

// unreadable makes one database's read fail while writes still go through, so
// that only the read can stop a save: a schema that is NULL, which the real
// table refuses.
func unreadable(t *testing.T, s *Server, col string) {
	t.Helper()
	for _, q := range []string{
		`CREATE TABLE loose AS SELECT * FROM collections`,
		`DROP TABLE collections`,
		`ALTER TABLE loose RENAME TO collections`,
		`CREATE UNIQUE INDEX loose_page ON collections(page_id)`,
		`UPDATE collections SET schema = NULL WHERE page_id = '` + col + `'`,
	} {
		if _, err := s.db.Exec(q); err != nil {
			t.Fatalf("%s: %v", q, err)
		}
	}
}

// A save whose read of the stored database fails is answered with the error,
// and nothing is stored (#476). The rules used to run against no properties
// then, so a table's column order was wiped by a save that said 200.
func TestPutCollectionStopsWhenTheStoredOneCannotBeRead(t *testing.T) {
	s := testServer(t)
	uid, cookie := signedIn(t, s, "failedread@example.test")
	ws := s.firstWorkspaceOf(t, uid)
	col := tasksCollection(t, s, ws, uid)
	ordered := `[{"id":"t","name":"T","type":"table","colOrder":["due","status"]}]`
	path := "/api/collections/" + col
	if rec := requestAs(t, s, cookie, "PUT", path, `{"views":`+ordered+`}`); rec.Code != 200 {
		t.Fatalf("before: %d %s", rec.Code, rec.Body.String())
	}

	unreadable(t, s, col)
	for _, body := range []string{
		`{"views":[{"id":"t","name":"Renamed","type":"table","colOrder":["due","status"]}]}`,
		`{"schema":[{"id":"due","name":"Due","type":"date"}]}`,
	} {
		if rec := requestAs(t, s, cookie, "PUT", path, body); rec.Code != 500 {
			t.Errorf("%s: %d %s, want 500", body, rec.Code, rec.Body.String())
		}
	}
	var schema sql.NullString
	var views string
	if err := s.db.QueryRow(`SELECT schema, views FROM collections WHERE page_id = ?`, col).Scan(&schema, &views); err != nil {
		t.Fatal(err)
	}
	if schema.Valid || views != ordered {
		t.Errorf("stored schema %v and views %s, want both untouched", schema, views)
	}
}

// A page that is no database yet becomes one by its first save.
func TestPutCollectionTurnsAPageIntoADatabase(t *testing.T) {
	s := testServer(t)
	uid, cookie := signedIn(t, s, "becomes@example.test")
	rec := requestAs(t, s, cookie, "POST", "/api/pages", `{"title":"Plain","workspaceId":"`+s.firstWorkspaceOf(t, uid)+`"}`)
	var page struct{ ID string }
	if err := json.Unmarshal(rec.Body.Bytes(), &page); err != nil || page.ID == "" {
		t.Fatalf("page: %d %s", rec.Code, rec.Body.String())
	}
	rec = requestAs(t, s, cookie, "PUT", "/api/collections/"+page.ID, `{"schema":[{"id":"due","name":"Due","type":"date"}],"views":[{"id":"t","name":"T","type":"table","colOrder":["due"]}]}`)
	if rec.Code != 200 {
		t.Fatalf("%d %s", rec.Code, rec.Body.String())
	}
	if v := viewByID(t, s, page.ID, "t"); v["colOrder"] == nil {
		t.Errorf("stored %v, want its column order", v)
	}
}

// A rollup that counts a status group of a related database is refused when
// that property is not a status there, not when the database cannot be read
// (#476): that is the server's error.
func TestARollupConditionIsNotRefusedForAFailedRead(t *testing.T) {
	s := testServer(t)
	uid, cookie := signedIn(t, s, "rollupread@example.test")
	ws := s.firstWorkspaceOf(t, uid)
	related := s.makeCollection(t, ws, uid, "Steps", `[{"id":"st","name":"State","type":"status","options":[{"id":"d","name":"Done","group":"complete"}]}]`)
	col := s.makeCollection(t, ws, uid, "Plans", `[]`)
	body := `{"schema":[{"id":"rel","name":"Steps","type":"relation","relationCollection":"` + related + `"},
		{"id":"n","name":"Done","type":"rollup","rollupRelation":"rel","rollupAgg":"count","rollupWhereProp":"st","rollupWhereOp":"group_is","rollupWhereValues":["complete"]}]}`
	if rec := requestAs(t, s, cookie, "PUT", "/api/collections/"+col, body); rec.Code != 200 {
		t.Fatalf("readable: %d %s", rec.Code, rec.Body.String())
	}
	if rec := requestAs(t, s, cookie, "PUT", "/api/collections/"+col, `{"schema":[]}`); rec.Code != 200 {
		t.Fatalf("clear: %d %s", rec.Code, rec.Body.String())
	}
	unreadable(t, s, related)
	if rec := requestAs(t, s, cookie, "PUT", "/api/collections/"+col, body); rec.Code != 500 {
		t.Errorf("unreadable: %d %s, want 500", rec.Code, rec.Body.String())
	}
}
