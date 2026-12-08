package server

import (
	"reflect"
	"strings"
	"testing"
)

// SC-005 (spec 033): the same content stored in either shape gives every
// server reader the same output, byte for byte. Agents and exports must not
// be able to tell which editor last saved a page.
func TestEveryReaderGivesTheSameOutputForBothShapes(t *testing.T) {
	s := testServer(t)
	uid, _ := signedIn(t, s, "shapes@example.test")
	u := &user{ID: uid, Name: "Test"}
	type reader struct {
		name string
		read func(body []byte) any
	}
	readers := []reader{
		{"markdown", func(b []byte) any { return blocksToMarkdown(b) }},
		{"html export", func(b []byte) any { return blocksToHTML(b) }},
		{"public page", func(b []byte) any { return publicBlocksHTML(b) }},
		{"search chunks", func(b []byte) any { return chunkContent(b) }},
		{"links", func(b []byte) any { return extractLinks(b) }},
		{"search text", func(b []byte) any { return extractText(b) }},
		{"snippet", func(b []byte) any { s, th := extractSnippetAndThumb(b); return s + "|" + th }},
		{"file references", func(b []byte) any { return scanBlocksForFiles(string(b)) }},
		{"embed listing", func(b []byte) any { return s.embedListing(u, b) }},
	}
	for _, name := range corpusCases(t) {
		bn, plate := corpusFile(t, name, "blocknote"), corpusFile(t, name, "plate")
		for _, r := range readers {
			if a, b := r.read(bn), r.read(plate); !reflect.DeepEqual(a, b) {
				t.Errorf("%s, %s: the shapes read differently\n BlockNote: %v\n new:       %v", name, r.name, a, b)
			}
		}
	}
}

// The same through the doors agents use: get_page and search on a page stored
// in each shape answer alike (the page ids aside).
func TestAgentsReadBothShapesAlike(t *testing.T) {
	s := testServer(t)
	uid, _ := signedIn(t, s, "agentshapes@example.test")
	u := &user{ID: uid, Name: "Test"}
	ws := s.firstWorkspaceOf(t, uid)
	for _, name := range corpusCases(t) {
		a := s.makePage(t, ws, uid, "", "Shape "+name, `{}`)
		b := s.makePage(t, ws, uid, "", "Shape "+name, `{}`)
		s.db.Exec(`UPDATE pages SET content = ? WHERE id = ?`, string(corpusFile(t, name, "blocknote")), a)
		s.db.Exec(`UPDATE pages SET content = ? WHERE id = ?`, string(corpusFile(t, name, "plate")), b)
		s.reindexPage(a)
		s.reindexPage(b)
		ga, err := callTool(t, s, u, "get_page", `{"page_id":"`+a+`"}`)
		if err != nil {
			t.Fatal(err)
		}
		gb, err := callTool(t, s, u, "get_page", `{"page_id":"`+b+`"}`)
		if err != nil {
			t.Fatal(err)
		}
		if strings.ReplaceAll(ga, a, "ID") != strings.ReplaceAll(gb, b, "ID") {
			t.Errorf("%s: get_page differs\n BlockNote: %s\n new:       %s", name, ga, gb)
		}
	}
	// Search finds a word that is only in the converted page's text.
	c := s.makePage(t, ws, uid, "", "Plate only", `{}`)
	s.db.Exec(`UPDATE pages SET content = ? WHERE id = ?`,
		`{"format":"plate","blocks":[{"id":"q","type":"p","children":[{"text":"zanzibarquokka"}]}]}`, c)
	s.reindexPage(c)
	out, err := callTool(t, s, u, "search", `{"query":"zanzibarquokka"}`)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(out, c) {
		t.Errorf("search did not find text in a page stored in the new shape: %s", out)
	}
}

// The search text of a page comes out in document order, the same on every
// call: a block's words, then its children's. It came out in Go's map order
// before, different on each reindex (found by the shapes test above).
func TestSearchTextFollowsTheDocumentOrder(t *testing.T) {
	body := []byte(`[{"id":"a","type":"bulletListItem","props":{},"content":[{"type":"text","text":"Parent","styles":{}}],` +
		`"children":[{"id":"b","type":"bulletListItem","props":{},"content":[{"type":"text","text":"Child","styles":{}}],"children":[]}]},` +
		`{"id":"c","type":"paragraph","props":{},"content":[{"type":"text","text":"After","styles":{}}],"children":[]}]`)
	for i := 0; i < 50; i++ {
		if got := extractText(body); got != "Parent Child After " {
			t.Fatalf("run %d: %q, want the words in document order", i, got)
		}
	}
}
