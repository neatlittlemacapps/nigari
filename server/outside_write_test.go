package server

import (
	"context"
	"encoding/json"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
)

// Spec 030 (#26): an outside write reaches the open editors as a live change,
// applied by one of them, instead of closing them all with 4001. These tests
// drive the server side with fake editors (the relay never reads Yjs data, so
// any bytes do); web/tests/live-outside-edit.mjs drives the real editor.

// outsideRewrite is what every door does: replace the body and move doc_gen in
// one statement, then hand the write to outsideWrite with the pair it made.
func outsideRewrite(t *testing.T, s *Server, page, text string) {
	t.Helper()
	s.outsideWrite(page, outsideCommit(t, s, page, text))
}

// outsideCommit makes the write and returns its pair without delivering it,
// so a test can deliver writes in another order than they committed.
func outsideCommit(t *testing.T, s *Server, page, text string) outsideChange {
	t.Helper()
	after := `[{"type":"paragraph","content":[{"type":"text","text":"` + text + `"}]}]`
	ch, n, err := s.replaceOutside(page, `UPDATE pages SET content = ?, `+bumpDocGen+` WHERE id = ?`, after, page)
	if err != nil || n != 1 {
		t.Fatal(err, n)
	}
	return ch
}

// nextText reads the socket until a text frame with key arrives. closed is the
// close status if the socket closed first.
func nextText(t *testing.T, c *websocket.Conn, key string) (msg map[string]any, closed websocket.StatusCode) {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	for {
		typ, data, err := c.Read(ctx)
		if err != nil {
			return nil, websocket.CloseStatus(err)
		}
		if typ != websocket.MessageText {
			continue
		}
		var m map[string]any
		json.Unmarshal(data, &m)
		if _, ok := m[key]; ok {
			return m, -1
		}
	}
}

func say(t *testing.T, c *websocket.Conn, msg string) {
	t.Helper()
	if err := c.Write(context.Background(), websocket.MessageText, []byte(msg)); err != nil {
		t.Fatalf("send %s: %v", msg, err)
	}
}

func gensOf(s *Server, page string) (gen, base, live int64) { return s.docGens(page) }

// fastOutside shortens the applier's deadline for one test.
func fastOutside(t *testing.T) {
	old := outsideTimeout
	outsideTimeout = 300 * time.Millisecond
	t.Cleanup(func() { outsideTimeout = old })
}

// liveEditor opens an editor on a page that has a live document, the state in
// which an outside write can go live.
func liveEditor(t *testing.T) (*Server, *editorTab, *websocket.Conn) {
	t.Helper()
	s, tab, _ := newEditorTab(t)
	if code, _ := tab.patch("", "original"); code != 200 {
		t.Fatalf("seed write: HTTP %d", code)
	}
	c, _, err := tab.open("")
	if err != nil {
		t.Fatalf("editor did not sync: %v", err)
	}
	tab.typeInto(s, c)
	return s, tab, c
}

// The whole round: the editor is asked, applies, answers; everyone hears the
// new generation, live_gen moves, nobody is closed, and the live document
// is kept.
func TestOutsideWriteGoesToAnOpenEditorInsteadOfClosingIt(t *testing.T) {
	s, tab, c := liveEditor(t)
	gen0, _, _ := gensOf(s, tab.page)
	before := storedContent(s, tab.page)

	outsideRewrite(t, s, tab.page, "agent fix")
	msg, closed := nextText(t, c, "outside")
	if msg == nil {
		t.Fatalf("the open editor was closed (%d) instead of asked to apply the write", closed)
	}
	out := msg["outside"].(map[string]any)
	if g := int64(out["gen"].(float64)); g != gen0+1 {
		t.Fatalf("outside gen %d, want %d", g, gen0+1)
	}
	b, _ := json.Marshal(out["before"])
	a, _ := json.Marshal(out["after"])
	var want any
	json.Unmarshal([]byte(before), &want)
	wantB, _ := json.Marshal(want)
	if string(b) != string(wantB) || !strings.Contains(string(a), "agent fix") {
		t.Fatalf("before/after wrong:\nbefore %s\nafter  %s", b, a)
	}
	if _, _, live := gensOf(s, tab.page); live != gen0 {
		t.Fatalf("live_gen moved to %d before the editor answered", live)
	}
	if yjsRowCount(s, tab.page) == 0 {
		t.Fatal("the live document was thrown away")
	}

	// The applier's change arrives as an ordinary update, then its answer.
	tab.typeInto(s, c)
	say(t, c, `{"applied":`+strconv.FormatInt(gen0+1, 10)+`}`)
	note, closed := nextText(t, c, "gen")
	if note == nil {
		t.Fatalf("no {\"gen\"} after the answer (closed %d)", closed)
	}
	if g := int64(note["gen"].(float64)); g != gen0+1 {
		t.Fatalf("announced gen %d, want %d", g, gen0+1)
	}
	if gen, base, live := gensOf(s, tab.page); gen != gen0+1 || live != gen0+1 || base != gen0 {
		t.Fatalf("doc_gen, doc_base, live_gen = %d, %d, %d; want %d, %d, %d", gen, base, live, gen0+1, gen0, gen0+1)
	}
}

// Door 1 while the change is on its way: an autosave naming the previous
// generation is an editor that has not caught up. It is refused without a
// copy in the history; a number below doc_base is a replaced document and
// still gets the copy.
func TestAutosaveWhileCatchingUpIsRefusedWithoutACopy(t *testing.T) {
	s, tab, c := liveEditor(t)
	gen0, _, _ := gensOf(s, tab.page)
	outsideRewrite(t, s, tab.page, "agent fix")
	nextText(t, c, "outside")

	code, reason := tab.patch("?materialize=1&gen="+strconv.FormatInt(gen0, 10), "typed meanwhile")
	if code != 409 || reason != "doc_catching_up" {
		t.Fatalf("autosave while catching up: HTTP %d %q, want 409 doc_catching_up", code, reason)
	}
	if !strings.Contains(storedContent(s, tab.page), "agent fix") {
		t.Fatalf("the autosave overwrote the outside write: %s", storedContent(s, tab.page))
	}
	var kept int
	s.db.QueryRow(`SELECT COUNT(*) FROM page_revisions WHERE page_id = ? AND content LIKE '%typed meanwhile%'`, tab.page).Scan(&kept)
	if kept != 0 {
		t.Fatal("a catching-up autosave was kept as a replaced copy")
	}

	// Below doc_base: replaced, kept, as before spec 030.
	s.db.Exec(`UPDATE pages SET doc_base = doc_gen WHERE id = ?`, tab.page)
	if code, reason := tab.patch("?materialize=1&gen="+strconv.FormatInt(gen0, 10), "older still"); code != 409 || reason != "doc_replaced" {
		t.Fatalf("autosave below doc_base: HTTP %d %q, want doc_replaced", code, reason)
	}
	// A copy sent to be kept is never "catching up", whatever its number.
	s.db.Exec(`UPDATE pages SET doc_base = ? WHERE id = ?`, gen0, tab.page)
	if code, reason := tab.patch("?materialize=1&replaced=1&gen="+strconv.FormatInt(gen0, 10), "conflict copy"); code != 409 || reason != "doc_replaced" {
		t.Fatalf("a copy sent to be kept: HTTP %d %q, want doc_replaced", code, reason)
	}
}

// Door 2: a reconnect from the same live document, behind on outside writes,
// is let in and told the generation its replay contains; one from before the
// last reset is closed.
func TestReconnectBehindOnOutsideWritesIsLetIn(t *testing.T) {
	s, tab, c := liveEditor(t)
	gen0, _, _ := gensOf(s, tab.page)
	outsideRewrite(t, s, tab.page, "agent fix")
	nextText(t, c, "outside")

	_, hello, err := tab.open("?gen=" + strconv.FormatInt(gen0, 10))
	if err != nil {
		t.Fatalf("a reconnect on the same live document was refused: %v", err)
	}
	if g := genOf(t, hello); g != strconv.FormatInt(gen0, 10) {
		t.Fatalf("hello gen %s, want the live document's %d", g, gen0)
	}
	if _, _, err := tab.open("?gen=" + strconv.FormatInt(gen0+1, 10)); err != nil {
		t.Fatalf("a reconnect naming the newest body was refused: %v", err)
	}
	if _, _, err := tab.open("?gen=" + strconv.FormatInt(gen0+2, 10)); websocket.CloseStatus(err) != closeReset {
		t.Fatalf("a generation from the future was let in (%v)", err)
	}
	s.db.Exec(`UPDATE pages SET doc_base = doc_gen WHERE id = ?`, tab.page)
	if _, _, err := tab.open("?gen=" + strconv.FormatInt(gen0, 10)); websocket.CloseStatus(err) != closeReset {
		t.Fatalf("a reconnect from before doc_base was let in (%v)", err)
	}
}

// The fallbacks: each ends in today's reset, with the three numbers equal.
func TestOutsideWriteFallsBackToTheReset(t *testing.T) {
	settled := func(t *testing.T, s *Server, page string) {
		t.Helper()
		if gen, base, live := gensOf(s, page); base != gen || live != gen {
			t.Fatalf("after the reset doc_gen, doc_base, live_gen = %d, %d, %d", gen, base, live)
		}
	}

	t.Run("no editor open", func(t *testing.T) {
		s, tab, _ := newEditorTab(t)
		tab.patch("", "original")
		outsideRewrite(t, s, tab.page, "agent fix")
		settled(t, s, tab.page)
		// The next editor seeds from the new body (US3).
		_, hello, err := tab.open("?gen=" + tab.load())
		if err != nil || hello["isNew"] != true {
			t.Fatalf("next editor: hello %v, err %v", hello, err)
		}
	})

	t.Run("the editor does not answer", func(t *testing.T) {
		fastOutside(t)
		s, tab, c := liveEditor(t)
		outsideRewrite(t, s, tab.page, "agent fix")
		nextText(t, c, "outside")
		if got := closedWith(c); got != closeReset {
			t.Fatalf("closed with %d after the deadline, want %d", got, closeReset)
		}
		settled(t, s, tab.page)
	})

	t.Run("the editor cannot apply it", func(t *testing.T) {
		s, tab, c := liveEditor(t)
		outsideRewrite(t, s, tab.page, "agent fix")
		msg, _ := nextText(t, c, "outside")
		gen := int64(msg["outside"].(map[string]any)["gen"].(float64))
		say(t, c, `{"applyFailed":`+strconv.FormatInt(gen, 10)+`}`)
		if got := closedWith(c); got != closeReset {
			t.Fatalf("closed with %d, want %d", got, closeReset)
		}
		settled(t, s, tab.page)
	})

	t.Run("the editor goes away", func(t *testing.T) {
		s, tab, c := liveEditor(t)
		other, _, err := tab.open("")
		if err != nil {
			t.Fatal(err)
		}
		outsideRewrite(t, s, tab.page, "agent fix")
		nextText(t, c, "outside")
		c.Close(websocket.StatusNormalClosure, "")
		if got := closedWith(other); got != closeReset {
			t.Fatalf("the other editor closed with %d, want %d", got, closeReset)
		}
		settled(t, s, tab.page)
	})

	t.Run("no live document yet", func(t *testing.T) {
		s, tab, _ := newEditorTab(t)
		tab.patch("", "original")
		c, _, err := tab.open("")
		if err != nil {
			t.Fatal(err)
		}
		outsideRewrite(t, s, tab.page, "agent fix")
		if got := closedWith(c); got != closeReset {
			t.Fatalf("closed with %d, want %d", got, closeReset)
		}
		settled(t, s, tab.page)
	})

	t.Run("the server stopped before the answer", func(t *testing.T) {
		s, tab, c := liveEditor(t)
		c.Close(websocket.StatusNormalClosure, "")
		// What a restart leaves: the body moved on, the live document did not,
		// and no room remembers a change on its way.
		s.db.Exec(`UPDATE pages SET content = '[]', `+bumpDocGen+` WHERE id = ?`, tab.page)
		time.Sleep(100 * time.Millisecond) // the closed socket leaves its room
		_, hello, err := tab.open("")
		if err != nil {
			t.Fatal(err)
		}
		if hello["isNew"] != true {
			t.Fatalf("the stale live document was kept: hello %v", hello)
		}
		settled(t, s, tab.page)
	})
}

// Refusals: only the applier answers, and only for the change that is out.
// A reader's editor is never picked: with only readers open, they reload.
func TestOnlyTheApplierMovesTheLiveGeneration(t *testing.T) {
	s, tab, c := liveEditor(t)
	other, _, err := tab.open("")
	if err != nil {
		t.Fatal(err)
	}
	gen0, _, _ := gensOf(s, tab.page)
	outsideRewrite(t, s, tab.page, "agent fix")
	nextText(t, c, "outside") // the first connection is the applier
	next := strconv.FormatInt(gen0+1, 10)

	say(t, other, `{"applied":`+next+`}`)
	say(t, c, `{"applied":`+strconv.FormatInt(gen0+5, 10)+`}`)
	say(t, c, `not json`)
	time.Sleep(150 * time.Millisecond)
	if _, _, live := gensOf(s, tab.page); live != gen0 {
		t.Fatalf("live_gen moved to %d on an answer that was not the applier's", live)
	}
	say(t, c, `{"applied":`+next+`}`)
	if note, _ := nextText(t, other, "gen"); note == nil {
		t.Fatal("the other editor never heard the new generation")
	}
}

func TestOnlyReadersOpenMeansTheyReload(t *testing.T) {
	s := testServer(t)
	owner, ownerCookie := signedIn(t, s, "owner@example.test")
	ws := s.firstWorkspaceOf(t, owner)
	reader, readerCookie := signedIn(t, s, "reader@example.test")
	s.addMember(t, ws, reader, "viewer")
	page := s.makePage(t, ws, owner, "", "Probe", `{}`)
	srv := httptest.NewServer(s)
	t.Cleanup(srv.Close)
	writerTab := &editorTab{t: t, srv: srv, cookie: ownerCookie, page: page}
	writerTab.patch("", "original")
	wc, _, err := writerTab.open("")
	if err != nil {
		t.Fatal(err)
	}
	writerTab.typeInto(s, wc)
	wc.Close(websocket.StatusNormalClosure, "")
	time.Sleep(100 * time.Millisecond)

	readerTab := &editorTab{t: t, srv: srv, cookie: readerCookie, page: page}
	rc, _, err := readerTab.open("")
	if err != nil {
		t.Fatal(err)
	}
	outsideRewrite(t, s, page, "agent fix")
	if got := closedWith(rc); got != closeReset {
		t.Fatalf("the reader's editor closed with %d, want %d (it cannot apply)", got, closeReset)
	}
}

// US1's door end to end, in both MCP protocol eras: an agent's write_content
// reaches the open editor as a request to apply it, never as a 4001, and the
// agent's answer is the same as before (FR-011).
func TestWriteContentGoesLiveInBothProtocolEras(t *testing.T) {
	for _, era := range []string{eraLegacy, eraModern} {
		t.Run(era, func(t *testing.T) {
			s, tab, c := liveEditor(t)
			var uid string
			s.db.QueryRow(`SELECT id FROM users WHERE email = 'tab@example.test'`).Scan(&uid)
			tok := mcpToken(t, s, uid, "write")
			gen0, _, _ := gensOf(s, tab.page)
			rec := mcpRequest(t, s, tok, era, "tools/call",
				`{"name":"write_content","arguments":{"page_id":"`+tab.page+`","markdown":"agent fix","mode":"replace"}}`)
			if text, isErr := mcpToolText(t, rec); isErr {
				t.Fatalf("write_content: %s", text)
			}
			msg, closed := nextText(t, c, "outside")
			if msg == nil {
				t.Fatalf("the open editor was closed (%d) instead of asked to apply the write", closed)
			}
			if g := int64(msg["outside"].(map[string]any)["gen"].(float64)); g != gen0+1 {
				t.Fatalf("outside gen %d, want %d", g, gen0+1)
			}
		})
	}
}

// No door may discard the live document itself (spec 030): a body written
// from outside the editor goes through outsideWrite, which falls back to
// resetYjsDoc only when no open editor can apply it. A new door that called
// resetYjsDoc directly would bring back the reload #26 removed, and nothing
// else would notice: the generation tests pass either way.
func TestNoDoorResetsTheLiveDocumentDirectly(t *testing.T) {
	files, err := filepath.Glob("*.go")
	if err != nil {
		t.Fatal(err)
	}
	allowed := map[string]bool{
		"collab.go":        true, // defines it
		"outside_write.go": true, // the fallback
	}
	for _, f := range files {
		if strings.HasSuffix(f, "_test.go") || allowed[f] {
			continue
		}
		src, err := os.ReadFile(f)
		if err != nil {
			t.Fatal(err)
		}
		if strings.Contains(string(src), ".resetYjsDoc(") {
			t.Errorf("%s calls resetYjsDoc: an outside write goes through outsideWrite (outside_write.go)", f)
		}
	}
}

// quiet reads the socket for d and fails if the server closes it meanwhile.
func quiet(t *testing.T, c *websocket.Conn, d time.Duration) {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), d)
	defer cancel()
	for {
		if _, _, err := c.Read(ctx); err != nil {
			if code := websocket.CloseStatus(err); code != -1 {
				t.Fatalf("the editor was closed (%d)", code)
			}
			return
		}
	}
}

func roomConns(s *Server, page string) int {
	s.collab.mu.Lock()
	room := s.collab.rooms[page]
	s.collab.mu.Unlock()
	if room == nil {
		return 0
	}
	room.mu.Lock()
	defer room.mu.Unlock()
	return len(room.conns)
}

func afterText(msg map[string]any) string {
	out := msg["outside"].(map[string]any)
	a, _ := json.Marshal(out["after"])
	return string(a)
}

// Two writes that commit back to back can reach outsideWrite in the other
// order. Code review of spec 030: the pair was read again after the commit,
// so the first write's pair could carry the second's blocks (an agent's two
// quick appends shown twice), and the generations reached the editors out
// of order, leaving their autosaves refused for good. Each pair is now the
// write's own, and the later one waits for the earlier.
func TestOutsideWritesArriveInTheOrderTheyCommitted(t *testing.T) {
	s, tab, c := liveEditor(t)
	gen0, _, _ := gensOf(s, tab.page)
	first := outsideCommit(t, s, tab.page, "first")
	second := outsideCommit(t, s, tab.page, "second")
	if strings.Contains(first.after, "second") {
		t.Fatalf("the first pair carries the second write: %s", first.after)
	}

	s.outsideWrite(tab.page, second) // arrives first
	s.outsideWrite(tab.page, first)
	msg, closed := nextText(t, c, "outside")
	if msg == nil {
		t.Fatalf("closed (%d) instead of asked", closed)
	}
	if g := int64(msg["outside"].(map[string]any)["gen"].(float64)); g != gen0+1 || !strings.Contains(afterText(msg), "first") {
		t.Fatalf("first out: gen %d after %s; want gen %d, the first write", g, afterText(msg), gen0+1)
	}
	say(t, c, `{"applied":`+strconv.FormatInt(gen0+1, 10)+`}`)
	msg, closed = nextText(t, c, "outside")
	if msg == nil {
		t.Fatalf("closed (%d) before the second write", closed)
	}
	if g := int64(msg["outside"].(map[string]any)["gen"].(float64)); g != gen0+2 || !strings.Contains(afterText(msg), "second") {
		t.Fatalf("second out: gen %d after %s", g, afterText(msg))
	}
}

// Code review of spec 030: the applier closing its tab with nothing pending
// left the room pointing at it, so the next write found it gone and reset
// every other editor. The next write goes to a connection still there.
func TestApplierLeavingPicksAnotherForTheNextWrite(t *testing.T) {
	s, tab, c := liveEditor(t)
	c2, _, err := tab.open("")
	if err != nil {
		t.Fatal(err)
	}
	gen0, _, _ := gensOf(s, tab.page)
	outsideRewrite(t, s, tab.page, "one")
	nextText(t, c, "outside")
	say(t, c, `{"applied":`+strconv.FormatInt(gen0+1, 10)+`}`)
	nextText(t, c2, "gen")

	c.Close(websocket.StatusNormalClosure, "")
	for i := 0; i < 100 && roomConns(s, tab.page) != 1; i++ {
		time.Sleep(20 * time.Millisecond)
	}
	outsideRewrite(t, s, tab.page, "two")
	if msg, closed := nextText(t, c2, "outside"); msg == nil {
		t.Fatalf("the remaining editor was closed (%d) instead of asked", closed)
	}
}

// Code review of spec 030: the last editor leaving with a change out removed
// the room from the hub, the reset by page id missed it, and its timer later
// reset the room opened next for the page.
func TestALeftRoomsTimerDoesNotResetTheNextOne(t *testing.T) {
	fastOutside(t)
	s, tab, c := liveEditor(t)
	outsideRewrite(t, s, tab.page, "agent fix")
	nextText(t, c, "outside")
	c.Close(websocket.StatusNormalClosure, "")
	for i := 0; i < 100 && roomConns(s, tab.page) != 0; i++ {
		time.Sleep(20 * time.Millisecond)
	}
	c3, _, err := tab.open("")
	if err != nil {
		t.Fatal(err)
	}
	tab.typeInto(s, c3)
	quiet(t, c3, 3*outsideTimeout)
	if yjsRowCount(s, tab.page) == 0 {
		t.Fatal("the new room's live document was deleted")
	}
}

// Code review of spec 030: an autosave refused while catching up is not kept,
// because its typing is in the live document; when the write then falls back
// to a reset, the live document goes, and the typing went with it. It is
// held on the room and kept as a copy by the reset.
func TestACatchingUpAutosaveIsKeptWhenTheFallbackResets(t *testing.T) {
	fastOutside(t)
	s, tab, c := liveEditor(t)
	gen0, _, _ := gensOf(s, tab.page)
	outsideRewrite(t, s, tab.page, "agent fix")
	nextText(t, c, "outside")
	if code, reason := tab.patch("?materialize=1&gen="+strconv.FormatInt(gen0, 10), "typed meanwhile"); reason != "doc_catching_up" {
		t.Fatalf("HTTP %d %q, want doc_catching_up", code, reason)
	}
	if code := closedWith(c); code != closeReset {
		t.Fatalf("closed with %d, want the reset", code)
	}
	var kept int
	s.db.QueryRow(`SELECT COUNT(*) FROM page_revisions WHERE page_id = ? AND content LIKE '%typed meanwhile%'`, tab.page).Scan(&kept)
	if kept != 1 {
		t.Fatalf("%d copies of the refused autosave in the history, want 1", kept)
	}
}

// Code review of spec 030: an editor joining between a write's commit and
// its delivery saw live_gen behind with nothing queued, took it for a server
// restart, and reset everyone already on the page.
func TestJoiningBetweenAWriteAndItsDeliveryResetsNobody(t *testing.T) {
	s, tab, c := liveEditor(t)
	ch := outsideCommit(t, s, tab.page, "agent fix")
	if _, _, err := tab.open(""); err != nil {
		t.Fatalf("the joining editor was refused: %v", err)
	}
	s.outsideWrite(tab.page, ch)
	if msg, closed := nextText(t, c, "outside"); msg == nil {
		t.Fatalf("the editor already open was closed (%d)", closed)
	}
}

// On a converted instance an edit (find-and-replace) reaches the open editor
// with both bodies in the new shape. Its after was the BlockNote array the
// edits were applied to, which the new editor cannot apply: it answered that
// it failed, and every find-and-replace reset the page under the person
// typing (found by spec 033's T068).
func TestAnEditReachesTheOpenEditorInTheInstancesShape(t *testing.T) {
	s, tab, _ := newEditorTab(t)
	plateInstance(s)
	if _, err := s.db.Exec(`UPDATE pages SET content = ? WHERE id = ?`,
		`{"format":"plate","blocks":[{"id":"a","type":"p","children":[{"text":"Keep this"}]},{"id":"b","type":"p","children":[{"text":"Fix the typo"}]}]}`, tab.page); err != nil {
		t.Fatal(err)
	}
	c, _, err := tab.open("")
	if err != nil {
		t.Fatalf("editor did not sync: %v", err)
	}
	tab.typeInto(s, c)

	if rec := requestAs(t, s, tab.cookie, "POST", "/api/pages/"+tab.page+"/edits", `{"edits":[{"old":"typo","new":"word"}]}`); rec.Code != 200 {
		t.Fatalf("edit: HTTP %d %s", rec.Code, rec.Body.String())
	}
	msg, closed := nextText(t, c, "outside")
	if msg == nil {
		t.Fatalf("the open editor was closed (%d) instead of asked to apply the edit", closed)
	}
	out := msg["outside"].(map[string]any)
	for _, side := range []string{"before", "after"} {
		body, ok := out[side].(map[string]any)
		if !ok || body["format"] != plateFormat {
			got, _ := json.Marshal(out[side])
			t.Fatalf("%s is not in the new shape: %s", side, got)
		}
	}
	a, _ := json.Marshal(out["after"])
	if !strings.Contains(string(a), "Fix the word") || !strings.Contains(string(a), `"id":"a"`) {
		t.Fatalf("after does not carry the edit, or lost the untouched block's id: %s", a)
	}
}

// #1373: an editor's last save, sent as it leaves the page, is refused while
// an outside write is on its way and held on the room. The write then
// arrives and the editor goes; nobody is left to save the live document, so
// the stored body lacks what it typed. The room closing keeps the held save
// as a copy, the way a reset does.
func TestACatchingUpAutosaveIsKeptWhenTheLastEditorLeaves(t *testing.T) {
	s, tab, c := liveEditor(t)
	gen0, _, _ := gensOf(s, tab.page)
	outsideRewrite(t, s, tab.page, "agent fix")
	nextText(t, c, "outside")
	if code, reason := tab.patch("?materialize=1&gen="+strconv.FormatInt(gen0, 10), "typed as it left"); reason != "doc_catching_up" {
		t.Fatalf("HTTP %d %q, want doc_catching_up", code, reason)
	}
	tab.typeInto(s, c)
	say(t, c, `{"applied":`+strconv.FormatInt(gen0+1, 10)+`}`)
	if note, closed := nextText(t, c, "gen"); note == nil {
		t.Fatalf("no {\"gen\"} after the answer (closed %d)", closed)
	}
	c.Close(websocket.StatusNormalClosure, "")
	kept := 0
	for i := 0; i < 100 && kept == 0; i++ {
		time.Sleep(20 * time.Millisecond)
		s.db.QueryRow(`SELECT COUNT(*) FROM page_revisions WHERE page_id = ? AND content LIKE '%typed as it left%'`, tab.page).Scan(&kept)
	}
	if kept != 1 {
		t.Fatalf("%d copies of the held autosave in the history after the last editor left, want 1", kept)
	}
	if yjsRowCount(s, tab.page) == 0 {
		t.Fatal("the live document was thrown away; leaving is not a reset")
	}
}
