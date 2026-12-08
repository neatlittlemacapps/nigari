package server

import (
	"encoding/json"
	"errors"
	"os"
	"strings"
	"testing"
	"testing/fstest"
)

// Spec 033, US5: convert-blocks on a copy of the seeded workspace plus the
// corpus. Every body converts, every page reads the same afterwards (SC-002),
// every comment still names its block (SC-003), live documents go and doc_gen
// moves, the report names the pages that had a live document, and a second
// run changes nothing.
func TestConvertBlocksConvertsAnInstanceOnce(t *testing.T) {
	dir := t.TempDir()
	w := buildBenchWorld(t, dir, benchSeed(), 120, 40)
	s := w.s
	uid, cookie, ws := w.accounts[0].ID, w.cookies[0], w.ws

	corpus := map[string]string{} // case → page id
	for _, name := range corpusCases(t) {
		id := s.makePage(t, ws, uid, "", "Corpus "+name, `{}`)
		s.db.Exec(`UPDATE pages SET content = ? WHERE id = ?`, string(corpusFile(t, name, "blocknote")), id)
		corpus[name] = id
		// A comment on each top-level block, and one on a nested block.
		for _, bid := range blockIDs(readBody(corpusFile(t, name, "blocknote"))) {
			s.db.Exec(`INSERT INTO comments (id, page_id, block_id, body, created_at) VALUES (?, ?, ?, 'x', ?)`, newID(), id, bid, now())
		}
	}
	live := corpus["lists"]
	s.db.Exec(`INSERT INTO yjs_state (page_id, snapshot, seq) VALUES (?, x'00', 1)`, live)
	s.db.Exec(`INSERT INTO yjs_updates (page_id, seq, data) VALUES (?, 2, x'00')`, live)
	// A revision saved before the conversion, for the restore below (T025).
	rev := newID()
	s.db.Exec(`INSERT INTO page_revisions (id, page_id, created_at, author_id, author_name, title, content) VALUES (?, ?, ?, ?, 'Test', 'Corpus text', ?)`,
		rev, corpus["text"], now(), uid, string(corpusFile(t, "text", "blocknote")))

	type page struct {
		markdown string
		gen      int64
		typ      string
	}
	before := map[string]page{}
	rows, _ := s.db.Query(`SELECT id, content, doc_gen, type FROM pages`)
	for rows.Next() {
		var id, content, typ string
		var gen int64
		rows.Scan(&id, &content, &gen, &typ)
		before[id] = page{blocksToMarkdown([]byte(content)), gen, typ}
	}
	rows.Close()
	s.Close()

	report, err := ConvertBlocks(dir)
	if err != nil {
		t.Fatal(err)
	}
	if !report.Clean() {
		t.Fatalf("pages read differently after conversion:\n%s", report)
	}
	if report.Pages < len(corpus)+20 || report.Blocks == 0 {
		t.Errorf("converted %d pages, %d blocks: too few for the bench world and the corpus", report.Pages, report.Blocks)
	}
	if len(report.LiveDocs) != 1 || report.LiveDocs[0].ID != live {
		t.Errorf("pages with a live document: %v, want only %s", report.LiveDocs, live)
	}
	if b, err := os.ReadFile(report.ReportPath); err != nil || !strings.Contains(string(b), "Pages converted:") {
		t.Errorf("report file %s: %v", report.ReportPath, err)
	}

	s2 := reopen(t, dir)
	if !s2.isPlateInstance() {
		t.Error("the instance is not marked converted")
	}
	rows, _ = s2.db.Query(`SELECT id, content, doc_gen FROM pages`)
	type after struct {
		content string
		gen     int64
	}
	got := map[string]after{}
	for rows.Next() {
		var id, content string
		var gen int64
		rows.Scan(&id, &content, &gen)
		got[id] = after{content, gen}
	}
	rows.Close()
	for id, b := range before {
		a := got[id]
		shape := bodyShape([]byte(a.content))
		if b.typ != "collection" && shape == bodyBlockNote {
			t.Errorf("page %s still in BlockNote's shape", id)
		}
		if blocksToMarkdown([]byte(a.content)) != b.markdown {
			t.Errorf("page %s reads differently", id)
		}
		if shape == bodyPlate && a.gen != b.gen+1 {
			t.Errorf("page %s doc_gen %d, want %d: an old tab's save would not be refused", id, a.gen, b.gen+1)
		}
	}
	var n int
	s2.db.QueryRow(`SELECT (SELECT COUNT(*) FROM yjs_state WHERE page_id = ?) + (SELECT COUNT(*) FROM yjs_updates WHERE page_id = ?)`, live, live).Scan(&n)
	if n != 0 {
		t.Error("the live document was not dropped")
	}
	// SC-003: every comment's block is in the converted body, under its id.
	crow, _ := s2.db.Query(`SELECT c.block_id, p.content FROM comments c JOIN pages p ON p.id = c.page_id WHERE c.block_id != ''`)
	comments := 0
	for crow.Next() {
		var bid, content string
		crow.Scan(&bid, &content)
		comments++
		if !bodyElementIDs([]byte(content))[bid] {
			t.Errorf("a comment names block %s, which the converted body does not hold", bid)
		}
	}
	crow.Close()
	if comments == 0 {
		t.Fatal("no comments checked")
	}

	// T025: an old tab's autosave is refused, and a restore of a revision
	// saved before the conversion stores the new shape.
	rec := requestAs(t, s2, cookie, "PATCH", "/api/pages/"+corpus["text"]+"?materialize=1", `{"content":`+string(corpusFile(t, "text", "blocknote"))+`}`)
	if rec.Code != 409 {
		t.Errorf("an old tab's save after conversion: %d %s, want 409", rec.Code, rec.Body)
	}
	if rec := requestAs(t, s2, cookie, "POST", "/api/pages/"+corpus["text"]+"/revisions/"+rev+"/restore", ""); rec.Code != 200 {
		t.Fatalf("restore: %d %s", rec.Code, rec.Body)
	}
	var restored string
	s2.db.QueryRow(`SELECT content FROM pages WHERE id = ?`, corpus["text"]).Scan(&restored)
	if bodyShape([]byte(restored)) != bodyPlate {
		t.Errorf("the restore stored %.80s, want the new shape", restored)
	}

	// While a server holds the database, the run refuses and changes nothing.
	if _, err := ConvertBlocks(dir); !errors.Is(err, errInstanceRunning) {
		t.Errorf("a run beside a running server: %v, want the refusal", err)
	}
	s2.Close()

	again, err := ConvertBlocks(dir)
	if err != nil {
		t.Fatal(err)
	}
	if again.Pages != 0 || again.AlreadyNew < report.Pages {
		t.Errorf("a second run converted %d pages (%d already new), want none", again.Pages, again.AlreadyNew)
	}
}

// T023: a converted instance does not start with the current frontend; an
// instance not converted starts with either.
func TestAConvertedInstanceRefusesTheCurrentFrontend(t *testing.T) {
	s := testServer(t)
	if err := s.RefuseBlockFormat(false); err != nil {
		t.Errorf("an instance not converted, current frontend: %v", err)
	}
	if err := s.RefuseBlockFormat(true); err != nil {
		t.Errorf("an instance not converted, new frontend: %v (refused only from slice 2)", err)
	}
	plateInstance(s)
	if err := s.RefuseBlockFormat(false); err == nil || !strings.Contains(err.Error(), "NIGARI_NEXT=1") {
		t.Errorf("a converted instance, current frontend: %v, want a refusal naming NIGARI_NEXT=1", err)
	}
	if err := s.RefuseBlockFormat(true); err != nil {
		t.Errorf("a converted instance, new frontend: %v", err)
	}
}

func reopen(t *testing.T, dir string) *Server {
	t.Helper()
	s, err := New(dir, fstest.MapFS{"index.html": {Data: []byte("<html></html>")}})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { s.Close() })
	return s
}

// blockIDs lists the ids of a BlockNote body's blocks, nested ones included.
func blockIDs(body []byte) []string {
	var blocks []struct {
		ID       string          `json:"id"`
		Children json.RawMessage `json:"children"`
	}
	json.Unmarshal(body, &blocks)
	var out []string
	for _, b := range blocks {
		if b.ID != "" {
			out = append(out, b.ID)
		}
		if len(b.Children) > 0 {
			out = append(out, blockIDs(b.Children)...)
		}
	}
	return out
}

// bodyElementIDs collects every id in a new-shape body, at any depth.
func bodyElementIDs(body []byte) map[string]bool {
	ids := map[string]bool{}
	var walk func(v any)
	walk = func(v any) {
		switch t := v.(type) {
		case map[string]any:
			if id, ok := t["id"].(string); ok {
				ids[id] = true
			}
			for _, x := range t {
				walk(x)
			}
		case []any:
			for _, x := range t {
				walk(x)
			}
		}
	}
	var v any
	json.Unmarshal(body, &v)
	walk(v)
	return ids
}

// Code review of slice 1: a run stopped half-way left converted pages on an
// instance that still started with the current frontend, which opens them as
// empty. The instance is marked "converting" before the first page now, and
// no frontend starts on it until a run finishes; a body that is not JSON no
// longer stops the run.
func TestARunStoppedHalfWayLeavesAConvertedInstance(t *testing.T) {
	dir := t.TempDir()
	s := reopen(t, dir)
	uid, _ := signedIn(t, s, "halfway@example.test")
	ws := s.firstWorkspaceOf(t, uid)
	broken := s.makePage(t, ws, uid, "", "Broken", `{}`)
	s.db.Exec(`UPDATE pages SET content = '[{"id":' WHERE id = ?`, broken)
	s.Close()

	calls := 0
	convertBeforePage = func(string) error {
		if calls++; calls == 2 {
			return errors.New("disk full")
		}
		return nil
	}
	_, err := ConvertBlocks(dir)
	convertBeforePage = nil
	if err == nil {
		t.Fatal("the run did not stop")
	}
	s2 := reopen(t, dir)
	for _, next := range []bool{false, true} {
		if err := s2.RefuseBlockFormat(next); err == nil || !strings.Contains(err.Error(), "convert-blocks again") {
			t.Errorf("after a run stopped half-way, a start (new frontend %v): %v, want a refusal naming convert-blocks", next, err)
		}
	}
	s2.Close()
	r, err := ConvertBlocks(dir)
	if err != nil {
		t.Fatalf("a body that is not JSON stopped the run: %v", err)
	}
	named := false
	for _, n := range r.Notes {
		named = named || (n.ID == broken && strings.Contains(n.Reason, "not valid JSON"))
	}
	if !named {
		t.Errorf("the report does not name the unreadable body:\n%s", r)
	}
}
