package server

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
)

// Find-and-replace edits (#13, specs/003-find-replace-edits).
//
// An agent fixing one sentence used to have two choices: rewrite the whole body
// (write_content mode replace), retyping everything it did not mean to change,
// or not fix it. An edit names the passage as the agent read it and the
// passage it should become, and only that changes.
//
// The quote is matched against the page's Markdown — the text get_page returns,
// from the same renderer (renderBlocksMarked) — because that is what the agent
// saw. Only the top-level blocks the match touches are converted back from
// Markdown; every other block keeps its stored JSON byte for byte. Converting
// the whole page would lose what Markdown cannot carry (block ids, which
// comments hang on; colours; column layouts) on every one-word fix.
//
// Anything the server would have to guess is refused, with nothing written: a
// quote that matches twice, or not at all; an edit that touches a block
// Markdown cannot carry; an edit that would silently drop a page mention.
// A find-and-replace that guesses is worse than a full rewrite.
//
// REST (POST /api/pages/{id}/edits) and MCP (write_content mode edit) both call
// editPageContent. The gates stay where every write keeps them: canWriteReq and
// the read-scope refusal in auth for REST, mcpCall's write gates for MCP.

const maxEditsPerRequest = 100

// editBeforeWrite, when set, runs between an edit's read and its write. Tests
// use it to land a concurrent write in exactly that gap; nothing else sets it.
var editBeforeWrite func(pageID string)

type pageEdit struct {
	Old string `json:"old"`
	New string `json:"new"`
	All bool   `json:"all"`
}

type editRequest struct {
	Edits         []pageEdit `json:"edits"`
	AllowRemovals bool       `json:"allowRemovals"`
}

// editError is a refusal. Nothing has been written when one comes back.
type editError struct {
	status  int
	code    string
	msg     string
	edit    int // 0-based index of the failing edit, -1 for the request as a whole
	matches int
	removed []string
	block   string
}

func (e *editError) Error() string { return e.msg }

func (e *editError) data() map[string]any {
	d := map[string]any{}
	if e.edit >= 0 {
		d["edit"] = e.edit
	}
	switch e.code {
	case "edit_no_match", "edit_ambiguous":
		d["matches"] = e.matches
	case "edit_removes_link":
		d["removed"] = e.removed
	case "edit_unsupported_block":
		d["blockType"] = e.block
	}
	return d
}

// quoteForMessage keeps refusals short: an answer that echoes a long quote
// back would carry page text out in an error, unwrapped.
func quoteForMessage(s string) string {
	r := []rune(s)
	if len(r) > 80 {
		return string(r[:80]) + "…"
	}
	return s
}

// editPageContent applies the edits in order, each to the result of the one
// before, and writes them all or none. It returns the number of replacements
// per edit.
func (s *Server) editPageContent(u *user, pageID string, req editRequest) ([]int, error) {
	if len(req.Edits) == 0 {
		return nil, &editError{status: 400, code: "edit_empty", edit: -1, msg: "no edits given: pass at least one {old, new}"}
	}
	if len(req.Edits) > maxEditsPerRequest {
		return nil, &editError{status: 400, code: "edit_too_many", edit: -1,
			msg: fmt.Sprintf("too many edits: %d in one request, at most %d", len(req.Edits), maxEditsPerRequest)}
	}
	for i, e := range req.Edits {
		if e.Old == "" {
			return nil, &editError{status: 400, code: "edit_empty_quote", edit: i,
				msg: fmt.Sprintf("edit %d has an empty quote: name the text to replace", i+1)}
		}
	}

	var content, updatedAt string
	var gen int64
	var trashed sql.NullString
	err := s.db.QueryRow(`SELECT content, updated_at, doc_gen, trashed_at FROM pages WHERE id = ?`, pageID).
		Scan(&content, &updatedAt, &gen, &trashed)
	if err == sql.ErrNoRows {
		return nil, &editError{status: 404, code: "", edit: -1, msg: "page not found"}
	}
	if err != nil {
		return nil, err
	}
	if trashed.Valid {
		return nil, &editError{status: 409, code: "", edit: -1, msg: "page is in the trash"}
	}

	var blocks []json.RawMessage
	if strings.TrimSpace(content) != "" {
		if err := json.Unmarshal([]byte(readBodyString(content)), &blocks); err != nil {
			return nil, fmt.Errorf("page content is not a block list: %w", err)
		}
	}

	counts := make([]int, len(req.Edits))
	for i, e := range req.Edits {
		next, n, err := applyEdit(blocks, e, i, req.AllowRemovals)
		if err != nil {
			s.nameRemovals(u, err)
			return nil, err
		}
		blocks, counts[i] = next, n
	}
	if editBeforeWrite != nil {
		editBeforeWrite(pageID)
	}

	// The state before the edit goes into the history, whatever the throttle
	// says — two edits a minute apart must not leave the one between them in no
	// revision.
	s.snapshotRevisionNow(pageID, authorOf(u))

	// Written only if nothing else wrote in between: the generation catches an
	// outside write, updated_at an editor's autosave. A quote applied to text
	// the caller never read is the guess this feature exists to avoid.
	stored := string(s.storeEdited([]byte(content), []byte(joinBlocks(blocks))))
	res, err := s.db.Exec(`UPDATE pages SET content = ?, updated_at = ?, `+bumpDocGen+`
		WHERE id = ? AND doc_gen = ? AND updated_at = ? AND trashed_at IS NULL`,
		stored, now(), pageID, gen, updatedAt)
	if err != nil {
		return nil, err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return nil, &editError{status: 409, code: "edit_stale", edit: -1,
			msg: "the page changed while the edit was being applied: read it again and resend the edit"}
	}
	// To the open editors as a live change (outsideWrite, spec 030): the
	// person typing elsewhere on the page is no longer reloaded by an
	// agent's one-word fix, which spec 003 (FR-008) left for #26.
	// The guard above makes the pair exact: the body replaced is the one read
	// at gen, and the write made gen+1. Both as stored, in the instance's
	// shape: the after was the BlockNote array the edits were applied to,
	// which a converted instance's editor cannot apply, so every
	// find-and-replace there reset the page under the person typing (found
	// by spec 033's T068).
	s.outsideWrite(pageID, outsideChange{gen: gen + 1, before: content, after: stored})
	s.reindexPage(pageID)
	s.pagesChanged()
	s.fireWebhook("page.updated", pageID)
	return counts, nil
}

// nameRemovals puts titles into a removal refusal, for the pages the caller may
// read; the rest stay bare ids. applyEdit has no database, so this happens here.
func (s *Server) nameRemovals(u *user, err error) {
	ee, ok := err.(*editError)
	if !ok || ee.code != "edit_removes_link" {
		return
	}
	names := make([]string, len(ee.removed))
	for i, ref := range ee.removed {
		names[i] = ref
		id := strings.TrimPrefix(ref, "/p/")
		var title string
		if s.canRead(u.ID, id) && s.credentialMayEnter(u, s.pageWorkspace(id)) &&
			s.db.QueryRow(`SELECT title FROM pages WHERE id = ?`, id).Scan(&title) == nil && title != "" {
			names[i] = fmt.Sprintf("%q (%s)", title, ref)
		}
	}
	ee.msg = fmt.Sprintf("edit %d would remove a link to %s. If that is intended, resend with allow_removals", ee.edit+1, strings.Join(names, ", "))
}

// joinBlocks writes the block list without re-encoding the blocks: untouched
// blocks go out exactly as they were stored. json.Marshal of RawMessages would
// compact them, which is a change to blocks nobody edited.
func joinBlocks(blocks []json.RawMessage) string {
	var b strings.Builder
	b.WriteByte('[')
	for i, raw := range blocks {
		if i > 0 {
			b.WriteByte(',')
		}
		b.Write(raw)
	}
	b.WriteByte(']')
	return b.String()
}

type blockSpan struct{ start, end int }

// renderWithSpans renders the blocks as get_page does and returns where each
// top-level block's text starts and ends.
func renderWithSpans(blocks []json.RawMessage) (string, []blockSpan, []mdBlock) {
	parsed := make([]mdBlock, len(blocks))
	for i, raw := range blocks {
		json.Unmarshal(raw, &parsed[i])
	}
	var b strings.Builder
	starts := make([]int, len(parsed))
	renderBlocksMarked(&b, parsed, 0, func(i int) { starts[i] = b.Len() })
	text := b.String()
	spans := make([]blockSpan, len(parsed))
	for i := range parsed {
		end := len(text)
		if i+1 < len(parsed) {
			end = starts[i+1]
		}
		spans[i] = blockSpan{starts[i], end}
	}
	return text, spans, parsed
}

// applyEdit applies one edit to the block list and returns the new list and
// the number of replacements.
func applyEdit(blocks []json.RawMessage, e pageEdit, idx int, allowRemovals bool) ([]json.RawMessage, int, error) {
	text, spans, parsed := renderWithSpans(blocks)

	var hits []int
	for from := 0; ; {
		k := strings.Index(text[from:], e.Old)
		if k < 0 {
			break
		}
		hits = append(hits, from+k)
		from += k + len(e.Old)
	}
	switch {
	case len(hits) == 0:
		return nil, 0, &editError{status: 422, code: "edit_no_match", edit: idx, matches: 0,
			msg: fmt.Sprintf("edit %d matched 0 times: %q is not on the page. Read the page again (get_page) and quote it exactly, including Markdown such as **bold**", idx+1, quoteForMessage(e.Old))}
	case len(hits) > 1 && !e.All:
		return nil, 0, &editError{status: 422, code: "edit_ambiguous", edit: idx, matches: len(hits),
			msg: fmt.Sprintf("edit %d matched %d times: quote more of the surrounding text so it matches once, or set all to replace every occurrence", idx+1, len(hits))}
	}

	// Each hit touches a run of top-level blocks. Hits whose runs overlap are
	// one region, converted back together.
	type region struct{ first, last int }
	var regions []region
	var regionHits [][]int
	for _, h := range hits {
		first, last := blocksOverlapping(spans, h, h+len(e.Old))
		if n := len(regions); n > 0 && first <= regions[n-1].last {
			if last > regions[n-1].last {
				regions[n-1].last = last
			}
			regionHits[n-1] = append(regionHits[n-1], h)
			continue
		}
		regions = append(regions, region{first, last})
		regionHits = append(regionHits, []int{h})
	}

	// What the agent was shown, counted over the whole page: a region alone
	// does not know that its list goes on from the block above it.
	shown := numbersOf(len(parsed), func(i int) (string, map[string]any) { return parsed[i].Type, parsed[i].Props })

	for _, rg := range regions {
		for i := rg.first; i <= rg.last; i++ {
			if why := notEditable(blocks[i], parsed[i]); why != "" {
				return nil, 0, &editError{status: 422, code: "edit_unsupported_block", edit: idx, block: parsed[i].Type,
					msg: fmt.Sprintf("edit %d touches a %s block, which Markdown cannot carry (%s): it would be changed in ways the edit does not ask for. Quote a passage outside it", idx+1, parsed[i].Type, why)}
			}
		}
	}

	// Last region first, so the block indices of the earlier ones stay valid.
	out := blocks
	for ri := len(regions) - 1; ri >= 0; ri-- {
		rg := regions[ri]
		start, end := spans[rg.first].start, spans[rg.last].end
		var nt strings.Builder
		pos := start
		for _, h := range regionHits[ri] {
			nt.WriteString(text[pos:h])
			nt.WriteString(e.New)
			pos = h + len(e.Old)
		}
		nt.WriteString(text[pos:end])

		replacement, err := convertRegion(nt.String(), blocks[rg.first:rg.last+1], shown[rg.first:rg.last+1])
		if err != nil {
			return nil, 0, err
		}
		if !allowRemovals {
			if removed := removedRefs(blocks[rg.first:rg.last+1], replacement); len(removed) > 0 {
				return nil, 0, &editError{status: 422, code: "edit_removes_link", edit: idx, removed: removed,
					msg: fmt.Sprintf("edit %d would remove a link to %s. If that is intended, resend with allow_removals", idx+1, strings.Join(removed, ", "))}
			}
		}
		next := make([]json.RawMessage, 0, len(out)-(rg.last-rg.first+1)+len(replacement))
		next = append(next, out[:rg.first]...)
		next = append(next, replacement...)
		next = append(next, out[rg.last+1:]...)
		out = next
	}
	return out, len(hits), nil
}

// blocksOverlapping returns the first and last top-level block whose text
// overlaps [a, b).
func blocksOverlapping(spans []blockSpan, a, b int) (int, int) {
	first, last := -1, -1
	for i, sp := range spans {
		if sp.end > a && sp.start < b {
			if first < 0 {
				first = i
			}
			last = i
		}
	}
	return first, last
}

// convertRegion turns the edited Markdown of a run of blocks back into blocks,
// handing the old blocks' ids to the new ones in order, so that an edit inside
// one paragraph keeps the paragraph — and the comments anchored to it. shown
// holds the number each old block had in the text (numbersOf).
func convertRegion(md string, old []json.RawMessage, shown []int) ([]json.RawMessage, error) {
	// Blocks that render to nothing (an empty paragraph between two quoted
	// ones) do not come back from the Markdown, so they take no id: otherwise
	// every id after one would land on the wrong block.
	var keep []json.RawMessage
	var keptNumber []int
	for i, raw := range old {
		var b mdBlock
		json.Unmarshal(raw, &b)
		var sb strings.Builder
		renderBlocks(&sb, []mdBlock{b}, 0)
		if sb.Len() > 0 {
			keep = append(keep, raw)
			keptNumber = append(keptNumber, shown[i])
		}
	}
	nb := mdToBlocks(md)
	written := writtenNumbers(len(nb), func(i int) (string, map[string]any) { return nb[i].Type, nb[i].Props })
	out := make([]json.RawMessage, 0, len(nb))
	for i, b := range nb {
		raw, err := json.Marshal(b)
		if err != nil {
			return nil, err
		}
		if i < len(keep) {
			raw = carryIDs(keep[i], raw, keptNumber[i], written[i])
		}
		out = append(out, raw)
	}
	return out, nil
}

// carryIDs copies the id of the old block, and of its children by position,
// onto the new one, and how it is numbered (carryNumbering).
func carryIDs(oldRaw, newRaw json.RawMessage, shown, written int) json.RawMessage {
	var o, n map[string]any
	if json.Unmarshal(oldRaw, &o) != nil || json.Unmarshal(newRaw, &n) != nil {
		return newRaw
	}
	carryIDsMap(o, n, shown, written)
	out, err := json.Marshal(n)
	if err != nil {
		return newRaw
	}
	return out
}

func carryIDsMap(o, n map[string]any, shown, written int) {
	if id, ok := o["id"].(string); ok && id != "" {
		n["id"] = id
	}
	carryCalloutLook(o, n)
	carryNumbering(o, n, shown, written)
	carryLayoutIDs(o, n)
	oc, _ := o["children"].([]any)
	nc, _ := n["children"].([]any)
	had, has := numbersOf(len(oc), storedBlock(oc)), writtenNumbers(len(nc), storedBlock(nc))
	for i := 0; i < len(oc) && i < len(nc); i++ {
		om, ok1 := oc[i].(map[string]any)
		nm, ok2 := nc[i].(map[string]any)
		if ok1 && ok2 {
			carryIDsMap(om, nm, had[i], has[i])
		}
	}
}

// carryLayoutIDs hands the ids the new editor keeps beside a table's or a
// columns block's props (blockshape.go, fromCell, fromElement) to the block
// an edit rebuilt from Markdown, by position, as carryIDsMap does for
// children, while the grid is the same: a row's, a cell's and its
// paragraph's, a column's. Without it an
// agent's fix of one word gave every row and cell of the table new ids
// (#1355). A plain cell keeps its cellType mark, so it comes back a td of the
// new editor and not one BlockNote marked.
func carryLayoutIDs(o, n map[string]any) {
	if o["type"] == "columns" && n["type"] == "columns" {
		oc, _ := o["children"].([]any)
		nc, _ := n["children"].([]any)
		if ids, ok := o["columnIds"].([]any); ok && len(oc) == len(nc) {
			n["columnIds"] = ids
		}
		return
	}
	if o["type"] != "table" || n["type"] != "table" {
		return
	}
	ot, _ := o["content"].(map[string]any)
	nt, _ := n["content"].(map[string]any)
	orows, _ := ot["rows"].([]any)
	nrows, _ := nt["rows"].([]any)
	// Only onto the same grid: an edit that adds or removes a row or a cell
	// would hand each id after it to its neighbour, and a comment on a cell
	// to another cell. A changed grid gets new ids where it changed (the
	// editor's), which is what a new row is.
	if len(orows) != len(nrows) {
		return
	}
	for i := range orows {
		or, _ := orows[i].(map[string]any)
		nr, _ := nrows[i].(map[string]any)
		oc, _ := or["cells"].([]any)
		nc, _ := nr["cells"].([]any)
		if len(oc) != len(nc) {
			return
		}
	}
	for i := 0; i < len(orows) && i < len(nrows); i++ {
		or, _ := orows[i].(map[string]any)
		nr, _ := nrows[i].(map[string]any)
		if or == nil || nr == nil {
			continue
		}
		if id, ok := or["id"]; ok {
			nr["id"] = id
		}
		ocells, _ := or["cells"].([]any)
		ncells, _ := nr["cells"].([]any)
		for j := 0; j < len(ocells) && j < len(ncells); j++ {
			oc, _ := ocells[j].(map[string]any)
			if oc == nil {
				continue // an inline array: no ids to carry
			}
			nc, ok := ncells[j].(map[string]any)
			if !ok {
				nc = map[string]any{"type": "tableCell", "content": ncells[j]}
				ncells[j] = nc
			}
			for _, k := range []string{"id", "blockId"} {
				if id, ok := oc[k]; ok {
					nc[k] = id
				}
			}
			if op, _ := oc["props"].(map[string]any); op["cellType"] == "td" {
				np, _ := nc["props"].(map[string]any)
				if np == nil {
					np = map[string]any{}
					nc["props"] = np
				}
				np["cellType"] = "td"
			}
		}
	}
}

// carryCalloutLook keeps a callout's icon and background through a Markdown
// edit. Markdown says only the alert, so a callout with an icon came back
// with the alert's emoji and no background when an agent fixed a word in it
// (review). While the alert is the one the old block exported as, the old
// symbol and background stay; a changed alert is a changed look, and the new
// block's stands.
func carryCalloutLook(o, n map[string]any) {
	if o["type"] != "callout" || n["type"] != "callout" {
		return
	}
	op, _ := o["props"].(map[string]any)
	np, _ := n["props"].(map[string]any)
	if op == nil || np == nil {
		return
	}
	oldAlert, _ := calloutAlert(op)
	newAlert, _ := calloutAlert(np)
	if oldAlert == newAlert {
		for _, k := range []string{"emoji", "tone"} {
			if v, ok := op[k]; ok {
				np[k] = v
			} else {
				delete(np, k)
			}
		}
	}
}

// Props Markdown carries, whatever their value.
var editableProps = map[string]bool{
	"level": true, "checked": true, "language": true, "code": true,
	"url": true, "name": true, "pageId": true, "label": true,
	// Carried since spec 006: a callout's emoji, a columns block's layout.
	"emoji": true, "count": true, "widths": true,
	// A callout's background (spec 033): its alert says it, and carryIDs
	// keeps the exact value while the alert stays the same.
	"tone": true,
	// How a numbered item is numbered (numberingProps): the Markdown shows the
	// number, and carryIDs keeps the fields. The new editor stores listStart on
	// every item after the first, so none of them could be edited.
	"start": true, "listStart": true, "listRestart": true, "listRestartPolite": true,
}

// Props whose value is the default: present on most blocks the editor stores,
// and lost harmlessly because the default is what a new block gets.
var defaultProps = map[string]string{
	"textColor": "default", "backgroundColor": "default", "textAlignment": "left",
	// A plain cell of the new editor that has ids (blockshape.go, fromCell);
	// carryIDs gives the edited table its ids and this mark back. A header
	// cell (th) is formatting Markdown does not carry.
	"cellType": "td",
}

// Inline styles Markdown carries.
var editableStyles = map[string]bool{
	"bold": true, "italic": true, "strike": true, "underline": true, "code": true,
}

// notEditable says why a block cannot go through Markdown and back unchanged,
// or "" when it can. Three tests, all needed: the block's formatting is all
// Markdown can say; rendering it, parsing that and rendering again gives the
// same text; and the parse gives back the same block types. The second alone
// lets a callout through (it renders as a quote and comes back as one).
func notEditable(raw json.RawMessage, blk mdBlock) string {
	switch blk.Type {
	// The table of contents and the sub-pages list have spellings since spec
	// 006 and round-trip like any block; the old paid-tier column types and
	// the embedded collection still do not.
	case "columnList", "column", "database":
		return "it is a layout or generated block"
	}
	var v any
	if json.Unmarshal(raw, &v) != nil {
		return "it could not be read"
	}
	if why := unsupportedFormatting(v); why != "" {
		return why
	}
	if blk.Type == "table" && cellHasLine(v) {
		// Written as <br> (renderTable), which reads back as text: the edit
		// would turn the line into those four characters.
		return "a cell holds a line break"
	}
	var b strings.Builder
	renderBlocks(&b, []mdBlock{blk}, 0)
	md := b.String()
	if md == "" {
		// An empty paragraph inside a quoted run. It has no text to keep, and
		// it goes the way the agent's quote went.
		return ""
	}
	back := mdToBlocks(md)
	raws := make([]mdBlock, len(back))
	for i, nb := range back {
		j, _ := json.Marshal(nb)
		json.Unmarshal(j, &raws[i])
	}
	var b2 strings.Builder
	renderBlocks(&b2, raws, 0)
	if b2.String() != md {
		return "its Markdown does not read back the same"
	}
	if len(raws) != 1 || !sameTypes(blk, raws[0]) {
		return "it reads back as a different kind of block"
	}
	return ""
}

// cellHasLine reports whether any text in a table's cells holds a line break.
func cellHasLine(v any) bool {
	b, _ := v.(map[string]any)
	tc, _ := b["content"].(map[string]any)
	rows, _ := tc["rows"].([]any)
	var walk func(any) bool
	walk = func(x any) bool {
		switch t := x.(type) {
		case map[string]any:
			if s, ok := t["text"].(string); ok && strings.Contains(s, "\n") {
				return true
			}
			for _, y := range t {
				if walk(y) {
					return true
				}
			}
		case []any:
			for _, y := range t {
				if walk(y) {
					return true
				}
			}
		}
		return false
	}
	return walk(rows)
}

func sameTypes(a, b mdBlock) bool {
	if a.Type != b.Type || len(a.Children) != len(b.Children) {
		return false
	}
	for i := range a.Children {
		if !sameTypes(a.Children[i], b.Children[i]) {
			return false
		}
	}
	return true
}

// unsupportedFormatting walks a block and names the first prop or style
// Markdown cannot carry ("" when there is none).
func unsupportedFormatting(v any) string {
	switch t := v.(type) {
	case map[string]any:
		if props, ok := t["props"].(map[string]any); ok {
			for k, val := range props {
				if editableProps[k] {
					continue
				}
				if d, ok := defaultProps[k]; ok && val == d {
					continue
				}
				if val == nil || val == false || val == "" {
					continue
				}
				return "it carries " + k
			}
		}
		if styles, ok := t["styles"].(map[string]any); ok {
			for k, val := range styles {
				if editableStyles[k] || val == false {
					continue
				}
				return "its text carries " + k
			}
		}
		for k, val := range t {
			if k == "props" || k == "styles" {
				continue
			}
			if why := unsupportedFormatting(val); why != "" {
				return why
			}
		}
	case []any:
		for _, val := range t {
			if why := unsupportedFormatting(val); why != "" {
				return why
			}
		}
	}
	return ""
}

// removedRefs lists the pages and databases the old blocks point to and the
// new ones no longer do.
func removedRefs(old, new []json.RawMessage) []string {
	have := map[string]bool{}
	for _, id := range blockRefs(new) {
		have[id] = true
	}
	var out []string
	seen := map[string]bool{}
	for _, id := range blockRefs(old) {
		if !have[id] && !seen[id] {
			seen[id] = true
			out = append(out, "/p/"+id)
		}
	}
	return out
}

func blockRefs(blocks []json.RawMessage) []string {
	ids := extractLinks([]byte(joinBlocks(blocks)))
	for _, raw := range blocks {
		var b mdBlock
		if json.Unmarshal(raw, &b) == nil && b.Type == "database" {
			if id := strProp(b.Props, "collectionId", ""); id != "" {
				ids = append(ids, id)
			}
		}
	}
	return ids
}

// handleEditPage is POST /api/pages/{id}/edits.
func (s *Server) handleEditPage(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if !s.canWriteReq(r, id) {
		httpError(w, 404, "page not found")
		return
	}
	var req editRequest
	if err := decodeJSON(w, r, &req); err != nil {
		httpError(w, 400, "invalid JSON")
		return
	}
	u := requestUser(r)
	counts, err := s.editPageContent(u, id, req)
	if err != nil {
		if ee, ok := err.(*editError); ok {
			if ee.code == "" {
				httpError(w, ee.status, ee.msg)
			} else {
				httpErrorData(w, ee.status, ee.code, ee.msg, ee.data())
			}
			return
		}
		httpError(w, 500, err.Error())
		return
	}
	actor := "human"
	if u.TokenScope != "" {
		actor = "agent"
	}
	s.audit(actor, u.ID, u.Name, "edit_content", id, s.pageWorkspace(id), editSummary(id, counts))
	writeJSON(w, map[string]any{"ok": true, "applied": counts})
}

// editSummary is the answer over MCP and the audit detail: counts, never text.
func editSummary(pageID string, counts []int) string {
	total := 0
	parts := make([]string, len(counts))
	for i, n := range counts {
		total += n
		parts[i] = fmt.Sprint(n)
	}
	noun := "edits"
	if len(counts) == 1 {
		noun = "edit"
	}
	return fmt.Sprintf("Applied %d %s to page %s: %d replacement(s) (%s per edit)", len(counts), noun, pageID, total, strings.Join(parts, ", "))
}
