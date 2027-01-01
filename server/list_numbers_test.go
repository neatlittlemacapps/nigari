package server

import (
	"fmt"
	"strings"
	"testing"
)

func numbered(id, text, more string) string {
	return `{"type":"p","id":"` + id + `","indent":1,"listStyleType":"decimal"` + more + `,"children":[{"text":"` + text + `"}]}`
}

// #1704: a list that starts at 3 was exported and printed from 1, whichever
// editor wrote it: BlockNote says `start`, the new editor `listStart`.
func TestAnExportedListStartsAtItsOwnNumber(t *testing.T) {
	old := `[{"type":"numberedListItem","props":{"start":3},"content":[{"type":"text","text":"Third","styles":{}}],"children":[
	  {"type":"numberedListItem","props":{"start":2},"content":[{"type":"text","text":"Under it","styles":{}}],"children":[]}]},
	 {"type":"numberedListItem","props":{"start":9},"content":[{"type":"text","text":"Fourth","styles":{}}],"children":[]},
	 {"type":"paragraph","props":{},"content":[{"type":"text","text":"Between","styles":{}}],"children":[]},
	 {"type":"numberedListItem","props":{},"content":[{"type":"text","text":"First","styles":{}}],"children":[]}]`
	plate := `{"format":"plate","blocks":[` + numbered("a", "Third", `,"listRestart":3,"listStart":3`) + `,` +
		strings.Replace(numbered("b", "Under it", `,"listRestart":2,"listStart":2`), `"indent":1`, `"indent":2`, 1) + `,` +
		numbered("c", "Fourth", `,"listStart":4`) + `,{"type":"p","id":"d","children":[{"text":"Between"}]},` + numbered("e", "First", "") + `]}`
	for name, body := range map[string]string{"the current editor": old, "the new editor": plate} {
		md := blocksToMarkdown([]byte(body))
		if want := "3. Third\n    2. Under it\n\n4. Fourth\n\nBetween\n\n1. First\n\n"; md != want {
			t.Errorf("%s, as Markdown:\n got %q\nwant %q", name, md, want)
		}
		html := blocksToHTML([]byte(body))
		if want := `<ol start="3"><li>Third<ol start="2"><li>Under it</li></ol></li><li>Fourth</li></ol>`; !strings.Contains(html, want) || !strings.Contains(html, "<ol><li>First") {
			t.Errorf("%s, as HTML: %s", name, html)
		}
	}
}

// What get_page writes as "3." comes back as a list that starts at 3, or an
// agent that rewrites a page would reset the number it was shown. Only a
// list's first item says where it starts, as in any Markdown.
func TestAMarkdownListStartsAtItsFirstNumber(t *testing.T) {
	for md, want := range map[string]string{
		"3. Third\n4. Fourth\n\nBetween\n\n1. First\n2. Second": `[3,0,-,0,0]`,
		"1. One\n1. Two\n\n5. Three":                            `[0,0,0]`,
		"- A bullet\n7) Seventh\n- Another\n99999999. Too high": `[-,7,-,0]`,
	} {
		var got []string
		for _, b := range mdToBlocks(md) {
			n := "-"
			if b.Type == "numberedListItem" {
				n = "0"
				if start, ok := b.Props["start"]; ok {
					n = fmt.Sprint(start)
				}
			}
			got = append(got, n)
		}
		if g := "[" + strings.Join(got, ",") + "]"; g != want {
			t.Errorf("%q starts at %s, want %s", md, g, want)
		}
	}
	if kid := mdToBlocks("- A bullet\n  4. Under it\n  5. Next")[0].Children; len(kid) != 2 || kid[0].Props["start"] != 4 || kid[1].Props["start"] != nil {
		t.Errorf("a nested list: %+v", kid)
	}
}

// An agent could not correct a word in any numbered item after the first of a
// page of the new editor: its number, listStart, counted as formatting that
// Markdown cannot carry. It can, and the item keeps how it is numbered.
func TestAnEditOfANumberedItemKeepsItsNumber(t *testing.T) {
	s := testServer(t)
	uid, _ := signedIn(t, s, "numbers@example.test")
	u := &user{ID: uid, Name: "Test"}
	ws := s.firstWorkspaceOf(t, uid)
	plateInstance(s)
	first, second := `,"listRestart":3,"listStart":3`, `,"listStart":4`
	for _, c := range []struct{ name, old, new, want string }{
		{"a later item", "Fourth", "Later", numbered("a", "Third", first) + `,` + numbered("b", "Later", second)},
		{"the first item", "Third", "Earlier", numbered("a", "Earlier", first) + `,` + numbered("b", "Fourth", second)},
		{"both, quoted as they read", "3. Third\\n4. Fourth", "3. X\\n4. Y", numbered("a", "X", first) + `,` + numbered("b", "Y", second)},
		{"another number", "3. Third", "6. Third", numbered("a", "Third", `,"start":6`) + `,` + numbered("b", "Fourth", second)},
		{"back to one", "3. Third", "1. Third", numbered("a", "Third", "") + `,` + numbered("b", "Fourth", second)},
	} {
		page := s.makePage(t, ws, uid, "", c.name, `{}`)
		if _, err := s.db.Exec(`UPDATE pages SET content = ? WHERE id = ?`, `{"format":"plate","blocks":[`+numbered("a", "Third", first)+`,`+numbered("b", "Fourth", second)+`]}`, page); err != nil {
			t.Fatal(err)
		}
		if out, err := callTool(t, s, u, "write_content", `{"page_id":"`+page+`","mode":"edit","edits":[{"old":"`+c.old+`","new":"`+c.new+`"}]}`); err != nil {
			t.Errorf("%s: %v %s", c.name, err, out)
			continue
		}
		if got, want := pageBody(t, s, page), `{"format":"plate","blocks":[`+c.want+`]}`; canonJSON([]byte(got)) != canonJSON([]byte(want)) {
			t.Errorf("%s:\n got %s\nwant %s", c.name, got, want)
		}
	}
}
