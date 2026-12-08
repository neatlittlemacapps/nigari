package server

import (
	"encoding/json"
	"io"
	"strings"
	"testing"
)

// plateInstance turns a test server into a converted one, as convert-blocks
// leaves it.
func plateInstance(s *Server) {
	s.setSetting(blockFormatKey, plateFormat)
	s.plateBodies.Store(true)
}

func pageBody(t *testing.T, s *Server, id string) string {
	t.Helper()
	var c string
	if err := s.db.QueryRow(`SELECT content FROM pages WHERE id = ?`, id).Scan(&c); err != nil {
		t.Fatal(err)
	}
	return c
}

// Q1: on a converted instance every writer stores the new shape, and an edit
// keeps every block it does not touch as it was, fields a type does not show
// included (a to-do turned into a paragraph keeps `checked`).
func TestWritersStoreTheNewShapeOnAConvertedInstance(t *testing.T) {
	s := testServer(t)
	uid, cookie := signedIn(t, s, "writers@example.test")
	u := &user{ID: uid, Name: "Test"}
	ws := s.firstWorkspaceOf(t, uid)
	plateInstance(s)

	turned := `{"format":"plate","blocks":[` +
		`{"id":"keep","type":"p","checked":true,"children":[{"text":"Was a ticked to-do"}]},` +
		`{"id":"edit","type":"p","children":[{"text":"Fix the typo here"}]}]}`
	page := s.makePage(t, ws, uid, "", "Writers", `{}`)
	s.db.Exec(`UPDATE pages SET content = ? WHERE id = ?`, turned, page)

	mustPlate := func(step string) map[string]any {
		t.Helper()
		body := pageBody(t, s, page)
		if bodyShape([]byte(body)) != bodyPlate {
			t.Fatalf("%s stored %.80s…, want the new shape", step, body)
		}
		var v struct {
			Blocks []map[string]any `json:"blocks"`
		}
		json.Unmarshal([]byte(body), &v)
		for _, b := range v.Blocks {
			if b["id"] == "keep" {
				if b["checked"] != true {
					t.Errorf("%s dropped the field Turn into keeps: %v", step, b)
				}
				return b
			}
		}
		t.Errorf("%s lost the untouched block", step)
		return nil
	}

	if _, err := callTool(t, s, u, "write_content", `{"page_id":"`+page+`","mode":"edit","edits":[{"old":"typo","new":"word"}]}`); err != nil {
		t.Fatal(err)
	}
	mustPlate("an edit")
	if !strings.Contains(blocksToMarkdown([]byte(pageBody(t, s, page))), "Fix the word here") {
		t.Error("the edit did not land")
	}
	if _, err := callTool(t, s, u, "write_content", `{"page_id":"`+page+`","mode":"append","markdown":"Appended."}`); err != nil {
		t.Fatal(err)
	}
	mustPlate("append")
	if _, err := callTool(t, s, u, "write_content", `{"page_id":"`+page+`","mode":"prepend","markdown":"Prepended."}`); err != nil {
		t.Fatal(err)
	}
	mustPlate("prepend")
	if _, err := callTool(t, s, u, "write_content", `{"page_id":"`+page+`","mode":"replace","markdown":"All new."}`); err != nil {
		t.Fatal(err)
	}
	if bodyShape([]byte(pageBody(t, s, page))) != bodyPlate {
		t.Error("replace stored the BlockNote shape")
	}

	// A new page made by an agent, and a restore of a revision saved before
	// the instance was converted, both store the new shape.
	out, err := callTool(t, s, u, "create_page", `{"title":"From an agent","markdown":"Hello"}`)
	if err != nil {
		t.Fatal(err)
	}
	var created string
	s.db.QueryRow(`SELECT id FROM pages WHERE title = 'From an agent'`).Scan(&created)
	if created == "" || bodyShape([]byte(pageBody(t, s, created))) != bodyPlate {
		t.Errorf("create_page did not store the new shape: %s", out)
	}
	rev := newID()
	s.db.Exec(`INSERT INTO page_revisions (id, page_id, created_at, author_id, author_name, title, content) VALUES (?, ?, ?, ?, 'Test', 'Writers', ?)`,
		rev, page, now(), uid, `[{"id":"old","type":"paragraph","props":{},"content":[{"type":"text","text":"Before conversion","styles":{}}],"children":[]}]`)
	rec := requestAs(t, s, cookie, "POST", "/api/pages/"+page+"/revisions/"+rev+"/restore", "")
	if rec.Code != 200 {
		t.Fatalf("restore: %d %s", rec.Code, rec.Body)
	}
	if b := pageBody(t, s, page); bodyShape([]byte(b)) != bodyPlate || !strings.Contains(blocksToMarkdown([]byte(b)), "Before conversion") {
		t.Errorf("restore of an old-shape revision stored %.120s", b)
	}
}

// T014: an editor's save in the other shape is refused, nothing written: a
// tab of the current editor left open on a converted copy must not turn a
// page back into BlockNote's shape, and the reverse.
func TestTheSaveRouteRefusesABodyInTheOtherShape(t *testing.T) {
	s := testServer(t)
	uid, cookie := signedIn(t, s, "saveshape@example.test")
	ws := s.firstWorkspaceOf(t, uid)
	page := s.makePage(t, ws, uid, "", "Save", `{}`)
	bn := `[{"id":"a","type":"paragraph","props":{},"content":[],"children":[]}]`
	plate := `{"format":"plate","blocks":[{"id":"a","type":"p","children":[{"text":""}]}]}`

	if rec := requestAs(t, s, cookie, "PATCH", "/api/pages/"+page, `{"content":`+plate+`}`); rec.Code != 409 || !strings.Contains(rec.Body.String(), "body_shape_mismatch") {
		t.Errorf("new shape on a BlockNote instance: %d %s, want 409 body_shape_mismatch", rec.Code, rec.Body)
	}
	if rec := requestAs(t, s, cookie, "PATCH", "/api/pages/"+page, `{"content":`+bn+`}`); rec.Code != 200 {
		t.Errorf("BlockNote body on a BlockNote instance: %d %s", rec.Code, rec.Body)
	}
	plateInstance(s)
	if rec := requestAs(t, s, cookie, "PATCH", "/api/pages/"+page, `{"content":`+bn+`}`); rec.Code != 409 {
		t.Errorf("BlockNote body on a converted instance: %d, want 409", rec.Code)
	}
	if got := pageBody(t, s, page); got != bn {
		t.Errorf("a refused save wrote %q", got)
	}
	if rec := requestAs(t, s, cookie, "PATCH", "/api/pages/"+page, `{"content":`+plate+`}`); rec.Code != 200 {
		t.Errorf("new shape on a converted instance: %d %s", rec.Code, rec.Body)
	}
	if rec := requestAs(t, s, cookie, "PATCH", "/api/pages/"+page, `{"content":[]}`); rec.Code != 200 {
		t.Errorf("an empty body is valid in both shapes: %d %s", rec.Code, rec.Body)
	}
}

// An import on a converted instance stores the new shape too (T017).
func TestAnImportStoresTheNewShapeOnAConvertedInstance(t *testing.T) {
	s := testServer(t)
	uid, _ := signedIn(t, s, "importshape@example.test")
	ws := s.firstWorkspaceOf(t, uid)
	plateInstance(s)
	md := "# Imported\n\nA paragraph from a file.\n"
	entries := []importFile{{name: "Imported.md", size: uint64(len(md)), open: func() (io.ReadCloser, error) {
		return io.NopCloser(strings.NewReader(md)), nil
	}}}
	if created, _ := s.importZipFiles(entries, nil, ws, uid); created != 1 {
		t.Fatalf("created %d pages, want 1", created)
	}
	var body string
	s.db.QueryRow(`SELECT content FROM pages WHERE title = 'Imported'`).Scan(&body)
	if bodyShape([]byte(body)) != bodyPlate || !strings.Contains(blocksToMarkdown([]byte(body)), "A paragraph from a file.") {
		t.Errorf("an import stored %.120s, want the new shape with its text", body)
	}
}

// fix-notion-rows opens the database without New, so it loaded no body shape
// and stored BlockNote's array on a converted instance. It reads the setting
// itself now.
func TestFixNotionRowsKeepsAConvertedInstancesShape(t *testing.T) {
	dir := t.TempDir()
	s := reopen(t, dir)
	plateInstance(s)
	col, row := newID(), newID()
	s.db.Exec(`INSERT INTO pages (id, title, content, position, created_at, updated_at, type) VALUES (?, 'Tasks', '[]', 0, ?, ?, 'collection')`, col, now(), now())
	s.db.Exec(`INSERT INTO collections (page_id, schema) VALUES (?, '[{"name":"Status"}]')`, col)
	s.db.Exec(`INSERT INTO pages (id, parent_id, title, content, position, created_at, updated_at) VALUES (?, ?, 'Row', ?, 0, ?, ?)`, row, col,
		`{"format":"plate","blocks":[{"id":"h","type":"h1","children":[{"text":"Row"}]},{"id":"s","type":"p","children":[{"text":"Status: Done"}]},{"id":"r","type":"p","children":[{"text":"Real text"}]}]}`, now(), now())
	s.Close()
	if n, err := FixNotionRows(dir); err != nil || n != 1 {
		t.Fatalf("cleaned %d rows: %v", n, err)
	}
	s2 := reopen(t, dir)
	body := pageBody(t, s2, row)
	if bodyShape([]byte(body)) != bodyPlate {
		t.Errorf("fix-notion-rows stored %.80s on a converted instance, want the new shape", body)
	}
	if md := blocksToMarkdown([]byte(body)); strings.Contains(md, "Status: Done") || !strings.Contains(md, "Real text") {
		t.Errorf("the preamble was not stripped: %q", md)
	}
}
