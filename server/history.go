package server

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"strings"
	"time"
)

// Page version history and comments (Welle 13).
//
// The CRDT update log is compacted away, so version history is a SEPARATE,
// materialized snapshot store: whenever a page's content is written (editor
// materialize, API/MCP), we record a throttled snapshot so a user can browse
// and restore prior versions. Comments live in their own table, page- or
// block-scoped, resolvable, and reachable by agents via MCP.

const revisionThrottle = 2 * time.Minute // at most one snapshot per page per window
const revisionKeep = 50                  // keep the newest N per page

// snapshotRevision records the page's current title+content as a revision,
// unless the newest revision is younger than revisionThrottle. Best-effort:
// history is a convenience, never blocks the write path.
func (s *Server) snapshotRevision(pageID string, by revisionAuthor) {
	var last string
	if s.db.QueryRow(`SELECT created_at FROM page_revisions WHERE page_id = ? ORDER BY created_at DESC LIMIT 1`, pageID).Scan(&last) == nil {
		if t, err := time.Parse(time.RFC3339Nano, last); err == nil && time.Since(t) < revisionThrottle {
			return
		}
	}
	s.snapshotRevisionNow(pageID, by)
}

// snapshotRevisionNow is snapshotRevision without the throttle, for a write
// whose "before" must be restorable however soon it follows the last one: a
// find-and-replace edit (cap_edits.go) a minute after another would otherwise
// leave the state between them in no revision.
func (s *Server) snapshotRevisionNow(pageID string, by revisionAuthor) {
	var title, content string
	if s.db.QueryRow(`SELECT title, content FROM pages WHERE id = ?`, pageID).Scan(&title, &content) != nil {
		return
	}
	if strings.TrimSpace(content) == "" || content == "[]" {
		return // don't snapshot an empty doc
	}
	if s.addRevision(pageID, by, title, content) == nil {
		s.pruneRevisions(pageID)
	}
}

// snapshotBeforeRestore saves the state a restore is about to replace, for both
// doors (handleRestoreRevision, mcpRestoreRevision). Unlike the snapshots above
// it is not best-effort: a restore promises that it can be undone, so it saves
// whatever the throttle says, an empty page too, and an error means the restore
// must not go on. The browser's restore used the throttled one and lost what was
// typed since a version of a minute ago (#1638).
//
// A state that is in a version already is not saved twice: somebody trying one
// version after another would push the older ones out with copies.
//
// It does not prune. The version being restored may be the oldest, and must
// still be there if the restore fails; the caller prunes once it is done.
func (s *Server) snapshotBeforeRestore(pageID string, by revisionAuthor) error {
	var title, content string
	if err := s.db.QueryRow(`SELECT title, content FROM pages WHERE id = ?`, pageID).Scan(&title, &content); err != nil {
		return err
	}
	if strings.TrimSpace(content) == "" {
		content = "[]" // a revision's content is served as JSON (handleGetRevision)
	}
	var kept bool
	if err := s.db.QueryRow(`SELECT EXISTS (SELECT 1 FROM page_revisions WHERE page_id = ? AND title = ? AND content = ?)`,
		pageID, title, content).Scan(&kept); err != nil || kept {
		return err
	}
	return s.addRevision(pageID, by, title, content)
}

func (s *Server) addRevision(pageID string, by revisionAuthor, title, content string) error {
	_, err := s.db.Exec(`INSERT INTO page_revisions (id, page_id, created_at, author_id, author_name, author_kind, title, content) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
		newID(), pageID, now(), by.id, by.name, by.kind, title, content)
	return err
}

// pruneRevisions keeps the newest revisionKeep of a page. Failing does no harm:
// the next snapshot prunes again.
func (s *Server) pruneRevisions(pageID string) {
	s.db.Exec(`DELETE FROM page_revisions WHERE page_id = ? AND id NOT IN (
		SELECT id FROM page_revisions WHERE page_id = ? ORDER BY created_at DESC LIMIT ?)`, pageID, pageID, revisionKeep)
}

type revisionJSON struct {
	ID        string `json:"id"`
	CreatedAt string `json:"createdAt"`
	// '' for text an agent added at the end, which names no account.
	AuthorID   string `json:"authorId"`
	AuthorName string `json:"authorName"`
	Title      string `json:"title"`
	// "human", "agent" or "unknown" (writtenBy).
	By string `json:"by"`
	// The newest version, when the page's text has not changed since.
	Current bool `json:"current,omitempty"`
}

func (s *Server) handleListRevisions(w http.ResponseWriter, r *http.Request) {
	pageID := r.PathValue("id")
	if !s.canReadReq(r, pageID) {
		httpError(w, 404, "page not found")
		return
	}
	rows, err := s.db.Query(`SELECT id, created_at, author_id, author_name, author_kind, title FROM page_revisions WHERE page_id = ? ORDER BY created_at DESC`, pageID)
	if err != nil {
		httpError(w, 500, err.Error())
		return
	}
	list := []revisionJSON{}
	for rows.Next() {
		var x revisionJSON
		var kind string
		if err := rows.Scan(&x.ID, &x.CreatedAt, &x.AuthorID, &x.AuthorName, &kind, &x.Title); err != nil {
			rows.Close()
			httpError(w, 500, err.Error())
			return
		}
		x.By = writtenBy(kind)
		list = append(list, x)
	}
	rows.Close() // drain first: a single DB connection
	if len(list) > 0 {
		s.db.QueryRow(`SELECT r.content = p.content FROM page_revisions r JOIN pages p ON p.id = r.page_id WHERE r.id = ?`, list[0].ID).Scan(&list[0].Current)
	}
	writeJSON(w, list)
}

// handleGetRevision returns a single revision's full content, in the shape this
// instance's pages have: a version from before the conversion is stored in the
// old editor's, which the new one cannot draw. It is what a restore would store.
func (s *Server) handleGetRevision(w http.ResponseWriter, r *http.Request) {
	pageID := r.PathValue("id")
	if !s.canReadReq(r, pageID) {
		httpError(w, 404, "page not found")
		return
	}
	var title, content, createdAt, author string
	err := s.db.QueryRow(`SELECT title, content, created_at, author_name FROM page_revisions WHERE id = ? AND page_id = ?`, r.PathValue("revId"), pageID).Scan(&title, &content, &createdAt, &author)
	if err == sql.ErrNoRows {
		httpError(w, 404, "revision not found")
		return
	}
	if err != nil {
		httpError(w, 500, err.Error())
		return
	}
	writeJSON(w, map[string]any{
		"title": title, "content": json.RawMessage(s.storeBodyString(content)), "createdAt": createdAt, "authorName": author,
	})
}

// handleRestoreRevision snapshots the current state (so the restore is itself
// undoable) then overwrites the page's content with the chosen revision and
// hands it to the open editors as a live change (outsideWrite, spec 030).
func (s *Server) handleRestoreRevision(w http.ResponseWriter, r *http.Request) {
	pageID := r.PathValue("id")
	u := requestUser(r)
	if !s.canWriteReq(r, pageID) {
		httpError(w, 403, "forbidden")
		return
	}
	var content string
	err := s.db.QueryRow(`SELECT content FROM page_revisions WHERE id = ? AND page_id = ?`, r.PathValue("revId"), pageID).Scan(&content)
	if err == sql.ErrNoRows {
		httpError(w, 404, "revision not found")
		return
	}
	if err != nil {
		httpError(w, 500, err.Error())
		return
	}
	if err := s.snapshotBeforeRestore(pageID, authorOf(u)); err != nil {
		httpError(w, 500, err.Error())
		return
	}
	change, _, err := s.replaceOutside(pageID, `UPDATE pages SET content = ?, updated_at = ?, `+bumpDocGen+` WHERE id = ?`, s.storeBodyString(content), now(), pageID)
	if err != nil {
		httpError(w, 500, err.Error())
		return
	}
	s.pruneRevisions(pageID)
	s.outsideWrite(pageID, change)
	s.reindexPage(pageID)
	s.pagesChanged()
	writeJSON(w, map[string]bool{"ok": true})
}

// ---- Comments: the handlers, gates and list are in comments.go ----

// handleCommentCounts returns the number of OPEN comments per page of a
// workspace, in one go.
//
// Why its own endpoint and not a column in pageMetaCols: the page list is the
// hottest path in the whole application and is loaded on every navigation — a
// JOIN over comments would hang off it permanently, even though the number
// interests only two views (board and page header). Resolved ones do not
// count: a ticked-off thread is no longer an open task, and a counter that
// never goes down gets ignored.
func (s *Server) handleCommentCounts(w http.ResponseWriter, r *http.Request) {
	userID := requestUser(r).ID
	ws := r.URL.Query().Get("workspaceId")
	if ws == "" || !s.isMember(userID, ws) || !s.tokenReachesWorkspace(r, ws) {
		httpError(w, 404, "workspace not found")
		return
	}
	rows, err := s.db.Query(`SELECT c.page_id, COUNT(*) FROM comments c
		JOIN pages p ON p.id = c.page_id
		WHERE p.workspace_id = ? AND p.trashed_at IS NULL AND c.resolved_at IS NULL
		GROUP BY c.page_id`, ws)
	if err != nil {
		httpError(w, 500, err.Error())
		return
	}
	type row struct {
		id string
		n  int
	}
	var list []row
	for rows.Next() {
		var it row
		if err := rows.Scan(&it.id, &it.n); err != nil {
			rows.Close()
			httpError(w, 500, err.Error())
			return
		}
		list = append(list, it)
	}
	rows.Close() // drain first — a single DB connection

	out := map[string]int{}
	for _, it := range list {
		// Other people's private pages must not give themselves away through a counter.
		if s.canRead(userID, it.id) {
			out[it.id] = it.n
		}
	}
	writeJSON(w, out)
}
