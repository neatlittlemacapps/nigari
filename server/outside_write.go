package server

import (
	"encoding/json"
	"log"
	"sort"
	"strconv"
	"time"

	"github.com/coder/websocket"
)

// Outside writes into an open page (spec 030, #26).
//
// A write from outside the editor (REST content, every MCP content tool,
// find-and-replace, restore, import, an embed's views) replaces pages.content
// and moves doc_gen in one statement (docgen.go). Before this, every such
// write then threw the live document away (resetYjsDoc): every open editor
// was closed with 4001 and reloaded, a one-word agent fix interrupted
// everyone on the page, and their cursor, selection and undo history went
// with it.
//
// Now the write is handed to ONE open editor that may write the page, the
// applier, as the page's body before and after it. The applier changes only
// the blocks the write changed, outside its undo history, and answers
// {"applied":gen}; its changes reach the other editors as ordinary updates.
// The server still never reads the live document: the owner decided on
// 2026-10-27 that the editor, which knows the format, applies the change
// (docs/decisions.md).
//
// Why one applier and not all of them: each editor's insert would be its own
// item in the live document, and the change would appear once per editor.
//
// The live path falls back to today's reset whenever it cannot finish:
//   - no open editor whose account may write the page (readers cannot send
//     updates; the socket refuses them per frame),
//   - no live document stored yet (nothing to change; the seed takes the new
//     body),
//   - no answer within outsideTimeout, the applier's socket closing first, or
//     the applier saying it could not apply the change.
//
// pages.live_gen is the generation the stored live document contains; it
// moves on the applier's answer. Until then the editors hold the previous
// number, and their autosaves are told doc_catching_up instead of being kept
// as replaced copies (docgen.go).

// outsideTimeout is how long an applier has to answer. A variable so a test
// does not have to wait for it.
var outsideTimeout = 5 * time.Second

// outsideChange is one outside write waiting for the applier: the body just
// before it and just after it, and the generation it made. Each write is its
// own pair, applied in order (research R5): a merged pair would show the
// applier a second write's blocks as conflicts with the first.
type outsideChange struct {
	gen           int64
	before, after string
}

// outsideWrite delivers an outside write to the page's open editors. Call it
// after the statement that replaced the content and moved doc_gen has
// committed, in place of resetYjsDoc; before is the content that statement
// replaced. With no editor to apply it, it is resetYjsDoc.
func (s *Server) outsideWrite(pageID, before string) {
	var after string
	var gen int64
	if err := s.db.QueryRow(`SELECT content, doc_gen FROM pages WHERE id = ?`, pageID).Scan(&after, &gen); err != nil {
		s.resetYjsDoc(pageID)
		return
	}
	s.collab.mu.Lock()
	room := s.collab.rooms[pageID]
	s.collab.mu.Unlock()
	if room == nil {
		s.resetYjsDoc(pageID) // nobody has it open: today's path (US3)
		return
	}
	// Both bodies go to the applier as JSON inside JSON. A body that is not
	// JSON cannot be drawn as blocks anyway.
	if !json.Valid([]byte(before)) || !json.Valid([]byte(after)) {
		s.resetYjsDoc(pageID)
		return
	}
	// No live document yet: an editor is about to seed one (or none ever
	// did). The seed must come from the new body, which the reset ensures.
	var stored int
	s.db.QueryRow(`SELECT EXISTS (SELECT 1 FROM yjs_state WHERE page_id = ?)
		OR EXISTS (SELECT 1 FROM yjs_updates WHERE page_id = ?)`, pageID, pageID).Scan(&stored)
	if stored == 0 {
		s.resetYjsDoc(pageID)
		return
	}

	room.mu.Lock()
	epoch := room.epoch
	current := room.applier
	conns := make([]*collabConn, 0, len(room.conns))
	for c := range room.conns {
		conns = append(conns, c)
	}
	room.mu.Unlock()

	// canWrite reads the database, so it is asked outside room.mu. The applier
	// stays the same while it may write, so a run of writes goes to one
	// editor; otherwise the earliest connection that may write is picked.
	applier := current
	if applier == nil || !applier.mayWrite() {
		applier = nil
		sort.Slice(conns, func(i, j int) bool { return conns[i].joined < conns[j].joined })
		for _, c := range conns {
			if c.mayWrite() {
				applier = c
				break
			}
		}
	}
	if applier == nil {
		s.resetYjsDoc(pageID) // only readers have it open: they reload, as today
		return
	}

	room.mu.Lock()
	if room.epoch != epoch {
		// A reset ran in between. It re-seeds from pages.content, which
		// already holds this write: nothing is left to deliver.
		room.mu.Unlock()
		return
	}
	if _, ok := room.conns[applier]; !ok {
		room.mu.Unlock()
		s.resetYjsDoc(pageID)
		return
	}
	if room.applier != applier && room.inFlight != 0 {
		// The applier changed while a change was out with the old one, which
		// can no longer answer for it. Start over from the stored body.
		room.mu.Unlock()
		s.resetYjsDoc(pageID)
		return
	}
	room.applier = applier
	room.outside = append(room.outside, outsideChange{gen: gen, before: before, after: after})
	s.sendNextOutsideLocked(room)
	room.mu.Unlock()
}

// sendNextOutsideLocked sends the head of the queue to the applier, unless a
// change is already out. Caller holds room.mu.
func (s *Server) sendNextOutsideLocked(room *collabRoom) {
	if room.inFlight != 0 || len(room.outside) == 0 || room.applier == nil {
		return
	}
	head := room.outside[0]
	msg, err := json.Marshal(map[string]any{"outside": map[string]any{
		"gen":    head.gen,
		"before": json.RawMessage(head.before),
		"after":  json.RawMessage(head.after),
	}})
	if err != nil {
		log.Printf("collab outside %s: %v", room.pageID, err)
		return
	}
	room.inFlight = head.gen
	room.applier.enqueue(outMsg{websocket.MessageText, msg})
	epoch, gen := room.epoch, head.gen
	room.outsideTimer = time.AfterFunc(outsideTimeout, func() {
		room.mu.Lock()
		late := room.epoch == epoch && room.inFlight == gen
		room.mu.Unlock()
		if late {
			s.resetYjsDoc(room.pageID)
		}
	})
}

// outsideAnswer handles an applier's text frame: {"applied":n} or
// {"applyFailed":n}. Anything else, from anyone else, or for a change that is
// not the one out, is ignored: a reader or a second tab must not be able to
// move live_gen.
func (s *Server) outsideAnswer(room *collabRoom, conn *collabConn, data []byte) {
	var msg struct {
		Applied     *int64 `json:"applied"`
		ApplyFailed *int64 `json:"applyFailed"`
	}
	if json.Unmarshal(data, &msg) != nil || (msg.Applied == nil && msg.ApplyFailed == nil) {
		return
	}
	room.mu.Lock()
	ours := conn == room.applier && room.inFlight != 0
	gen := room.inFlight
	room.mu.Unlock()
	if !ours {
		return
	}
	if msg.ApplyFailed != nil {
		if *msg.ApplyFailed == gen {
			s.resetYjsDoc(room.pageID)
		}
		return
	}
	if *msg.Applied != gen {
		return
	}
	// Its update frames were checked against canWrite one by one and dropped
	// if it lost the right meanwhile; then the live document may lack the
	// change it claims to have made.
	if !conn.mayWrite() {
		s.resetYjsDoc(room.pageID)
		return
	}
	room.mu.Lock()
	defer room.mu.Unlock()
	if conn != room.applier || room.inFlight != gen {
		return // a reset or a timeout got there first
	}
	if room.outsideTimer != nil {
		room.outsideTimer.Stop()
		room.outsideTimer = nil
	}
	if _, err := s.db.Exec(`UPDATE pages SET live_gen = ? WHERE id = ? AND live_gen < ?`, gen, room.pageID, gen); err != nil {
		log.Printf("collab live_gen %s: %v", room.pageID, err)
	}
	room.outside = room.outside[1:]
	room.inFlight = 0
	// To everyone, the applier included. Its update frames were relayed when
	// they arrived, before this answer on the same socket, so whoever reads
	// this already holds the change.
	note := []byte(`{"gen":` + strconv.FormatInt(gen, 10) + `}`)
	room.broadcastLocked(nil, outMsg{websocket.MessageText, note})
	s.sendNextOutsideLocked(room)
}

// liveDocBehind says the stored live document lacks an outside write that
// nobody is applying: the server stopped between the write and the
// applier's answer. The first join then resets, so that no editor autosaves a
// live document without the write over the body that has it.
func (s *Server) liveDocBehind(pageID string) bool {
	var live, gen int64
	if s.db.QueryRow(`SELECT live_gen, doc_gen FROM pages WHERE id = ?`, pageID).Scan(&live, &gen) != nil || live >= gen {
		return false
	}
	s.collab.mu.Lock()
	room := s.collab.rooms[pageID]
	s.collab.mu.Unlock()
	if room == nil {
		return true
	}
	room.mu.Lock()
	defer room.mu.Unlock()
	return len(room.outside) == 0 && room.inFlight == 0
}

// clearOutsideLocked forgets every pending outside write; a reset re-seeds
// from pages.content, which holds them all. Caller holds room.mu.
func (room *collabRoom) clearOutsideLocked() {
	if room.outsideTimer != nil {
		room.outsideTimer.Stop()
		room.outsideTimer = nil
	}
	room.outside = nil
	room.inFlight = 0
	room.applier = nil
}
