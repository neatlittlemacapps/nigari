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
	s.setSetting(blockFormatAtKey, now())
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

// T014: an editor's autosave in the other shape is refused, nothing written,
// and what was typed is kept in the history: a tab of the current editor left
// open on a converted copy must not turn a page back into BlockNote's shape,
// nor lose the text. A script's body over REST is converted instead, as MCP
// converts an agent's (review of slice 1: the two disagreed).
func TestTheSaveRouteRefusesAnEditorsBodyInTheOtherShape(t *testing.T) {
	s := testServer(t)
	uid, cookie := signedIn(t, s, "saveshape@example.test")
	ws := s.firstWorkspaceOf(t, uid)
	page := s.makePage(t, ws, uid, "", "Save", `{}`)
	bn := `[{"id":"a","type":"paragraph","props":{},"content":[{"type":"text","text":"typed in an old tab","styles":{}}],"children":[]}]`
	plate := `{"format":"plate","blocks":[{"id":"a","type":"p","children":[{"text":"typed in a new tab"}]}]}`
	autosave := "/api/pages/" + page + "?materialize=1"

	if rec := requestAs(t, s, cookie, "PATCH", autosave, `{"content":`+plate+`}`); rec.Code != 409 || !strings.Contains(rec.Body.String(), "body_shape_mismatch") {
		t.Errorf("a new editor's autosave on a BlockNote instance: %d %s, want 409 body_shape_mismatch", rec.Code, rec.Body)
	}
	// A revision from before the conversion: BlockNote's shape, real history.
	// It is the newest revision when the first refused save comes, so it is
	// the one a careless replace would overwrite.
	s.db.Exec(`INSERT INTO page_revisions (id, page_id, created_at, title, content) VALUES (?, ?, ?, 'Save', ?)`,
		newID(), page, now(), strings.Replace(bn, "typed in an old tab", "from before the conversion", 1))
	plateInstance(s)
	before := pageBody(t, s, page)
	if rec := requestAs(t, s, cookie, "PATCH", autosave, `{"content":`+strings.Replace(bn, "old tab", "old tab, first", 1)+`}`); rec.Code != 409 {
		t.Errorf("an old editor's autosave on a converted instance: %d, want 409", rec.Code)
	}
	if rec := requestAs(t, s, cookie, "PATCH", autosave, `{"content":`+bn+`}`); rec.Code != 409 {
		t.Errorf("its next autosave: %d, want 409", rec.Code)
	}
	if got := pageBody(t, s, page); got != before {
		t.Errorf("a refused save wrote %q", got)
	}
	// One revision holds what the tab typed last, however often it saved
	// (review: each refused save added one, pushing real history out), and
	// the revision from before the conversion is still there.
	var kept, last, old int
	s.db.QueryRow(`SELECT COUNT(*) FROM page_revisions WHERE page_id = ? AND content LIKE '%typed in an old tab%'`, page).Scan(&kept)
	s.db.QueryRow(`SELECT COUNT(*) FROM page_revisions WHERE page_id = ? AND content LIKE '%typed in an old tab"%'`, page).Scan(&last)
	s.db.QueryRow(`SELECT COUNT(*) FROM page_revisions WHERE page_id = ? AND content LIKE '%from before the conversion%'`, page).Scan(&old)
	if kept != 1 || last != 1 || old != 1 {
		t.Errorf("refused copies in %d revisions (the last one %d), the pre-conversion revision %d; want 1, 1, 1", kept, last, old)
	}

	// Over REST, without materialize: converted to the instance's shape.
	if rec := requestAs(t, s, cookie, "PATCH", "/api/pages/"+page, `{"content":`+bn+`}`); rec.Code != 200 {
		t.Fatalf("a script's BlockNote body on a converted instance: %d %s", rec.Code, rec.Body)
	}
	if got := pageBody(t, s, page); bodyShape([]byte(got)) != bodyPlate || !strings.Contains(blocksToMarkdown([]byte(got)), "typed in an old tab") {
		t.Errorf("a script's body was stored as %.100s, want it converted", got)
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

// Code review of slice 1: a server write round-tripped the whole page through
// BlockNote's shape, which cannot carry everything the new editor writes. A
// table's header cells and spans, a column's width, an empty column, a
// mention and a lower-alpha list item came back changed or gone after an
// agent appended a line. Untouched blocks now keep their stored elements.
func TestAServerWriteKeepsTheElementsItDidNotTouch(t *testing.T) {
	s := testServer(t)
	uid, cookie := signedIn(t, s, "keepel@example.test")
	u := &user{ID: uid, Name: "Test"}
	ws := s.firstWorkspaceOf(t, uid)
	plateInstance(s)
	kept := []string{
		`{"children":[{"children":[{"children":[{"children":[{"text":"Head"}],"type":"p"}],"type":"th"},{"children":[{"children":[{"text":"Wide"}],"type":"p"},{"children":[{"text":"Second para"}],"type":"p"}],"colSpan":2,"type":"td"}],"type":"tr"}],"id":"tbl","type":"table"}`,
		`{"children":[{"children":[{"children":[{"text":"Left"}],"id":"l1","type":"p"}],"type":"column","width":"30%"},{"children":[],"type":"column","width":"70%"}],"id":"cols","type":"column_group"}`,
		`{"children":[{"text":"see "},{"children":[{"text":""}],"type":"mention","value":"Ann"},{"text":" today"}],"id":"men","type":"p"}`,
		`{"children":[{"text":"alpha item"}],"id":"alp","indent":1,"listStyleType":"lower-alpha","type":"p"}`,
		`{"children":[{"text":"nested under alpha"}],"id":"nst","indent":2,"listStyleType":"lower-alpha","type":"p"}`,
	}
	edit := `{"children":[{"text":"Change this word"}],"id":"chg","type":"p"}`
	body := `{"format":"plate","blocks":[` + strings.Join(kept, ",") + `,` + edit + `]}`
	page := s.makePage(t, ws, uid, "", "Kept", `{}`)
	s.db.Exec(`UPDATE pages SET content = ? WHERE id = ?`, body, page)

	check := func(step string) {
		t.Helper()
		got := pageBody(t, s, page)
		for _, k := range kept {
			if !strings.Contains(got, canonJSON([]byte(k))) {
				t.Errorf("%s changed or dropped %s\nstored: %s", step, k, got)
			}
		}
	}
	for _, c := range []struct{ step, args string }{
		{"append", `{"page_id":"` + page + `","mode":"append","markdown":"Appended."}`},
		{"prepend", `{"page_id":"` + page + `","mode":"prepend","markdown":"Prepended."}`},
		{"an edit of another block", `{"page_id":"` + page + `","mode":"edit","edits":[{"old":"this word","new":"that word"}]}`},
	} {
		if out, err := callTool(t, s, u, "write_content", c.args); err != nil {
			t.Fatalf("%s: %v %s", c.step, err, out)
		}
		check(c.step)
	}
	// A script over REST sends back what it read with one block changed: the
	// rest keeps what it holds too (review: REST converted the whole body).
	sent := strings.Replace(string(readBody([]byte(pageBody(t, s, page)))), "Appended.", "Appended, by a script.", 1)
	if rec := requestAs(t, s, cookie, "PATCH", "/api/pages/"+page, `{"content":`+sent+`}`); rec.Code != 200 {
		t.Fatalf("a script's save: %d %s", rec.Code, rec.Body)
	}
	check("a script's save over REST")
	if md := blocksToMarkdown([]byte(pageBody(t, s, page))); !strings.Contains(md, "Change that word") || !strings.Contains(md, "Appended, by a script.") || !strings.Contains(md, "Prepended.") {
		t.Errorf("the writes did not land: %s", md)
	}
	// Blocks made from an agent's Markdown come without an id; the new
	// editor needs one on every block (comments and links point at it).
	if strings.Contains(pageBody(t, s, page), `"id":""`) {
		t.Errorf("a written block was stored without an id: %s", pageBody(t, s, page))
	}
}

// The way back keeps what it cannot map, for a block a write does touch, and
// for the readers: an unknown inline element and a list style BlockNote has no
// type for survive a round trip, and the style keeps the item's nesting.
func TestUnknownInlinesAndListStylesSurviveTheRoundTrip(t *testing.T) {
	body := []byte(`{"format":"plate","blocks":[` +
		`{"children":[{"text":"see "},{"children":[{"text":""}],"type":"mention","value":"Ann"}],"id":"men","type":"p"},` +
		`{"children":[{"text":"a"}],"id":"alp","indent":1,"listStyleType":"lower-alpha","type":"p"},` +
		`{"children":[{"text":"b"}],"id":"nst","indent":2,"listStyleType":"lower-alpha","type":"p"}]}`)
	back, _, err := toPlate(readBody(body))
	if err != nil {
		t.Fatal(err)
	}
	if canonJSON(back) != canonJSON(body) {
		t.Errorf("round trip changed the body\n in:  %s\n out: %s", body, back)
	}
	var top []map[string]any
	json.Unmarshal(readBody(body), &top)
	if len(top) != 2 {
		t.Errorf("the lower-alpha item at indent 1 should be top level, its child nested: %d top-level blocks", len(top))
	}
}

// Review of slice 1: storeEdited kept a group's indent as stored. Indent is
// relative to the element before it, so a page whose first block the editor
// had indented made that block a child of whatever was prepended. And a block
// a write adds with the id of a kept one is renumbered, as a whole-body
// conversion renumbers it.
func TestStoreEditedRebasesAnIndentedHeadAndRenumbersAClash(t *testing.T) {
	s := testServer(t)
	plateInstance(s)
	existing := []byte(`{"format":"plate","blocks":[{"children":[{"text":"indented first"}],"id":"a","indent":1,"type":"p"},{"children":[{"text":"its child"}],"id":"b","indent":2,"type":"p"}]}`)
	var read []json.RawMessage
	json.Unmarshal(readBody(existing), &read)
	intro := `{"id":"n","type":"paragraph","props":{},"content":[{"type":"text","text":"Intro","styles":{}}],"children":[]}`
	clash := `{"id":"a","type":"paragraph","props":{},"content":[{"type":"text","text":"same id","styles":{}}],"children":[]}`
	stored := s.storeEdited(existing, []byte("["+intro+","+string(read[0])+","+clash+"]"))
	var top []map[string]any
	json.Unmarshal(readBody(stored), &top)
	if len(top) != 3 {
		t.Fatalf("prepending made the indented first block a child of the new one: %d top-level blocks in %s", len(top), stored)
	}
	if kids, _ := top[1]["children"].([]any); len(kids) != 1 {
		t.Errorf("the indented block lost its child: %s", stored)
	}
	if top[2]["id"] == "a" {
		t.Errorf("a written block kept the id of a kept one: %s", stored)
	}
}

// #1355: an agent's edit inside a table or a column layout of the new editor
// either keeps everything the editor wrote there, or is refused. A table the
// editor made carries ids on every row, cell and cell paragraph: an edit of
// one word keeps all of them. A header cell, a span, a row's height, a cell
// of two paragraphs or a column's width is formatting Markdown cannot say:
// the edit is refused and the body stays as it was, where before it was
// rebuilt without them.
func TestAnEditInsideALayoutKeepsItsFieldsOrIsRefused(t *testing.T) {
	s := testServer(t)
	uid, _ := signedIn(t, s, "layoutedit@example.test")
	u := &user{ID: uid, Name: "Test"}
	ws := s.firstWorkspaceOf(t, uid)
	plateInstance(s)

	cell := func(id, text string) string {
		return `{"type":"td","id":"` + id + `","children":[{"type":"p","id":"` + id + `p","children":[{"text":"` + text + `"}]}]}`
	}
	plain := `{"id":"tp","type":"table","children":[` +
		`{"type":"tr","id":"r1","children":[` + cell("a", "Alpha one") + `,` + cell("b", "Beta") + `]},` +
		`{"type":"tr","id":"r2","children":[` + cell("c", "Gamma") + `,` + cell("d", "Delta") + `]}]}`
	page := s.makePage(t, ws, uid, "", "Plain table", `{}`)
	s.db.Exec(`UPDATE pages SET content = ? WHERE id = ?`, `{"format":"plate","blocks":[`+plain+`]}`, page)
	if out, err := callTool(t, s, u, "write_content", `{"page_id":"`+page+`","mode":"edit","edits":[{"old":"Alpha one","new":"Alpha two"}]}`); err != nil {
		t.Fatalf("an edit inside a plain table: %v %s", err, out)
	}
	want := `{"format":"plate","blocks":[` + strings.Replace(plain, "Alpha one", "Alpha two", 1) + `]}`
	if got := pageBody(t, s, page); canonJSON([]byte(got)) != canonJSON([]byte(want)) {
		t.Errorf("the edited table lost what the editor wrote\n got: %s\nwant: %s", got, want)
	}

	for _, c := range []struct{ name, block, quote string }{
		{"a header cell", `{"id":"t1","type":"table","children":[{"type":"tr","children":[{"type":"th","children":[{"type":"p","children":[{"text":"Head word"}]}]}]}]}`, "Head word"},
		{"a span", `{"id":"t2","type":"table","children":[{"type":"tr","children":[{"type":"td","colSpan":2,"children":[{"type":"p","children":[{"text":"Wide word"}]}]}]}]}`, "Wide word"},
		{"a row's height", `{"id":"t3","type":"table","children":[{"type":"tr","size":40,"children":[{"type":"td","children":[{"type":"p","children":[{"text":"Tall word"}]}]}]}]}`, "Tall word"},
		{"a cell of two paragraphs", `{"id":"t4","type":"table","children":[{"type":"tr","children":[{"type":"td","children":[{"type":"p","children":[{"text":"First word"}]},{"type":"p","children":[{"text":"Second"}]}]}]}]}`, "First word"},
		{"a column's width", `{"id":"g1","type":"column_group","count":2,"widths":"","children":[{"type":"column","width":"60%","children":[{"id":"l1","type":"p","children":[{"text":"Left word"}]}]},{"type":"column","children":[{"id":"r1","type":"p","children":[{"text":"Right"}]}]}]}`, "Left word"},
		{"an empty column", `{"id":"g2","type":"column_group","count":2,"widths":"","children":[{"type":"column","children":[{"id":"l2","type":"p","children":[{"text":"Lone word"}]}]},{"type":"column","children":[]}]}`, "Lone word"},
	} {
		t.Run(c.name, func(t *testing.T) {
			body := `{"format":"plate","blocks":[` + c.block + `]}`
			page := s.makePage(t, ws, uid, "", c.name, `{}`)
			s.db.Exec(`UPDATE pages SET content = ? WHERE id = ?`, body, page)
			out, err := callTool(t, s, u, "write_content", `{"page_id":"`+page+`","mode":"edit","edits":[{"old":"`+c.quote+`","new":"changed"}]}`)
			if err == nil {
				t.Errorf("the edit went through: %s\nstored: %s", out, pageBody(t, s, page))
			} else if !strings.Contains(err.Error()+out, "Markdown cannot carry") {
				t.Errorf("refused for another reason: %v %s", err, out)
			}
			if got := pageBody(t, s, page); got != body {
				t.Errorf("the refused edit changed the body\n was: %s\n now: %s", body, got)
			}
		})
	}
}

// A header cell of the new editor is a header cell on the public page too.
func TestThePublicPageShowsANewEditorHeaderCell(t *testing.T) {
	var out strings.Builder
	renderPublicTable(&out, []byte(`{"type":"tableContent","rows":[{"cells":[{"type":"tableCell","props":{"cellType":"th"},"content":[{"type":"text","text":"Head","styles":{}}]},[{"type":"text","text":"Body","styles":{}}]]}]}`))
	if got := out.String(); !strings.Contains(got, "<th>Head</th>") || !strings.Contains(got, "<td>Body</td>") {
		t.Errorf("public table: %s", got)
	}
}

// The readers of a table from the new editor (#1355 review): a cell of two
// blocks is one row in Markdown, with the line as <br>; an edit refuses a
// table whose cell holds a line, as <br> reads back as text; the note
// snippet reads object cells; the HTML export shows a header cell and spans.
func TestTheReadersOfANewEditorTable(t *testing.T) {
	body := []byte(`{"format":"plate","blocks":[{"id":"t","type":"table","children":[` +
		`{"type":"tr","id":"r1","children":[{"type":"th","id":"h","colSpan":2,"children":[{"type":"p","id":"hp","children":[{"text":"Head"}]}]}]},` +
		`{"type":"tr","id":"r2","children":[{"type":"td","id":"a","children":[{"type":"p","id":"a1","children":[{"text":"First"}]},{"type":"p","id":"a2","children":[{"text":"Second"}]}]},` +
		`{"type":"td","id":"b","children":[{"type":"p","id":"bp","children":[{"text":"Plain"}]}]}]}]}]}`)
	md := blocksToMarkdown(body)
	if !strings.Contains(md, "| First<br>Second | Plain |") {
		t.Errorf("a cell of two blocks broke the Markdown row:\n%s", md)
	}
	var blocks []any
	json.Unmarshal(readBody(body), &blocks)
	var sb strings.Builder
	collectInlineText(blocks[0].(map[string]any)["content"].(map[string]any)["rows"].([]any), &sb)
	if got := sb.String(); !strings.Contains(got, "Head") || !strings.Contains(got, "Plain") {
		t.Errorf("the snippet skipped the table's object cells: %q", got)
	}
	var html strings.Builder
	tc, _ := json.Marshal(blocks[0].(map[string]any)["content"])
	renderTableHTML(&html, tc)
	if got := html.String(); !strings.Contains(got, `<th colspan="2">Head</th>`) || !strings.Contains(got, "First<br>Second") {
		t.Errorf("HTML export: %s", got)
	}
	var pub strings.Builder
	renderPublicTable(&pub, tc)
	if got := pub.String(); !strings.Contains(got, `<th colspan="2">Head</th>`) {
		t.Errorf("public table: %s", got)
	}

	// A soft break in a plain cell: refused, not turned into "<br>" text.
	soft := []byte(`[{"id":"t","type":"table","props":{},"content":{"type":"tableContent","rows":[{"cells":[[{"type":"text","text":"one\ntwo","styles":{}}]]}]},"children":[]}]`)
	var raws []json.RawMessage
	json.Unmarshal(soft, &raws)
	if _, _, err := applyEdit(raws, pageEdit{Old: "one", New: "uno"}, 0, false); err == nil || !strings.Contains(err.Error(), "line break") {
		t.Errorf("an edit of a cell with a line went through: %v", err)
	}
}

// The way back keeps what a writer did to a cell or column it does not know
// the way of (#1355 review): text written into an empty column's stand-in
// is a block, not dropped; a cell of a type the mapping does not know keeps
// its type; a prop the mapping uses itself keeps the table whole.
func TestTheWayBackKeepsWhatAWriterPutInATableOrLayout(t *testing.T) {
	plate := []byte(`{"format":"plate","blocks":[{"id":"g","type":"column_group","count":2,"widths":"","children":[` +
		`{"type":"column","children":[{"id":"l","type":"p","children":[{"text":"Left"}]}]},{"type":"column","children":[]}]}]}`)
	written := strings.Replace(string(readBody(plate)), `"content":[]`, `"content":[{"type":"text","text":"Typed here","styles":{}}]`, 1)
	out, _, err := toPlate([]byte(written))
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(out), "Typed here") {
		t.Errorf("text written into an empty column was dropped: %s", out)
	}

	custom := []byte(`{"format":"plate","blocks":[{"id":"t","type":"table","children":[{"type":"tr","children":[` +
		`{"type":"td_custom","children":[{"type":"p","children":[{"text":"x"}]}]}]}]}]}`)
	back, _, err := toPlate(readBody(custom))
	if err != nil {
		t.Fatal(err)
	}
	if canonJSON(back) != canonJSON(custom) {
		t.Errorf("an unknown cell type changed\n was: %s\n now: %s", custom, back)
	}

	clash := []byte(`[{"id":"t","type":"table","props":{},"content":{"type":"tableContent","rows":[{"cells":[` +
		`{"type":"tableCell","props":{"cellType":"td","indent":3},"content":[]}]}]},"children":[]}]`)
	_, notes, err := toPlate(clash)
	if err != nil || len(notes) != 1 || !strings.Contains(notes[0].Reason, "indent") {
		t.Errorf("a cell prop the mapping uses itself was not kept whole: %v %v", notes, err)
	}
}

// An edit that changes a table's grid hands out no ids by position (#1355
// review): each id stays on the text it was on, or is gone.
func TestAnEditThatAddsARowMovesNoIDs(t *testing.T) {
	s := testServer(t)
	uid, _ := signedIn(t, s, "gridedit@example.test")
	u := &user{ID: uid, Name: "Test"}
	ws := s.firstWorkspaceOf(t, uid)
	plateInstance(s)
	cell := func(id, text string) string {
		return `{"type":"td","id":"` + id + `","children":[{"type":"p","id":"` + id + `p","children":[{"text":"` + text + `"}]}]}`
	}
	body := `{"format":"plate","blocks":[{"id":"tg","type":"table","children":[` +
		`{"type":"tr","id":"r1","children":[` + cell("a", "Alpha") + `,` + cell("b", "Beta") + `]},` +
		`{"type":"tr","id":"r2","children":[` + cell("c", "Gamma") + `,` + cell("d", "Delta") + `]}]}]}`
	page := s.makePage(t, ws, uid, "", "Grid", `{}`)
	s.db.Exec(`UPDATE pages SET content = ? WHERE id = ?`, body, page)
	if out, err := callTool(t, s, u, "write_content", `{"page_id":"`+page+`","mode":"edit","edits":[{"old":"| Alpha | Beta |","new":"| New | Row |\n| Alpha | Beta |"}]}`); err != nil {
		t.Fatalf("%v %s", err, out)
	}
	want := map[string]string{"a": "Alpha", "b": "Beta", "c": "Gamma", "d": "Delta"}
	var doc struct {
		Blocks []struct {
			Children []struct {
				Children []map[string]any `json:"children"`
			} `json:"children"`
		} `json:"blocks"`
	}
	got := pageBody(t, s, page)
	json.Unmarshal([]byte(got), &doc)
	for _, tr := range doc.Blocks[0].Children {
		for _, td := range tr.Children {
			id, _ := td["id"].(string)
			raw, _ := json.Marshal(td)
			if id != "" && !strings.Contains(string(raw), want[id]) {
				t.Errorf("id %s moved onto %s", id, raw)
			}
		}
	}
	if !strings.Contains(got, "New") {
		t.Errorf("the edit did not land: %s", got)
	}
}
