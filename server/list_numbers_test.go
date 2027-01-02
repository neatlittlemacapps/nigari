package server

import (
	"fmt"
	"regexp"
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
		"1. One\n- A bullet\n1. One again\n2. Two":              `[0,-,1,0]`,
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
	madeID := regexp.MustCompile(`"[0-9a-f]{32}"`) // a block the edit added
	edit := func(name, before, old, new, want string) {
		t.Helper()
		page := s.makePage(t, ws, uid, "", name, `{}`)
		if _, err := s.db.Exec(`UPDATE pages SET content = ? WHERE id = ?`, `{"format":"plate","blocks":[`+before+`]}`, page); err != nil {
			t.Fatal(err)
		}
		if out, err := callTool(t, s, u, "write_content", `{"page_id":"`+page+`","mode":"edit","edits":[{"old":"`+old+`","new":"`+new+`"}]}`); err != nil {
			t.Errorf("%s: %v %s", name, err, out)
			return
		}
		if got, want := madeID.ReplaceAllString(pageBody(t, s, page), `"new"`), `{"format":"plate","blocks":[`+want+`]}`; canonJSON([]byte(got)) != canonJSON([]byte(want)) {
			t.Errorf("%s:\n got %s\nwant %s", name, got, want)
		}
	}
	// A list that starts at 1 has no number of its own: another one is the
	// edit's all the same, and was dropped without a word (review).
	edit("a start it did not have", numbered("a", "First", ""), "1. First", "5. First", numbered("a", "First", `,"start":5`))
	// Typed as "5. " in the editor.
	polite := `,"listRestartPolite":5,"listStart":5`
	edit("a typed start, back to one", numbered("a", "First", polite), "5. First", "1. First", numbered("a", "First", ""))
	edit("a typed start, kept", numbered("a", "First", polite), "First", "Other", numbered("a", "Other", polite))
	// Begins anew in the middle of its list.
	one, seven := numbered("a", "One", ""), `,"listRestart":7,"listStart":7`
	edit("a restart in the middle", one+`,`+numbered("b", "Seven", seven), "7. Seven", "7. Siete", one+`,`+numbered("b", "Siete", seven))
	edit("the whole of that list", one+`,`+numbered("b", "Seven", seven), "1. One\\n7. Seven", "1. Uno\\n7. Siete", numbered("a", "Uno", "")+`,`+numbered("b", "Siete", seven))
	// The restart stays with its item when another is put in above it, goes when
	// the edit counts on, and takes the number the edit gives it.
	middle := one + `,` + numbered("b", "Seven", seven)
	edit("an item above a restart", middle, "1. One\\n7. Seven", "1. One\\n2. New\\n7. Seven\\n8. Eight",
		one+`,`+numbered("b", "New", "")+`,`+numbered("new", "Seven", seven)+`,`+numbered("new", "Eight", ""))
	edit("a restart taken back", middle, "1. One\\n7. Seven", "1. One\\n2. Seven", one+`,`+numbered("b", "Seven", ""))
	edit("another restart", middle, "7. Seven", "5. Seven", one+`,`+numbered("b", "Seven", `,"listRestart":5,"listStart":5`))
	edit("the same, quoted alone, counting on", middle, "7. Seven", "2. Seven", one+`,`+numbered("b", "Seven", ""))
	// The new editor counts on over a bullet, unless the item says "1.".
	dot := `{"type":"p","id":"x","indent":1,"listStyleType":"disc","children":[{"text":"Dot"}]}`
	edit("one again after a bullet", one+`,`+dot+`,`+numbered("c", "C", `,"listStart":2`), "2. C", "1. C", one+`,`+dot+`,`+numbered("c", "C", `,"start":1`))
	// Removing an item leaves a gap in the numbers that means nothing.
	edit("a gap", one+`,`+numbered("b", "Two", `,"listStart":2`)+`,`+numbered("c", "Three", `,"listStart":3`),
		"1. One\\n2. Two\\n3. Three", "1. One\\n3. Three", one+`,`+numbered("b", "Three", ""))

	first, second := `,"listRestart":3,"listStart":3`, `,"listStart":4`
	for _, c := range []struct{ name, old, new, want string }{
		{"a later item", "Fourth", "Later", numbered("a", "Third", first) + `,` + numbered("b", "Later", second)},
		{"the first item", "Third", "Earlier", numbered("a", "Earlier", first) + `,` + numbered("b", "Fourth", second)},
		{"both, quoted as they read", "3. Third\\n4. Fourth", "3. X\\n4. Y", numbered("a", "X", first) + `,` + numbered("b", "Y", second)},
		{"another number", "3. Third", "6. Third", numbered("a", "Third", `,"start":6`) + `,` + numbered("b", "Fourth", second)},
		{"back to one", "3. Third", "1. Third", numbered("a", "Third", "") + `,` + numbered("b", "Fourth", second)},
	} {
		edit(c.name, numbered("a", "Third", first)+`,`+numbered("b", "Fourth", second), c.old, c.new, c.want)
	}
}

// The exports and the shared page number a list of the new editor as the
// editor does, also where it begins anew in the middle, goes on over a bullet,
// or lost its first item to a write from outside, which leaves the numbers
// the editor had worked out behind.
func TestEveryReaderCountsAsTheNewEditorDoes(t *testing.T) {
	bullet := `{"type":"p","id":"x","indent":1,"listStyleType":"disc","children":[{"text":"Dot"}]}`
	for _, c := range []struct{ name, blocks, markdown, ol, li string }{
		{"anew in the middle", numbered("a", "A", "") + `,` + numbered("b", "B", `,"listRestart":7,"listStart":7`) + `,` + numbered("c", "C", `,"listStart":8`),
			"1. A\n7. B\n8. C\n\n", "<ol>", `value="7"`},
		{"over a bullet", numbered("a", "A", `,"listRestartPolite":4,"listStart":4`) + `,` + bullet + `,` + numbered("c", "C", `,"listStart":5`),
			"4. A\n- Dot\n5. C\n\n", `<ol start="5">`, ""},
		{"its first item gone", numbered("b", "B", `,"listStart":2`) + `,` + numbered("c", "C", `,"listStart":3`),
			"1. B\n2. C\n\n", "<ol>", ""},
	} {
		body := `{"format":"plate","blocks":[` + c.blocks + `]}`
		if got := blocksToMarkdown([]byte(body)); got != c.markdown {
			t.Errorf("%s, as Markdown: got %q want %q", c.name, got, c.markdown)
		}
		for reader, got := range map[string]string{"the export": blocksToHTML([]byte(body)), "the shared page": sharedContent(t, body)} {
			if !strings.Contains(got, c.ol) || !strings.Contains(got, c.li) || strings.Contains(got, "value=") != (c.li != "") {
				t.Errorf("%s, %s: %s", c.name, reader, got)
			}
		}
	}
}
