package server

import (
	"bytes"
	"encoding/json"
	"fmt"
	"sort"
	"strconv"
	"strings"
)

// Page bodies in two shapes (spec 033, specs/033-plate-editor).
//
// Until the switch to the new editor (#1214) a page's body is stored either as
// BlockNote's JSON array or as the new editor's (Plate) shape:
//
//	{"format":"plate","blocks":[ …elements… ]}
//
// An instance is in one shape or the other: `convert-blocks` turns every body
// of a copy into the new shape and marks it (app_settings.block_format), and
// the real instance stays on BlockNote until the switch (Q2, Q3).
//
// The shape is told by a marker, never guessed from the blocks: an empty page,
// or a page of plain paragraphs, would read the same in both (research R1).
//
// Every server reader decodes a body through readBody, which hands it the
// BlockNote array it has always walked: for a BlockNote body that is the body
// itself, byte for byte, so nothing a reader returns today can change; for the
// new shape it is the mapping below, run backwards (research R2). One reader in
// front of all of them, instead of each learning both shapes, is what keeps
// the next reader from getting it wrong; TestNoReaderDecodesBodiesDirectly
// holds it. Writers store through storeBody, which puts a body into the
// instance's shape (Q1, research R3).
//
// The mapping is the table in specs/033-plate-editor/data-model.md, which the
// editor in web-next/ shares. The rule that makes "Turn into" keep a block's
// data (the Notion test) lives here too: every BlockNote prop becomes a field
// of the element under its own name, and every field the mapping does not use
// goes back into props, so a field a type does not show survives both ways.
//
// What the converter cannot map it keeps whole, inside an element of its own
// (bn_block, bn_inline), and names in its report: nothing is dropped. The new
// editor's elements the server does not know come back as a plate_unknown
// block holding the element, so a round trip through the server keeps them.
//
// This file goes at the switch's clean-up, when every body is in the new shape.

// The marker's value. Changing it orphans every converted body.
const plateFormat = "plate"

type bodyKind int

const (
	bodyEmpty     bodyKind = iota // "", "[]", whitespace: a page with nothing in it, valid in both shapes
	bodyBlockNote                 // a JSON array
	bodyPlate                     // {"format":"plate",…}
	bodyUnknown                   // anything else: read as an empty page, as an unparsable body always was
)

// bodyShape tells the shapes apart by the first byte that is not a space, and,
// for an object, by its marker.
func bodyShape(content []byte) bodyKind {
	t := bytes.TrimSpace(content)
	if len(t) == 0 {
		return bodyEmpty
	}
	switch t[0] {
	case '[':
		if len(t) >= 2 && t[len(t)-1] == ']' && len(bytes.TrimSpace(t[1:len(t)-1])) == 0 {
			return bodyEmpty
		}
		return bodyBlockNote
	case '{':
		if plateMarker(t) {
			return bodyPlate
		}
	}
	return bodyUnknown
}

// plateMarker reads an object's keys in order until "format", skipping the
// values before it, so the blocks are not parsed just to tell the shape (the
// server writes the marker first: plateDoc).
func plateMarker(t []byte) bool {
	d := json.NewDecoder(bytes.NewReader(t))
	if tok, err := d.Token(); err != nil || tok != json.Delim('{') {
		return false
	}
	for d.More() {
		key, err := d.Token()
		if err != nil {
			return false
		}
		if key == "format" {
			var f string
			return d.Decode(&f) == nil && f == plateFormat
		}
		var skip json.RawMessage
		if d.Decode(&skip) != nil {
			return false
		}
	}
	return false
}

// readBody returns the body as the BlockNote array every server reader walks.
// A BlockNote body (or anything that is not the new shape) comes back as it
// was, the same bytes; the new shape is mapped back (fromPlate). A new-shape
// body that does not decode reads as an empty page.
func readBody(content []byte) []byte {
	if bodyShape(content) != bodyPlate {
		return content
	}
	out, err := fromPlate(content)
	if err != nil {
		return []byte("[]")
	}
	return out
}

// readBodyString is readBody for the many callers that hold the body as text.
func readBodyString(content string) string {
	if bodyShape([]byte(content)) != bodyPlate {
		return content
	}
	return string(readBody([]byte(content)))
}

// isPlateInstance reports whether this instance's bodies are in the new shape
// (set by convert-blocks on a stopped instance, read at start). Cached, so a
// writer can ask inside an open transaction without waiting on the one
// writer connection.
func (s *Server) isPlateInstance() bool {
	return s.plateBodies.Load()
}

// The app_settings keys convert-blocks writes: the shape (plate when it
// finished) and when it finished.
const (
	blockFormatKey   = "block_format"
	blockFormatAtKey = "block_format_at"
)

// storeBody puts a body a writer produced into the instance's shape: on a
// converted instance a BlockNote array is converted, on any other a body in
// the new shape is mapped back (an archive from a converted copy imported into
// the real instance). An empty body stays empty; something unreadable is
// stored as it came, as it always was.
func (s *Server) storeBody(content []byte) []byte {
	plate := s.isPlateInstance()
	switch bodyShape(content) {
	case bodyBlockNote:
		if plate {
			if out, _, err := toPlate(content); err == nil {
				return out
			}
		}
	case bodyPlate:
		if !plate {
			if out, err := fromPlate(content); err == nil {
				return out
			}
		}
	}
	return content
}

// bodyFitsInstance reports whether an editor's body may be stored as it
// is: an empty body always, otherwise only in the instance's shape. Writers
// that produce bodies themselves go through storeBody instead; this is for a
// body an editor sends, which must not be converted behind its back.
func (s *Server) bodyFitsInstance(content []byte) bool {
	switch bodyShape(content) {
	case bodyBlockNote:
		return !s.isPlateInstance()
	case bodyPlate:
		return s.isPlateInstance()
	}
	return true
}

// plateDoc is a body in the new shape as the server writes it: the marker
// first, so bodyShape reads it without parsing the blocks.
type plateDoc struct {
	Format string `json:"format"`
	Blocks any    `json:"blocks"`
}

// storeEdited stores a body a server writer derived from existing: an
// append, a prepend, an edit, an embed's views. On a body in the new shape,
// every top-level block the writer left as readBody gave it keeps the elements
// it is stored as, byte for byte; only the blocks it added or changed are
// converted. A round trip through BlockNote's shape cannot carry everything
// the new editor writes (a table cell's span, a column's width, a field of a
// type the mapping does not know), so a write converts only what it wrote
// (T012). Anywhere else it is storeBody.
func (s *Server) storeEdited(existing, merged []byte) []byte {
	if !s.isPlateInstance() || bodyShape(existing) != bodyPlate {
		return s.storeBody(merged)
	}
	groups, read, ok := plateGroups(existing)
	var out []json.RawMessage
	if !ok || json.Unmarshal(merged, &out) != nil { // body-ok: merged is what the writer built from readBody's array
		return s.storeBody(merged)
	}
	unchanged := map[string][]int{}
	for i, r := range read {
		k := canonJSON(r)
		unchanged[k] = append(unchanged[k], i)
	}
	// First which blocks are kept, so the ids they hold are known before any
	// block is converted: a written block that reuses one is renumbered, as a
	// whole-body conversion would.
	keep := make([]int, len(out))
	c := &plateConverter{seen: map[string]bool{}}
	for j, r := range out {
		keep[j] = -1
		k := canonJSON(r)
		if q := unchanged[k]; len(q) > 0 {
			keep[j] = q[0]
			unchanged[k] = q[1:]
			for id := range elementIDs(groups[q[0]]) {
				c.seen[id] = true
			}
		}
	}
	els := []json.RawMessage{}
	for j, r := range out {
		if keep[j] >= 0 {
			els = append(els, groups[keep[j]]...)
			continue
		}
		var b map[string]any
		if decodeNumbers(r, &b) != nil || b == nil {
			return s.storeBody(merged)
		}
		for _, el := range c.blocks([]any{b}, 0) {
			raw, err := json.Marshal(el)
			if err != nil {
				return s.storeBody(merged)
			}
			els = append(els, raw)
		}
	}
	body, err := json.Marshal(plateDoc{plateFormat, els})
	if err != nil {
		return s.storeBody(merged)
	}
	return body
}

// plateGroups splits a new-shape body into the elements of each top-level
// block readBody gives back (a block and the deeper elements after it, which
// become its children), beside those blocks. ok is false when the two do not
// line up, and the caller converts the whole body instead.
func plateGroups(content []byte) (groups [][]json.RawMessage, read []json.RawMessage, ok bool) {
	var doc struct {
		Blocks []json.RawMessage `json:"blocks"`
	}
	if json.Unmarshal(content, &doc) != nil {
		return nil, nil, false
	}
	head := 0
	for _, raw := range doc.Blocks {
		var el map[string]any
		if decodeNumbers(raw, &el) != nil || el == nil {
			return nil, nil, false // fromElements skips it: the groups would not line up
		}
		d := elementDepth(el)
		if len(groups) == 0 || d <= head {
			groups = append(groups, nil)
			head = d
		}
		groups[len(groups)-1] = append(groups[len(groups)-1], raw)
	}
	if json.Unmarshal(readBody(content), &read) != nil || len(read) != len(groups) { // body-ok: readBody's own output
		return nil, nil, false
	}
	for i, g := range groups {
		if groups[i], ok = rebase(g); !ok {
			return nil, nil, false
		}
	}
	return groups, read, true
}

// rebase moves a group whose head is indented (a block at the top of a page
// that the editor indented) to the top level. Indent is relative to the
// element before it: kept as stored, such a group would become a child of a
// block a write puts in front of it. Every other group comes back unchanged.
func rebase(g []json.RawMessage) ([]json.RawMessage, bool) {
	var head map[string]any
	if decodeNumbers(g[0], &head) != nil {
		return nil, false
	}
	shift := elementDepth(head)
	if shift == 0 {
		return g, true
	}
	out := make([]json.RawMessage, len(g))
	for i, raw := range g {
		var el map[string]any
		if decodeNumbers(raw, &el) != nil {
			return nil, false
		}
		if n := numProp(el, "indent", 0) - shift; n > 0 {
			el["indent"] = n
		} else {
			delete(el, "indent")
		}
		b, err := json.Marshal(el)
		if err != nil {
			return nil, false
		}
		out[i] = b
	}
	return out, true
}

// elementIDs collects the ids in a group of elements, at any depth (a
// column's blocks, a table's cells).
func elementIDs(g []json.RawMessage) map[string]bool {
	ids := map[string]bool{}
	var walk func(v any)
	walk = func(v any) {
		switch t := v.(type) {
		case map[string]any:
			if id, ok := t["id"].(string); ok && id != "" {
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
	for _, raw := range g {
		var v any
		if json.Unmarshal(raw, &v) == nil {
			walk(v)
		}
	}
	return ids
}

// canonJSON is a block's JSON with its keys in one order and numbers as
// written, so a block the writer decoded and encoded again compares equal to
// the one readBody gave.
func canonJSON(raw []byte) string {
	var v any
	if decodeNumbers(raw, &v) != nil {
		return string(raw)
	}
	out, err := json.Marshal(v)
	if err != nil {
		return string(raw)
	}
	return string(out)
}

// keepRefusedShapeCopy keeps what an editor of the other version typed, when
// its save is refused for its shape, as one revision: the newest revision if
// that is already such a copy (replaced), else a new one. An open tab of the
// old editor saves after every change; as keepRefusedCopy does, a copy each
// time would push the page's real history out of the revisions kept.
func (s *Server) keepRefusedShapeCopy(pageID string, u *user, content string) {
	if bodyShape([]byte(content)) == bodyEmpty {
		return
	}
	// Only a revision written since the run finished can be such a copy: the
	// revisions from before it are in BlockNote's shape too, and real history.
	converted := s.setting(blockFormatAtKey, "")
	var revID, newest, created string
	s.db.QueryRow(`SELECT id, content, created_at FROM page_revisions WHERE page_id = ? ORDER BY created_at DESC LIMIT 1`, pageID).Scan(&revID, &newest, &created)
	if revID != "" && converted != "" && created > converted && !s.bodyFitsInstance([]byte(newest)) {
		s.db.Exec(`UPDATE page_revisions SET content = ?, created_at = ?, author_id = ?, author_name = ? WHERE id = ?`,
			content, now(), u.ID, u.Name, revID)
		return
	}
	s.keepRefusedCopy(pageID, u, content)
}

// storeBodyString is storeBody for callers that hold the body as text.
func (s *Server) storeBodyString(content string) string {
	return string(s.storeBody([]byte(content)))
}

// ---- the mapping ----

// Fields of an element that are the mapping's own: never copied into a
// BlockNote block's props, and a BlockNote prop with one of these names cannot
// be carried as a field (the block is kept whole instead).
var plateStructural = map[string]bool{
	"id": true, "type": true, "children": true, "indent": true, "listStyleType": true,
}

// BlockNote types with no inline content (`content` absent), and the type
// each has in the new shape. A void element still has one empty text child,
// which the editor needs.
var bnVoidTypes = map[string]string{
	"image": "img", "video": "video", "audio": "audio", "file": "file",
	"divider": "hr", "toc": "toc", "subpages": "subpages", "bookmark": "bookmark",
	"database": "database", "mermaid": "mermaid",
}

// BlockNote types with inline content, and their type in the new shape.
// Headings and list items are mapped apart (below).
var bnTextTypes = map[string]string{
	"paragraph": "p", "quote": "blockquote", "toggleListItem": "toggle", "callout": "callout",
}

// The list item types and the listStyleType each becomes. A list item is a
// paragraph with a list style in the new editor; its nesting starts at 1.
var bnListStyles = map[string]string{
	"bulletListItem": "disc", "numberedListItem": "decimal", "checkListItem": "todo",
}

var (
	plateVoidTypes = invert(bnVoidTypes)
	plateTextTypes = invert(bnTextTypes)
	plateListTypes = invert(bnListStyles)
)

func invert(m map[string]string) map[string]string {
	out := make(map[string]string, len(m))
	for k, v := range m {
		out[v] = k
	}
	return out
}

// convertNote is one line of a conversion report: something the converter
// could not map and kept whole, or changed (a repeated id).
type convertNote struct {
	BlockID string `json:"blockId"`
	Type    string `json:"type"`
	Reason  string `json:"reason"`
}

type plateConverter struct {
	notes []convertNote
	seen  map[string]bool
}

func (c *plateConverter) note(id, typ, reason string) {
	c.notes = append(c.notes, convertNote{id, typ, reason})
}

func decodeNumbers(raw []byte, v any) error {
	d := json.NewDecoder(bytes.NewReader(raw))
	d.UseNumber()
	return d.Decode(v)
}

// toPlate converts a BlockNote body to the new shape and reports what it kept
// whole or changed. An empty body becomes an empty new-shape body.
func toPlate(content []byte) ([]byte, []convertNote, error) {
	var blocks []any
	if k := bodyShape(content); k == bodyEmpty {
		blocks = []any{}
	} else if k != bodyBlockNote {
		return nil, nil, fmt.Errorf("not a BlockNote body")
	} else if err := decodeNumbers(content, &blocks); err != nil {
		return nil, nil, err
	}
	c := &plateConverter{seen: map[string]bool{}}
	els := c.blocks(blocks, 0)
	out, err := json.Marshal(plateDoc{plateFormat, els})
	return out, c.notes, err
}

// blocks flattens a BlockNote block list: each block, then its children one
// level deeper, in document order (data-model.md, Nesting).
func (c *plateConverter) blocks(list []any, depth int) []any {
	out := []any{}
	for _, raw := range list {
		b, ok := raw.(map[string]any)
		if !ok {
			continue // not a block: BlockNote never writes one, and no reader reads one
		}
		out = append(out, c.block(b, depth)...)
	}
	return out
}

// block converts one BlockNote block and returns it followed by its children.
func (c *plateConverter) block(b map[string]any, depth int) []any {
	id, _ := b["id"].(string)
	if id == "" {
		// A block made by the server (from an agent's Markdown) has none;
		// BlockNote's editor gave it one on load, the new editor needs it
		// stored, as comments and links point at it.
		id = newID()
	}
	if id != "" {
		if c.seen[id] {
			// The same id twice (an old paste). Comments and links point at the
			// first; this one gets an id of its own.
			fresh := newID()
			c.note(id, str(b["type"]), "repeated id, renumbered to "+fresh)
			id = fresh
		}
		c.seen[id] = true
	}
	typ := str(b["type"])
	props, _ := b["props"].(map[string]any)
	children, _ := b["children"].([]any)
	content, hasContent := b["content"]

	keep := func(reason string) []any {
		c.note(id, typ, reason)
		kept := cloneMap(b)
		kept["id"] = id
		el := map[string]any{"type": "bn_block", "id": id, "bn": kept, "children": emptyText()}
		setIndent(el, depth, false)
		return []any{el}
	}
	if typ == "plate_unknown" {
		// An element of the new editor the server does not know, which
		// fromElement wrapped: given back as it was.
		if el, ok := props["plate"].(map[string]any); ok {
			return append([]any{el}, c.blocks(children, depth+1)...)
		}
	}
	for k := range props {
		// A list item may carry the list style the editor gave it, when it is
		// none of the three BlockNote has (fromElement): it is the field itself.
		if plateStructural[k] && !(k == "listStyleType" && bnListStyles[typ] != "") {
			return keep("prop " + strconv.Quote(k) + " has a name the new shape uses itself")
		}
	}
	for k := range b {
		switch k {
		case "id", "type", "props", "content", "children":
		default:
			return keep("unknown key " + strconv.Quote(k))
		}
	}

	el := map[string]any{"id": id}
	for k, v := range props {
		el[k] = v
	}

	switch {
	case typ == "columns":
		if hasContent {
			return keep("columns block with content")
		}
		el["type"] = "column_group"
		cols := []any{}
		for _, raw := range children {
			first, ok := raw.(map[string]any)
			if !ok {
				continue
			}
			// A column is its first block, holding the rest of the column as its
			// children (export.go, renderColumnsMarkdown); in the new shape the
			// column holds them all, side by side.
			head := cloneMap(first)
			rest, _ := head["children"].([]any)
			head["children"] = []any{}
			inner := append(c.block(head, 0), c.blocks(rest, 0)...)
			cols = append(cols, map[string]any{"type": "column", "children": inner})
		}
		if len(cols) == 0 {
			return keep("columns block without columns")
		}
		el["children"] = cols
		setIndent(el, depth, false)
		return []any{el}
	case typ == "table":
		tc, ok := content.(map[string]any)
		if !ok || str(tc["type"]) != "tableContent" {
			return keep("table without table content")
		}
		rows, err := c.tableRows(tc)
		if err != "" {
			return keep(err)
		}
		for k, v := range tc {
			if k == "type" || k == "rows" {
				continue
			}
			if _, clash := el[k]; clash || plateStructural[k] {
				return keep("table field " + strconv.Quote(k) + " clashes with a prop")
			}
			el[k] = v
		}
		el["type"] = "table"
		el["children"] = rows
	case bnVoidTypes[typ] != "":
		if hasContent {
			return keep("content on a block that has none")
		}
		el["type"] = bnVoidTypes[typ]
		el["children"] = emptyText()
	case typ == "heading":
		level := numProp(props, "level", 1)
		if level < 1 || level > 6 {
			return keep("heading level " + strconv.Itoa(level))
		}
		el["type"] = "h" + strconv.Itoa(level)
		leaves, err := c.inline(content, hasContent)
		if err != "" {
			return keep(err)
		}
		el["children"] = leaves
	case bnListStyles[typ] != "":
		el["type"] = "p"
		if style := str(props["listStyleType"]); style == "" {
			el["listStyleType"] = bnListStyles[typ]
		}
		leaves, err := c.inline(content, hasContent)
		if err != "" {
			return keep(err)
		}
		el["children"] = leaves
	case typ == "codeBlock":
		el["type"] = "code_block"
		text, err := plainText(content, hasContent)
		if err != "" {
			return keep(err)
		}
		lines := []any{}
		for _, l := range strings.Split(text, "\n") {
			lines = append(lines, map[string]any{"type": "code_line", "children": []any{map[string]any{"text": l}}})
		}
		el["children"] = lines
	case bnTextTypes[typ] != "":
		el["type"] = bnTextTypes[typ]
		leaves, err := c.inline(content, hasContent)
		if err != "" {
			return keep(err)
		}
		el["children"] = leaves
	default:
		// Kept whole with its children inside it: the editor shows it as one
		// block it cannot edit, and it comes back exactly as it was.
		return keep("type the new editor does not have")
	}
	setIndent(el, depth, bnListStyles[typ] != "")
	return append([]any{el}, c.blocks(children, depth+1)...)
}

// setIndent writes the nesting depth the way the new editor reads it: a list
// item's starts at 1, anything else's at 0, which is left out.
func setIndent(el map[string]any, depth int, list bool) {
	n := depth
	if list {
		n++
	}
	if n > 0 {
		el["indent"] = n
	}
}

// tableRows converts tableContent's rows. A cell is either an inline array or
// a tableCell object with props; the object form is marked so it comes back
// as one.
func (c *plateConverter) tableRows(tc map[string]any) ([]any, string) {
	rows, _ := tc["rows"].([]any)
	out := []any{}
	for _, r := range rows {
		row, ok := r.(map[string]any)
		if !ok || len(row) != 1 {
			return nil, "table row with keys other than cells"
		}
		cells, _ := row["cells"].([]any)
		tds := []any{}
		for _, cell := range cells {
			td := map[string]any{"type": "td"}
			var content any = cell
			if obj, ok := cell.(map[string]any); ok {
				if str(obj["type"]) != "tableCell" {
					return nil, "table cell of type " + strconv.Quote(str(obj["type"]))
				}
				for k := range obj {
					if k != "type" && k != "props" && k != "content" {
						return nil, "table cell with key " + strconv.Quote(k)
					}
				}
				props, _ := obj["props"].(map[string]any)
				for k, v := range props {
					if plateStructural[k] || k == "tableCell" {
						return nil, "table cell prop " + strconv.Quote(k)
					}
					td[k] = v
				}
				td["tableCell"] = true
				content = obj["content"]
			}
			leaves, err := c.inline(content, true)
			if err != "" {
				return nil, err
			}
			td["children"] = []any{map[string]any{"type": "p", "children": leaves}}
			tds = append(tds, td)
		}
		out = append(out, map[string]any{"type": "tr", "children": tds})
	}
	if len(out) == 0 {
		return nil, "table without rows"
	}
	return out, ""
}

// inline converts BlockNote inline content to text leaves and inline
// elements. Absent or empty content is one empty leaf.
func (c *plateConverter) inline(content any, has bool) ([]any, string) {
	if !has || content == nil {
		return emptyText(), ""
	}
	items, ok := content.([]any)
	if !ok {
		return nil, "inline content that is not a list"
	}
	out := []any{}
	for _, raw := range items {
		it, ok := raw.(map[string]any)
		if !ok {
			return nil, "inline item that is not an object"
		}
		switch str(it["type"]) {
		case "text":
			leaf, ok := leafFromText(it)
			if !ok {
				out = append(out, c.keepInline(it))
				continue
			}
			out = append(out, leaf)
		case "link":
			if !onlyKeys(it, "type", "href", "content") {
				out = append(out, c.keepInline(it))
				continue
			}
			inner, _ := it["content"].([]any)
			leaves := []any{}
			okAll := true
			for _, in := range inner {
				t, ok := in.(map[string]any)
				if !ok || str(t["type"]) != "text" {
					okAll = false
					break
				}
				leaf, ok := leafFromText(t)
				if !ok {
					okAll = false
					break
				}
				leaves = append(leaves, leaf)
			}
			if !okAll {
				out = append(out, c.keepInline(it))
				continue
			}
			if len(leaves) == 0 {
				leaves = emptyText()
			}
			out = append(out, map[string]any{"type": "a", "url": it["href"], "children": leaves})
		case "plate_inline":
			props, _ := it["props"].(map[string]any)
			if el, ok := props["plate"].(map[string]any); ok {
				out = append(out, el)
				continue
			}
			out = append(out, c.keepInline(it))
		case "pageLink":
			props, _ := it["props"].(map[string]any)
			_, hasContent := it["content"]
			clash := false
			for k := range props {
				if plateStructural[k] {
					clash = true
				}
			}
			if hasContent || clash || !onlyKeys(it, "type", "props") {
				out = append(out, c.keepInline(it))
				continue
			}
			el := map[string]any{"type": "page_link", "children": emptyText()}
			for k, v := range props {
				el[k] = v
			}
			out = append(out, el)
		default:
			out = append(out, c.keepInline(it))
		}
	}
	if len(out) == 0 {
		return emptyText(), ""
	}
	return out, ""
}

func (c *plateConverter) keepInline(it map[string]any) any {
	c.note("", "inline "+str(it["type"]), "inline item the new editor does not have, kept whole")
	return map[string]any{"type": "bn_inline", "bn": it, "children": emptyText()}
}

// leafFromText turns {"type":"text","text":…,"styles":{…}} into a leaf whose
// marks are the styles under their own names.
func leafFromText(it map[string]any) (map[string]any, bool) {
	if !onlyKeys(it, "type", "text", "styles") {
		return nil, false
	}
	text, ok := it["text"].(string)
	if !ok {
		return nil, false
	}
	leaf := map[string]any{"text": text}
	if styles, ok := it["styles"].(map[string]any); ok {
		for k, v := range styles {
			if k == "text" || k == "type" || k == "children" {
				return nil, false
			}
			leaf[k] = v
		}
	} else if it["styles"] != nil {
		return nil, false
	}
	return leaf, true
}

// plainText joins a code block's text items; any styled or non-text item is
// left to be kept whole.
func plainText(content any, has bool) (string, string) {
	if !has || content == nil {
		return "", ""
	}
	items, ok := content.([]any)
	if !ok {
		return "", "code content that is not a list"
	}
	var b strings.Builder
	for _, raw := range items {
		it, ok := raw.(map[string]any)
		if !ok || str(it["type"]) != "text" || !onlyKeys(it, "type", "text", "styles") {
			return "", "code content that is not plain text"
		}
		if st, _ := it["styles"].(map[string]any); len(st) > 0 {
			return "", "styled text in a code block"
		}
		t, _ := it["text"].(string)
		b.WriteString(t)
	}
	return b.String(), ""
}

// fromPlate maps a new-shape body back to the BlockNote array the readers walk.
func fromPlate(content []byte) ([]byte, error) {
	var body struct {
		Blocks []any `json:"blocks"`
	}
	if err := decodeNumbers(content, &body); err != nil {
		return nil, err
	}
	blocks := fromElements(body.Blocks)
	return json.Marshal(blocks)
}

// fromElements rebuilds BlockNote's tree from a flat list of elements: an
// element one level deeper than the one before it is that one's child.
func fromElements(els []any) []any {
	type frame struct {
		depth int
		block map[string]any
	}
	top := []any{}
	var stack []frame
	for _, raw := range els {
		el, ok := raw.(map[string]any)
		if !ok {
			continue
		}
		b := fromElement(el)
		depth := elementDepth(el)
		for len(stack) > 0 && stack[len(stack)-1].depth >= depth {
			stack = stack[:len(stack)-1]
		}
		if len(stack) == 0 {
			top = append(top, b)
		} else {
			parent := stack[len(stack)-1].block
			kids, _ := parent["children"].([]any)
			parent["children"] = append(kids, b)
		}
		stack = append(stack, frame{depth, b})
	}
	return top
}

func elementDepth(el map[string]any) int {
	n := numProp(el, "indent", 0)
	if el["type"] == "p" && str(el["listStyleType"]) != "" {
		n-- // any list style, the editor's own too: a list's nesting starts at 1
	}
	if n < 0 {
		n = 0
	}
	return n
}

// fromElement maps one element back to a BlockNote block (without the
// children that follow it, which fromElements attaches).
func fromElement(el map[string]any) map[string]any {
	typ := str(el["type"])
	if typ == "bn_block" {
		if kept, ok := el["bn"].(map[string]any); ok {
			out := cloneMap(kept)
			if _, ok := out["children"]; !ok {
				out["children"] = []any{}
			}
			return out
		}
	}
	props := map[string]any{}
	for k, v := range el {
		if !plateStructural[k] {
			props[k] = v
		}
	}
	b := map[string]any{"id": el["id"], "props": props, "children": []any{}}
	kids, _ := el["children"].([]any)
	switch {
	case typ == "column_group":
		b["type"] = "columns"
		cols := []any{}
		for _, raw := range kids {
			col, _ := raw.(map[string]any)
			inner, _ := col["children"].([]any)
			tree := fromElements(inner)
			if len(tree) == 0 {
				continue
			}
			head, _ := tree[0].(map[string]any)
			rest, _ := head["children"].([]any)
			head["children"] = append(rest, tree[1:]...)
			cols = append(cols, head)
		}
		b["children"] = cols
	case typ == "table":
		b["type"] = "table"
		tc := map[string]any{"type": "tableContent"}
		for _, k := range []string{"columnWidths", "headerRows", "headerCols"} {
			if v, ok := props[k]; ok {
				tc[k] = v
				delete(props, k)
			}
		}
		rows := []any{}
		for _, raw := range kids {
			tr, _ := raw.(map[string]any)
			cells := []any{}
			tds, _ := tr["children"].([]any)
			for _, rawTD := range tds {
				td, _ := rawTD.(map[string]any)
				var inline []any
				paras, _ := td["children"].([]any)
				for _, rp := range paras {
					p, _ := rp.(map[string]any)
					leaves, _ := p["children"].([]any)
					inline = append(inline, toInline(leaves)...)
				}
				if inline == nil {
					inline = []any{}
				}
				if td["tableCell"] == true {
					cp := map[string]any{}
					for k, v := range td {
						if k != "type" && k != "children" && k != "tableCell" {
							cp[k] = v
						}
					}
					cells = append(cells, map[string]any{"type": "tableCell", "props": cp, "content": inline})
				} else {
					cells = append(cells, inline)
				}
			}
			rows = append(rows, map[string]any{"cells": cells})
		}
		tc["rows"] = rows
		b["content"] = tc
	case plateVoidTypes[typ] != "":
		b["type"] = plateVoidTypes[typ]
	case len(typ) == 2 && typ[0] == 'h' && typ[1] >= '1' && typ[1] <= '6':
		b["type"] = "heading"
		props["level"] = json.Number(typ[1:])
		b["content"] = toInline(kids)
	case typ == "p" && str(el["listStyleType"]) != "":
		style := str(el["listStyleType"])
		if b["type"] = plateListTypes[style]; b["type"] == "" {
			// A style BlockNote has no type for (lower-alpha, circle…): a
			// bullet to the readers, and the style kept for the way back.
			b["type"] = "bulletListItem"
			props["listStyleType"] = style
		}
		b["content"] = toInline(kids)
	case typ == "code_block":
		b["type"] = "codeBlock"
		var lines []string
		for _, raw := range kids {
			line, _ := raw.(map[string]any)
			leaves, _ := line["children"].([]any)
			var sb strings.Builder
			for _, l := range leaves {
				if m, ok := l.(map[string]any); ok {
					t, _ := m["text"].(string)
					sb.WriteString(t)
				}
			}
			lines = append(lines, sb.String())
		}
		text := strings.Join(lines, "\n")
		if text == "" {
			b["content"] = []any{}
		} else {
			b["content"] = []any{map[string]any{"type": "text", "text": text, "styles": map[string]any{}}}
		}
	case plateTextTypes[typ] != "":
		b["type"] = plateTextTypes[typ]
		b["content"] = toInline(kids)
	default:
		// An element of the new editor the server does not know: kept whole,
		// so a write through the server gives it back (toPlate, below).
		return map[string]any{"id": el["id"], "type": "plate_unknown", "props": map[string]any{"plate": el}, "children": []any{}}
	}
	return b
}

// toInline maps leaves and inline elements back to BlockNote inline content.
// A lone empty leaf, which the editor needs and BlockNote does not have, is
// no content.
func toInline(kids []any) []any {
	out := []any{}
	for _, raw := range kids {
		m, ok := raw.(map[string]any)
		if !ok {
			continue
		}
		switch str(m["type"]) {
		case "":
			text, _ := m["text"].(string)
			styles := map[string]any{}
			for k, v := range m {
				if k != "text" {
					styles[k] = v
				}
			}
			if text == "" && len(styles) == 0 && len(kids) == 1 {
				continue
			}
			out = append(out, map[string]any{"type": "text", "text": text, "styles": styles})
		case "a":
			inner, _ := m["children"].([]any)
			out = append(out, map[string]any{"type": "link", "href": m["url"], "content": toInline(inner)})
		case "page_link":
			props := map[string]any{}
			for k, v := range m {
				if k != "type" && k != "children" {
					props[k] = v
				}
			}
			out = append(out, map[string]any{"type": "pageLink", "props": props})
		case "bn_inline":
			if kept, ok := m["bn"].(map[string]any); ok {
				out = append(out, kept)
			}
		default:
			// An inline element of the new editor the server does not know (a
			// mention, a date): kept whole, so a write through the server
			// gives it back (inline, above).
			out = append(out, map[string]any{"type": "plate_inline", "props": map[string]any{"plate": m}})
		}
	}
	return out
}

func emptyText() []any { return []any{map[string]any{"text": ""}} }

func str(v any) string {
	s, _ := v.(string)
	return s
}

func onlyKeys(m map[string]any, keys ...string) bool {
	for k := range m {
		ok := false
		for _, want := range keys {
			if k == want {
				ok = true
				break
			}
		}
		if !ok {
			return false
		}
	}
	return true
}

func cloneMap(m map[string]any) map[string]any {
	out := make(map[string]any, len(m))
	for k, v := range m {
		out[k] = v
	}
	return out
}

// sortedNotes orders a report for printing: by reason, then block.
func sortedNotes(n []convertNote) []convertNote {
	out := append([]convertNote(nil), n...)
	sort.SliceStable(out, func(i, j int) bool {
		if out[i].Reason != out[j].Reason {
			return out[i].Reason < out[j].Reason
		}
		return out[i].BlockID < out[j].BlockID
	})
	return out
}

// numProp reads a whole number from a map decoded with UseNumber (or not).
func numProp(m map[string]any, key string, fallback int) int {
	switch v := m[key].(type) {
	case json.Number:
		if n, err := v.Int64(); err == nil {
			return int(n)
		}
		if f, err := v.Float64(); err == nil {
			return int(f)
		}
	case float64:
		return int(v)
	case int:
		return v
	}
	return fallback
}
