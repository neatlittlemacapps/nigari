package server

import (
	"strings"
	"testing"
)

// The public page draws a page of the new editor in full (spec 037, T024).
// It reads the new shape through fromElements, and what that leaves out is
// missing for a visitor without anybody being told: struck text lost its line
// (#1702), and a column's second block was indented behind the nesting line
// under its first.

// sharedPlate puts the blocks on the shared page and answers what a visitor
// without an account gets.
func sharedPlate(t *testing.T, blocks string) string {
	t.Helper()
	return sharedContent(t, `{"format":"plate","blocks":`+blocks+`}`)
}

func sharedContent(t *testing.T, content string) string {
	t.Helper()
	s, token, _ := shareFixture(t)
	if _, err := s.db.Exec(`UPDATE pages SET content=? WHERE id='shared-page'`, content); err != nil {
		t.Fatal(err)
	}
	r := publicRequest(s, "GET", "/public/"+token, "", nil)
	if r.Code != 200 {
		t.Fatalf("the shared page: %d %s", r.Code, r.Body)
	}
	_, doc, _ := strings.Cut(r.Body.String(), `<main`)
	return doc
}

func TestAVisitorSeesEveryBlockOfTheNewEditor(t *testing.T) {
	for _, c := range []struct {
		name, block string
		want        []string
	}{
		{"marks", `{"type":"p","id":"a","children":[{"text":"B","bold":true},{"text":"I","italic":true},{"text":"U","underline":true},{"text":"S","strike":true},{"text":"C","code":true}]}`,
			[]string{"<strong>B</strong>", "<em>I</em>", "<u>U</u>", "<s>S</s>", "<code>C</code>"}},
		{"a word struck before #1702", `{"type":"p","id":"a","children":[{"text":"S","strikethrough":true}]}`, []string{"<s>S</s>"}},
		{"a link", `{"type":"p","id":"a","children":[{"text":""},{"type":"a","url":"https://example.org","children":[{"text":"There"}]},{"text":""}]}`, []string{`<a href="https://example.org"`, "There"}},
		{"a heading", `{"type":"h2","id":"a","children":[{"text":"Head"}]}`, []string{"<h", "Head"}},
		{"a quote", `{"type":"blockquote","id":"a","children":[{"text":"Said"}]}`, []string{"<blockquote", "Said"}},
		{"a bullet", `{"type":"p","id":"a","indent":1,"listStyleType":"disc","children":[{"text":"One"}]}`, []string{"<ul>", "One"}},
		{"a to-do", `{"type":"p","id":"a","indent":1,"listStyleType":"todo","checked":true,"children":[{"text":"Done"}]}`, []string{`type="checkbox"`, "checked", "Done"}},
		{"a toggle", `{"type":"toggle","id":"a","children":[{"text":"Fold"}]},{"type":"p","id":"b","indent":1,"children":[{"text":"Inside"}]}`, []string{"<details", "Fold", "Inside"}},
		{"a callout", `{"type":"callout","id":"a","variant":"info","children":[{"text":"Mind"}]}`, []string{"callout", "Mind"}},
		{"code", `{"type":"code_block","id":"a","children":[{"type":"code_line","children":[{"text":"x := 1"}]},{"type":"code_line","children":[{"text":"y := 2"}]}]}`, []string{"<pre", "x := 1\ny := 2"}},
		{"a divider", `{"type":"hr","id":"a","children":[{"text":""}]}`, []string{"<hr"}},
		{"a table", `{"type":"table","id":"a","children":[{"type":"tr","children":[{"type":"th","children":[{"type":"p","children":[{"text":"Top"}]}]}]},{"type":"tr","children":[{"type":"td","children":[{"type":"p","children":[{"text":"Cell"}]}]}]}]}`, []string{"<table", ">Top</th>", ">Cell</td>"}},
		{"an image", `{"type":"img","id":"a","url":"/files/shared.png","name":"Picture","children":[{"text":""}]}`, []string{`<img`, `/files/shared.png"`, "/public/"}},
		{"a file", `{"type":"file","id":"a","url":"/files/report.pdf","name":"Report","children":[{"text":""}]}`, []string{"public-file", "/public/", "Report"}},
	} {
		got := sharedPlate(t, "["+c.block+"]")
		for _, w := range c.want {
			if !strings.Contains(got, w) {
				t.Errorf("%s: %q is missing from\n%s", c.name, w, got)
			}
		}
	}
}

func TestAColumnsBlocksStandBesideEachOtherOnAPublicPage(t *testing.T) {
	p := func(id, text string) string {
		return `{"type":"p","id":"` + id + `","children":[{"text":"` + text + `"}]}`
	}
	columns := func(left string) string {
		return `[{"type":"column_group","id":"g","count":2,"widths":"","children":[{"type":"column","children":[` + left + `]},{"type":"column","children":[` + p("r", "Right") + `]}]}]`
	}
	if got := sharedPlate(t, columns(p("a", "First")+","+p("b", "Second")+","+p("c", "Third"))); strings.Contains(got, "public-children") || !strings.Contains(got, "Third") {
		t.Errorf("the later blocks of a column are drawn under its first:\n%s", got)
	}
	// What a toggle folds stays in it, and only that.
	got := sharedPlate(t, columns(`{"type":"toggle","id":"a","children":[{"text":"Fold"}]},{"type":"p","id":"b","indent":1,"children":[{"text":"Inside"}]},`+p("c", "After")))
	inside, after, _ := strings.Cut(got, "</details>")
	if !strings.Contains(inside, "Inside") || strings.Contains(inside, "After") || !strings.Contains(after, "After") {
		t.Errorf("a toggle at the top of a column folds the wrong blocks:\n%s", got)
	}
	got = sharedPlate(t, columns(`{"type":"toggle","id":"a","children":[{"text":"Fold"}]},`+p("c", "After")))
	if _, after, _ := strings.Cut(got, "</details>"); !strings.Contains(after, "After") {
		t.Errorf("an empty toggle folds the block after it:\n%s", got)
	}
}

// A page of the current editor does not say which of a column's nested blocks
// are its first block's: what a toggle folds stays folded for a visitor.
func TestACurrentEditorsToggleStaysFoldedInAColumn(t *testing.T) {
	column := func(typ string) string {
		return sharedContent(t, `[{"type":"columns","id":"g","props":{"count":2},"children":[`+
			`{"type":"`+typ+`","id":"a","props":{},"content":[{"type":"text","text":"Head","styles":{}}],"children":[{"type":"paragraph","id":"b","props":{},"content":[{"type":"text","text":"Nested","styles":{}}],"children":[]}]},`+
			`{"type":"paragraph","id":"r","props":{},"content":[],"children":[]}]}]`)
	}
	got := column("toggleListItem")
	if inside, _, _ := strings.Cut(got, "</details>"); !strings.Contains(inside, "Nested") {
		t.Errorf("the folded text stands in the open:\n%s", got)
	}
	if got := column("paragraph"); strings.Contains(got, "public-children") {
		t.Errorf("the second block of a column is drawn under its first:\n%s", got)
	}
}

// The new editor goes on counting after a bullet between two steps, and stores
// the number as listStart; the page read BlockNote's start alone and began
// again at 1.
func TestANumberedListGoesOnCountingOnAPublicPage(t *testing.T) {
	item := func(id, text, more string) string {
		return `{"type":"p","id":"` + id + `","indent":1,"listStyleType":"decimal"` + more + `,"children":[{"text":"` + text + `"}]}`
	}
	got := sharedPlate(t, `[`+item("a", "One", "")+`,`+item("b", "Two", `,"listStart":2`)+`,{"type":"p","id":"c","indent":1,"listStyleType":"disc","children":[{"text":"Between"}]},`+item("d", "Three", `,"listStart":3`)+`]`)
	if strings.Count(got, "<ol>") != 1 || strings.Count(got, `<ol start="3">`) != 1 {
		t.Errorf("the numbers of an interrupted list:\n%s", got)
	}
}
