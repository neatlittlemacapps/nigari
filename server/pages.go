package server

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"mime/multipart"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
)

type pageMeta struct {
	ID          string          `json:"id"`
	ParentID    *string         `json:"parentId"`
	Title       string          `json:"title"`
	Icon        string          `json:"icon"`
	Cover       string          `json:"cover"`
	Position    float64         `json:"position"`
	UpdatedAt   string          `json:"updatedAt"`
	Trashed     bool            `json:"trashed"`
	Type        string          `json:"type"`
	Props       json.RawMessage `json:"props"`
	WorkspaceID string          `json:"workspaceId"`
	OwnerID     string          `json:"ownerId"`
	Visibility  string          `json:"visibility"`
	IsTemplate  bool            `json:"isTemplate"`
	Tags        []string        `json:"tags"`
	Description string          `json:"description"`
	Snippet     string          `json:"snippet"`
	Thumb       string          `json:"thumb"`
	// The database this page is a template of; empty for every other page.
	TemplateOf string `json:"templateOf,omitempty"`
	// Only on a page in the trash: when it went, and — in the page list, where
	// the trash is drawn — who sent it there, read from the activity log. See
	// attachTrashers.
	TrashedAt      string `json:"trashedAt,omitempty"`
	TrashedBy      string `json:"trashedBy,omitempty"`
	TrashedByAgent bool   `json:"trashedByAgent,omitempty"`
	// Whether the page currently carries a live public link (read-share or
	// form-share, unexpired). Computed per listing from share_links — pages
	// carry no flag of their own, so there is nothing to keep in sync.
	Shared bool `json:"shared,omitempty"`
}

type page struct {
	pageMeta
	Content   json.RawMessage `json:"content"`
	CreatedAt string          `json:"createdAt"`
	// The generation of this body (docgen.go). An editor seeds a new live
	// document from Content, so it has to know which document Content was.
	DocGen int64 `json:"docGen"`
}

func scanMeta(sc interface{ Scan(...any) error }) (pageMeta, error) {
	var m pageMeta
	var trashedAt sql.NullString
	var props, tags string
	var isTemplate int
	err := sc.Scan(&m.ID, &m.ParentID, &m.Title, &m.Icon, &m.Cover, &m.Position, &m.UpdatedAt, &trashedAt, &m.Type, &props, &m.WorkspaceID, &m.OwnerID, &m.Visibility, &isTemplate, &tags, &m.Description, &m.Snippet, &m.Thumb, &m.TemplateOf)
	m.Trashed = trashedAt.Valid
	if trashedAt.Valid {
		m.TrashedAt = trashedAt.String
	}
	m.Props = json.RawMessage(props)
	m.IsTemplate = isTemplate != 0
	m.Tags = []string{}
	if tags != "" {
		json.Unmarshal([]byte(tags), &m.Tags)
	}
	return m, err
}

const pageMetaCols = `id, parent_id, title, icon, cover, position, updated_at, trashed_at, type, props, workspace_id, owner_id, visibility, is_template, tags, description, snippet, thumb, template_of`

func (s *Server) handleListPages(w http.ResponseWriter, r *http.Request) {
	// Scope to the user's workspaces (further narrowed by a workspace-scoped
	// token), then drop private subtrees they can't see.
	ws := s.scopeWorkspacesFor(requestUser(r), s.visibleWorkspaces(requestUser(r).ID))
	if len(ws) == 0 {
		writeJSON(w, []pageMeta{})
		return
	}
	args := make([]any, len(ws))
	for i, v := range ws {
		args[i] = v
	}
	// Exclude database rows (children of a collection): they can number in the
	// tens of thousands and belong in the paginated collection view, not the
	// sidebar tree. Trashed rows are still returned so the trash works.
	//
	// EXCEPT rows that carry live sub-pages (W124): without their row those
	// sub-pages have no parent in the list, and the sidebar showed them flat
	// under Documents, stripped of their context. Rows with children are the
	// rare case, so the tens-of-thousands argument above keeps holding.
	//
	// And EXCEPT a database nested inside another one. It is not a row — the
	// count argument never applied to it — but it was dropped by the same rule,
	// so the sidebar only ever saw it through the rows endpoint and drew it as
	// a row: no ⋯ menu, and therefore no way to move it back out again.
	// Exclude templates AND everything under them. A template is a snapshot that
	// stands on its own; it is not a page in anybody's tree. It used to be one,
	// hidden by a filter in each view that listed pages — six of those, each
	// checking only the page's OWN flag, so a template's CHILDREN leaked into
	// Documents with an invisible parent, and deleting the template took them
	// with it. Every new view was another chance to forget. Drawing the line
	// here means no view can get it wrong, the same way database rows are
	// handled two comments down.
	//
	// Trashed ones still come through, or a template in the bin could never be
	// restored.
	rows, err := s.db.Query(`WITH RECURSIVE tpl(id) AS (
			SELECT id FROM pages WHERE is_template = 1
			UNION ALL
			SELECT p.id FROM pages p JOIN tpl ON p.parent_id = tpl.id
		)
		SELECT `+pageMetaCols+` FROM pages p
		WHERE workspace_id IN (`+placeholders(len(ws))+`)
		AND (p.trashed_at IS NOT NULL OR p.id NOT IN (SELECT id FROM tpl))
		AND (parent_id IS NULL OR trashed_at IS NOT NULL
		     OR p.type = 'collection'
		     OR (SELECT type FROM pages parent WHERE parent.id = p.parent_id) != 'collection'
		     OR EXISTS (SELECT 1 FROM pages c WHERE c.parent_id = p.id AND c.trashed_at IS NULL))
		ORDER BY position, created_at, id`, args...)
	if err != nil {
		httpError(w, 500, err.Error())
		return
	}
	defer rows.Close()
	list := []pageMeta{}
	for rows.Next() {
		m, err := scanMeta(rows)
		if err != nil {
			httpError(w, 500, err.Error())
			return
		}
		list = append(list, m)
	}
	list = s.filterReadable(requestUser(r).ID, list)
	s.attachTrashers(list)
	s.markShared(list)
	writeJSON(w, list)
}

// handleListTemplates is the templates' own list, because they are no longer in
// the page tree. Roots only — a template's body is fetched when somebody opens
// or uses it, and the sidebar and the gallery both only ever need the name.
func (s *Server) handleListTemplates(w http.ResponseWriter, r *http.Request) {
	ws := s.scopeWorkspacesFor(requestUser(r), s.visibleWorkspaces(requestUser(r).ID))
	if len(ws) == 0 {
		writeJSON(w, []pageMeta{})
		return
	}
	args := make([]any, len(ws))
	for i, v := range ws {
		args[i] = v
	}
	rows, err := s.db.Query(`SELECT `+pageMetaCols+` FROM pages p
		WHERE workspace_id IN (`+placeholders(len(ws))+`)
		AND is_template = 1 AND template_of = '' AND trashed_at IS NULL
		ORDER BY title`, args...)
	if err != nil {
		httpError(w, 500, err.Error())
		return
	}
	defer rows.Close()
	list := []pageMeta{}
	for rows.Next() {
		m, err := scanMeta(rows)
		if err != nil {
			httpError(w, 500, err.Error())
			return
		}
		list = append(list, m)
	}
	writeJSON(w, s.filterReadable(requestUser(r).ID, list))
}

func (s *Server) getPage(id string) (*page, error) {
	row := s.db.QueryRow(`SELECT `+pageMetaCols+`, content, created_at, doc_gen FROM pages WHERE id = ?`, id)
	var p page
	var trashedAt sql.NullString
	var content, props, tags string
	var isTemplate int
	err := row.Scan(&p.ID, &p.ParentID, &p.Title, &p.Icon, &p.Cover, &p.Position, &p.UpdatedAt, &trashedAt, &p.Type, &props, &p.WorkspaceID, &p.OwnerID, &p.Visibility, &isTemplate, &tags, &p.Description, &p.Snippet, &p.Thumb, &p.TemplateOf, &content, &p.CreatedAt, &p.DocGen)
	if err != nil {
		return nil, err
	}
	p.IsTemplate = isTemplate != 0
	p.Trashed = trashedAt.Valid
	p.Props = json.RawMessage(props)
	p.Content = json.RawMessage(content)
	p.Tags = []string{}
	if tags != "" {
		json.Unmarshal([]byte(tags), &p.Tags)
	}
	return &p, nil
}

func (s *Server) handleGetPage(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	// Return 404 (not 403) for pages the user can't see, so a non-member can't
	// even distinguish "exists elsewhere" from "doesn't exist" (anti-IDOR).
	if !s.canReadReq(r, id) {
		httpError(w, 404, "page not found")
		return
	}
	p, err := s.getPage(id)
	if err == sql.ErrNoRows {
		httpError(w, 404, "page not found")
		return
	}
	if err != nil {
		httpError(w, 500, err.Error())
		return
	}
	// A database row opened as a page must show the same numbers its card shows.
	s.fillDerivedForPage(requestUser(r), p)
	if s.liveShared([]string{p.ID})[p.ID] {
		p.Shared = true
	}
	writeJSON(w, p)
}

// liveShared reports which of the given pages carry a live public read link.
// share_links is the only source of truth (pages carry no flag of their own),
// so this is one extra query per listing, not a column to keep in sync.
//
// A form link does not count. It publishes a way to add rows, not the rows,
// and the marker would invite a click on the globe that publishes them.
//
// The ids go in chunks: a listing can hold more pages than SQLite takes
// parameters in one statement, and a failed query here would only make every
// marker vanish without a word.
func (s *Server) liveShared(ids []string) map[string]bool {
	live := map[string]bool{}
	for start := 0; start < len(ids); start += 500 {
		chunk := ids[start:min(start+500, len(ids))]
		args := make([]any, 0, len(chunk)+1)
		for _, id := range chunk {
			args = append(args, id)
		}
		args = append(args, now())
		rows, err := s.db.Query(`SELECT DISTINCT page_id FROM share_links WHERE page_id IN (`+placeholders(len(chunk))+`)
			AND mode != 'form' AND (expires_at IS NULL OR expires_at = '' OR expires_at > ?)`, args...)
		if err != nil {
			return live
		}
		for rows.Next() {
			var id string
			if rows.Scan(&id) == nil {
				live[id] = true
			}
		}
		rows.Close()
	}
	return live
}

func (s *Server) markShared(list []pageMeta) {
	if len(list) == 0 {
		return
	}
	ids := make([]string, len(list))
	for i, m := range list {
		ids[i] = m.ID
	}
	live := s.liveShared(ids)
	for i := range list {
		if live[list[i].ID] {
			list[i].Shared = true
		}
	}
}

func (s *Server) handleCreatePage(w http.ResponseWriter, r *http.Request) {
	var body struct {
		ParentID    *string         `json:"parentId"`
		Title       string          `json:"title"`
		Type        string          `json:"type"`
		Props       json.RawMessage `json:"props"`
		WorkspaceID string          `json:"workspaceId"`
		// The view the row is made in (spec 005): its filters' single answers
		// are stored under props. Only with a database as parent.
		ViewID string `json:"viewId"`
		// Where the person is looking at the view: empty on the database's
		// page, an embed scope in a document (viewprefs.go).
		ViewScope string `json:"viewScope"`
		// The filters of an embed's view the row is made in (spec 014): an
		// embed's views live in the document, so the browser sends them as
		// it shows them. Not together with viewId.
		ViewFilters *[]filterJSON `json:"viewFilters"`
		// Where the new page goes among its siblings (spec 022): just after
		// or before one of them, as the + beside a table row asks. Without
		// either it goes to the end, as before.
		After  string `json:"after"`
		Before string `json:"before"`
	}
	if err := decodeJSON(w, r, &body); err != nil {
		httpError(w, 400, "invalid JSON")
		return
	}
	if body.After != "" && body.Before != "" {
		writePlaceError(w, errPlaceSide)
		return
	}
	if err := checkTitle(body.Title); err != nil {
		httpError(w, 400, err.Error())
		return
	}
	if body.Type != "collection" {
		body.Type = "doc"
	}
	props := "{}"
	if len(body.Props) > 0 && json.Valid(body.Props) {
		props = string(body.Props)
	}
	u := requestUser(r)
	userID := u.ID
	embedFilters, err := viewFiltersOf(body.ViewID, body.ViewFilters)
	if err != nil {
		httpErrorCode(w, 400, "view_not_in_database", err.Error())
		return
	}
	inView := body.ViewID != "" || embedFilters != nil

	// A child inherits its parent's workspace; a root page uses the requested
	// (or the user's default) workspace. Membership is enforced either way, and
	// so is the credential: its workspaces and the workspace's rule for agents.
	var workspaceID string
	if body.ParentID != nil {
		var pws string
		var trashed sql.NullString
		if err := s.db.QueryRow(`SELECT workspace_id, trashed_at FROM pages WHERE id = ?`, *body.ParentID).Scan(&pws, &trashed); err != nil || trashed.Valid {
			httpError(w, 400, "parent page not found")
			return
		}
		if !s.canWriteReq(r, *body.ParentID) {
			httpError(w, 403, "forbidden")
			return
		}
		workspaceID = pws
		if body.ViewID != "" {
			merged, err := s.propsInView(*body.ParentID, body.ViewID, s.viewerOf(r, body.ViewScope), json.RawMessage(props))
			if err != nil {
				httpErrorCode(w, 400, "view_not_in_database", err.Error())
				return
			}
			props = string(merged)
		} else if embedFilters != nil {
			pins, err := s.pinsForFilters(*body.ParentID, embedFilters)
			if err != nil {
				httpErrorCode(w, 400, "view_not_in_database", "A view only applies to a row made in a database.")
				return
			}
			merged, err := mergePins(pins, json.RawMessage(props))
			if err != nil {
				httpError(w, 400, err.Error())
				return
			}
			props = string(merged)
		}
	} else if inView {
		httpErrorCode(w, 400, "view_not_in_database", "A view only applies to a row made in a database.")
		return
	} else {
		workspaceID = body.WorkspaceID
		if workspaceID == "" {
			workspaceID = s.createWorkspaceFor(u)
		}
		if !s.isMember(userID, workspaceID) || !s.credentialMayEnter(u, workspaceID) {
			httpError(w, 403, "not a member of that workspace")
			return
		}
		if s.workspaceRole(userID, workspaceID) == "viewer" {
			httpErrorCode(w, 403, "workspace_read_only", "You can only read this workspace, so nothing can be created in it.")
			return
		}
	}
	anchor, side, placed := "", "", body.After != "" || body.Before != ""
	if placed {
		anchor, side, _ = placeSide(body.After, body.Before)
		var parent sql.NullString
		if body.ParentID != nil {
			parent = sql.NullString{String: *body.ParentID, Valid: true}
		}
		if err := s.checkAnchor(u, parent, workspaceID, anchor); err != nil {
			writePlaceError(w, err)
			return
		}
	}
	// A new row's Files & media values (the signed-in form among them) hold
	// this workspace's uploads only (spec 028, D2).
	if body.ParentID != nil {
		var initial map[string]json.RawMessage
		if json.Unmarshal([]byte(props), &initial) == nil {
			if err := s.checkFilesProps(*body.ParentID, workspaceID, initial); err != nil {
				httpErrorFrom(w, 400, err)
				return
			}
		}
	}
	id := newID()
	ts := now()
	var pos float64
	if err := s.db.QueryRow(`SELECT COALESCE(MAX(position), 0) + 1 FROM pages WHERE parent_id IS ?`, body.ParentID).Scan(&pos); err != nil {
		httpError(w, 500, err.Error())
		return
	}
	_, err = s.db.Exec(
		`INSERT INTO pages (id, parent_id, title, icon, content, position, created_at, updated_at, type, props, workspace_id, owner_id, visibility) VALUES (?, ?, ?, '', '[]', ?, ?, ?, ?, ?, ?, ?, 'workspace')`,
		id, body.ParentID, body.Title, pos, ts, ts, body.Type, props, workspaceID, userID,
	)
	if err != nil {
		httpError(w, 500, err.Error())
		return
	}
	// A row of a database starts in To-do in each status it was not given
	// (spec 016, FR-017). Nothing to do for a page outside a database.
	if body.ParentID != nil {
		if err := s.fillStatusDefaults(*body.ParentID, id); err != nil {
			httpError(w, 500, err.Error())
			return
		}
	}
	if body.Type == "collection" {
		if err := s.createDefaultCollection(id); err != nil {
			httpError(w, 500, err.Error())
			return
		}
	}
	if err := s.reindexPage(id); err != nil {
		httpError(w, 500, err.Error())
		return
	}
	p, err := s.getPage(id)
	if err != nil {
		httpError(w, 500, err.Error())
		return
	}
	if placed {
		// Quietly: page.created below is this page's first announcement. The
		// anchor was checked before the insert; if it went to the trash in
		// between, the page stays at the end rather than the create failing
		// with the page already made (a retry would make a second one).
		if _, wrote, err := s.placeQuietly(u, id, anchor, side, body.ViewID); err == nil && wrote {
			if p2, err := s.getPage(id); err == nil {
				p = p2
			}
		}
	}
	s.audit("human", userID, requestUser(r).Name, "create_page", id, workspaceID, body.Title)
	s.pagesChanged()
	s.rowChanged(id)
	s.fireWebhook("page.created", id)
	if inView {
		var matches bool
		if embedFilters != nil {
			matches, err = s.rowMatchesFilters(id, s.viewFiltersNow(*body.ParentID, embedFilters))
		} else {
			matches, err = s.rowMatchesView(id, *body.ParentID, body.ViewID, s.viewerOf(r, body.ViewScope))
		}
		if err != nil {
			httpError(w, 500, err.Error())
			return
		}
		writeJSON(w, withMatchesView(p, matches))
		return
	}
	writeJSON(w, p)
}

// querier is satisfied by both *sql.DB and *sql.Tx.
type querier interface {
	QueryRow(query string, args ...any) *sql.Row
	Query(query string, args ...any) (*sql.Rows, error)
	Exec(query string, args ...any) (sql.Result, error)
}

// isWithinSubtree reports whether candidate is rootID itself or one of its
// descendants. UNION (not UNION ALL) guarantees termination even if the tree
// ever ends up with a cycle.
func isWithinSubtree(q querier, rootID, candidate string) (bool, error) {
	var found int
	err := q.QueryRow(`
		WITH RECURSIVE sub(id) AS (
			SELECT id FROM pages WHERE id = ?
			UNION
			SELECT p.id FROM pages p JOIN sub ON p.parent_id = sub.id
		) SELECT COUNT(*) FROM sub WHERE id = ?`, rootID, candidate).Scan(&found)
	return found > 0, err
}

func subtreeIDs(q querier, rootID string) ([]string, error) {
	rows, err := q.Query(`
		WITH RECURSIVE sub(id) AS (
			SELECT id FROM pages WHERE id = ?
			UNION
			SELECT p.id FROM pages p JOIN sub ON p.parent_id = sub.id
		) SELECT id FROM sub`, rootID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var ids []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}

func placeholders(n int) string {
	return strings.TrimSuffix(strings.Repeat("?,", n), ",")
}

// validCover restricts covers to an empty value, a same-origin upload path, or
// a plain linear/radial gradient. This blocks a stored external url() that
// would otherwise fire a request (tracking beacon) for every viewer.
func validCover(c string) bool {
	if c == "" {
		return true
	}
	if strings.HasPrefix(c, "/files/") {
		return !strings.ContainsAny(c, "()'\"") // a plain upload path, no CSS funcs
	}
	if strings.HasPrefix(c, "gradient:") {
		body := strings.ToLower(c[len("gradient:"):])
		// Only gradient functions, no url()/expression()/imports.
		if strings.Contains(body, "url(") || strings.Contains(body, "image(") ||
			strings.Contains(body, "@") || strings.Contains(body, ";") {
			return false
		}
		return strings.Contains(body, "gradient(")
	}
	return false
}

func (s *Server) handleUpdatePage(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if !s.canWriteReq(r, id) {
		httpError(w, 404, "page not found")
		return
	}
	var body struct {
		Title       *string         `json:"title"`
		Icon        *string         `json:"icon"`
		Cover       *string         `json:"cover"`
		Content     json.RawMessage `json:"content"`
		Props       json.RawMessage `json:"props"`
		PropsPatch  json.RawMessage `json:"propsPatch"`
		ParentID    json.RawMessage `json:"parentId"`
		Position    *float64        `json:"position"`
		Visibility  *string         `json:"visibility"`
		IsTemplate  *bool           `json:"isTemplate"`
		Tags        *[]string       `json:"tags"`
		Description *string         `json:"description"`
		WorkspaceID *string         `json:"workspaceId"`
	}
	if err := decodeJSON(w, r, &body); err != nil {
		httpError(w, 400, "invalid JSON")
		return
	}
	// The editor writing back its own copy of the live document, as opposed to
	// a write that replaces it.
	materialize := r.URL.Query().Get("materialize") == "1"

	// Moving between workspaces: its own path, because the WHOLE subtree has to
	// come along and the parent link has to go (the parent stays in the old
	// workspace). A bare UPDATE workspace_id would separate database rows from
	// their database.
	if body.WorkspaceID != nil && *body.WorkspaceID != "" {
		n, err := s.moveSubtreeToWorkspace(requestUser(r).ID, id, *body.WorkspaceID,
			func(ws string) bool { return s.tokenReachesWorkspace(r, ws) })
		if err != nil {
			httpError(w, 400, err.Error())
			return
		}
		writeJSON(w, map[string]any{"ok": true, "moved": n, "workspaceId": *body.WorkspaceID})
		return
	}

	// A mutation to a trashed page is almost always a stale write racing a
	// delete; reject it so a concurrent edit can't resurrect on restore.
	// (Position-only writes are allowed so trash housekeeping still works.)
	if body.Title != nil || body.Icon != nil || body.Cover != nil ||
		len(body.Content) > 0 || len(body.Props) > 0 || len(body.PropsPatch) > 0 {
		var trashed sql.NullString
		if err := s.db.QueryRow(`SELECT trashed_at FROM pages WHERE id = ?`, id).Scan(&trashed); err == sql.ErrNoRows {
			httpError(w, 404, "page not found")
			return
		} else if err == nil && trashed.Valid {
			httpError(w, 409, "page is in the trash")
			return
		}
	}

	sets := []string{"updated_at = ?"}
	args := []any{now()}
	metaChanged := false
	auditProps := ""

	if body.IsTemplate != nil {
		v := 0
		if *body.IsTemplate {
			v = 1
		}
		sets = append(sets, "is_template = ?")
		args = append(args, v)
		metaChanged = true
	}

	if body.Title != nil {
		if err := checkTitle(*body.Title); err != nil {
			httpError(w, 400, err.Error())
			return
		}
		sets = append(sets, "title = ?")
		args = append(args, *body.Title)
		metaChanged = true
	}
	if body.Icon != nil {
		sets = append(sets, "icon = ?")
		args = append(args, *body.Icon)
		metaChanged = true
	}
	if body.Cover != nil {
		if !validCover(*body.Cover) {
			httpError(w, 400, "invalid cover")
			return
		}
		sets = append(sets, "cover = ?")
		args = append(args, *body.Cover)
		metaChanged = true
	}
	if body.Visibility != nil {
		v := *body.Visibility
		if v != "workspace" && v != "private" {
			httpError(w, 400, "visibility must be 'workspace' or 'private'")
			return
		}
		if v == "private" {
			if err := s.checkMakePrivate(requestUser(r).ID, id, s.pageWorkspace(id)); err != nil {
				httpErrorFrom(w, 403, err)
				return
			}
		}
		sets = append(sets, "visibility = ?")
		args = append(args, v)
		metaChanged = true
	}
	if body.Tags != nil {
		sets = append(sets, "tags = ?")
		args = append(args, string(normalizeTags(*body.Tags)))
		metaChanged = true
	}
	if body.Description != nil {
		d := trimDescription(*body.Description)
		sets = append(sets, "description = ?")
		args = append(args, d)
		metaChanged = true
	}
	if len(body.Content) > 0 {
		if !json.Valid(body.Content) {
			httpError(w, 400, "content is not valid JSON")
			return
		}
		// A body in the other shape than this instance's (spec 033). From an
		// editor's autosave, it is a tab of the other editor still open on
		// this copy: stored, the page would be one this copy's editor cannot
		// open, so it is refused, and what was typed is kept in the history,
		// as a save refused for doc_replaced is. From a script or an agent
		// over REST, it is converted, as the MCP writers do (agent parity).
		if !s.bodyFitsInstance(body.Content) {
			if materialize {
				s.keepRefusedShapeCopy(id, requestUser(r), string(body.Content))
				httpErrorCode(w, 409, "body_shape_mismatch", "this page was opened in the other version of nigari: reload it to edit it here")
				return
			}
			// Against what is stored, so the blocks the script left as it
			// read them keep everything they hold (storeEdited).
			var stored string
			s.db.QueryRow(`SELECT content FROM pages WHERE id = ?`, id).Scan(&stored)
			body.Content = s.storeEdited([]byte(stored), body.Content)
		}
		sets = append(sets, "content = ?")
		args = append(args, string(body.Content))
		// From outside the editor this replaces the document (see docgen.go);
		// the editor's own autosave is held to the generation it descends from.
		if !materialize {
			sets = append(sets, bumpDocGen)
		}
	}
	if len(body.Props) > 0 {
		if !json.Valid(body.Props) {
			httpError(w, 400, "props is not valid JSON")
			return
		}
		sets = append(sets, "props = ?")
		args = append(args, string(body.Props))
		metaChanged = true
	}

	// A new parent needs write permission on that parent AND the same workspace.
	// All that used to be checked was that it exists — so you could hang a page of
	// your own under somebody else's: in the target workspace it turned up in
	// database views, the Markdown export and the calendar feed, because those
	// list children without a permission check of their own. Inside one workspace
	// it was the way to hang a private page under a collection and show it to
	// every member.
	//
	// Before tx.Begin(): the connection limit is one, so a query inside an open
	// transaction would block itself.
	if len(body.ParentID) > 0 {
		if t := bytes.TrimSpace(body.ParentID); string(t) != "null" {
			var newParent string
			if json.Unmarshal(t, &newParent) == nil && newParent != "" {
				if !s.canWriteReq(r, newParent) {
					httpError(w, 400, "parent page not found")
					return
				}
				if s.pageWorkspace(newParent) != s.pageWorkspace(id) {
					httpError(w, 400, "a page can only be re-parented within its own workspace")
					return
				}
			}
		}
	}

	// A Files & media value holds this workspace's uploads only (spec 028, D2),
	// whether it comes as the whole props or as a patch. Before tx.Begin(), as
	// the parent check above.
	// A request that also moves the row is judged by the database it moves to.
	into := ""
	if len(body.ParentID) > 0 {
		var np string
		if json.Unmarshal(bytes.TrimSpace(body.ParentID), &np) == nil {
			into = np
		}
	}
	if len(body.Props) > 0 {
		if err := s.checkRowFilesJSON(id, into, body.Props); err != nil {
			httpErrorFrom(w, 400, err)
			return
		}
	}
	if len(body.PropsPatch) > 0 {
		if err := s.checkRowFilesJSON(id, into, body.PropsPatch); err != nil {
			httpErrorFrom(w, 400, err)
			return
		}
	}

	// Cycle check and update must be atomic: with concurrent moves a
	// check-then-act on separate statements can persist A<->B cycles.
	// The transaction holds the single DB connection until commit.
	tx, err := s.db.Begin()
	if err != nil {
		httpError(w, 500, err.Error())
		return
	}
	defer tx.Rollback()

	// Field-level props merge: only the changed keys are sent, so two devices
	// editing different properties of the same row don't clobber each other.
	// A key set to null deletes it.
	if len(body.PropsPatch) > 0 {
		var patch map[string]json.RawMessage
		if err := json.Unmarshal(body.PropsPatch, &patch); err != nil {
			httpError(w, 400, "propsPatch must be a JSON object")
			return
		}
		var current string
		if err := tx.QueryRow(`SELECT props FROM pages WHERE id = ?`, id).Scan(&current); err != nil {
			httpError(w, 404, "page not found")
			return
		}
		mergedJSON, diff, err := mergePropsPatch(current, patch)
		if err != nil {
			httpError(w, 500, err.Error())
			return
		}
		sets = append(sets, "props = ?")
		args = append(args, mergedJSON)
		metaChanged = true

		// Record WHAT changed, not just that something did.
		//
		// This used to write nothing at all, and that had a consequence nobody
		// would guess: the "last activity" column reads the person from the
		// newest log entry, so a property edited in the browser moved the time
		// and left the previous person's name standing. The column named the
		// wrong human, which is worse than naming nobody.
		//
		// It also means the log finally covers the ordinary case — somebody
		// moves a card on a board — and that a change made in the browser can
		// be taken back the same way an agent's can.
		auditProps = diff
	}

	if len(body.ParentID) > 0 {
		trimmed := bytes.TrimSpace(body.ParentID)
		if string(trimmed) == "null" {
			sets = append(sets, "parent_id = NULL")
		} else {
			var parentID string
			if err := json.Unmarshal(trimmed, &parentID); err != nil {
				httpError(w, 400, "parentId must be a string or null")
				return
			}
			if parentID == id {
				httpError(w, 400, "a page cannot be its own parent")
				return
			}
			within, err := isWithinSubtree(tx, id, parentID)
			if err != nil {
				httpError(w, 500, err.Error())
				return
			}
			if within {
				httpError(w, 400, "cannot move a page into its own subtree")
				return
			}
			var exists int
			if err := tx.QueryRow(`SELECT COUNT(*) FROM pages WHERE id = ? AND trashed_at IS NULL`, parentID).Scan(&exists); err != nil || exists == 0 {
				httpError(w, 400, "parent page not found")
				return
			}
			sets = append(sets, "parent_id = ?")
			args = append(args, parentID)
		}
		metaChanged = true
	}
	if body.Position != nil {
		sets = append(sets, "position = ?")
		args = append(args, *body.Position)
		metaChanged = true
	}

	args = append(args, id)
	where := " WHERE id = ?"
	guarded := materialize && len(body.Content) > 0
	if guarded {
		clause, more, ok := materializeGuard(r)
		if !ok {
			httpError(w, 400, "gen must be a number")
			return
		}
		where += clause
		args = append(args, more...)
	}
	// The body an outside write replaces, for the open editor that applies it
	// (outsideWrite, spec 030). Read in the transaction: the same connection.
	var before string
	outside := len(body.Content) > 0 && !materialize
	if outside {
		tx.QueryRow(`SELECT content FROM pages WHERE id = ?`, id).Scan(&before)
	}
	res, err := tx.Exec("UPDATE pages SET "+strings.Join(sets, ", ")+where, args...)
	if err != nil {
		httpError(w, 500, err.Error())
		return
	}
	if n, _ := res.RowsAffected(); n == 0 {
		if guarded {
			// The page exists (checked above): the copy is of a document that
			// has been replaced since, and writing it would undo the
			// replacement. What was typed into it goes to the page history
			// instead; out of the transaction first, there is one connection.
			tx.Rollback()
			if s.autosaveCatchingUp(r, id) && s.holdCatchingUp(id, requestUser(r), string(body.Content)) {
				// An outside write is on its way to this editor's live
				// document (docgen.go, door 1): what it typed is there, and
				// it saves again once it hears the new generation. The body
				// is held on the room in case a reset discards the live
				// document first (holdCatchingUp).
				httpErrorCode(w, 409, "doc_catching_up",
					"an outside change is still reaching this editor; the page saves again once it has arrived")
				return
			}
			s.keepRefusedCopy(id, requestUser(r), string(body.Content))
			httpErrorCode(w, 409, "doc_replaced",
				"this page was replaced since the editor loaded it, so this copy was kept in its history instead of saved; reload the page")
			return
		}
		httpError(w, 404, "page not found")
		return
	}
	// The pair for the open editors, read before the commit so it is this
	// write's and not the next one's (outsideAfter).
	var change outsideChange
	if outside {
		if change, err = outsideAfter(tx, id, before); err != nil {
			httpError(w, 500, err.Error())
			return
		}
	}
	if err := tx.Commit(); err != nil {
		httpError(w, 500, err.Error())
		return
	}
	if guarded {
		s.savedLive(id)
	}
	// Content writes from outside the editor (API/MCP) reach the open editors
	// as a live change; the editor's own materialization passes
	// ?materialize=1 and never comes here. Before reindexing, which can fail
	// and return: a write that never reaches outsideWrite holds up the queue.
	if outside {
		s.outsideWrite(id, change)
	}
	// After the commit, never inside it: the server holds ONE database
	// connection, and a write issued while the transaction is open deadlocks it.
	if auditProps != "" {
		u := requestUser(r)
		s.auditChanges("human", u.ID, u.Name, "set_properties", id, s.pageWorkspace(id), "", auditProps)
	}
	if body.Title != nil || len(body.Content) > 0 || len(body.Props) > 0 {
		if err := s.reindexPage(id); err != nil {
			httpError(w, 500, err.Error())
			return
		}
	}
	// Snapshot a version-history entry on any content write (throttled inside).
	if len(body.Content) > 0 {
		u := requestUser(r)
		s.snapshotRevision(id, u.ID, u.Name)
	}
	if metaChanged {
		s.pagesChanged()
		// If this page is a database row, the boards showing it have to move the
		// card themselves — a person editing a property should not have to tell
		// the other browsers to reload.
		s.rowChanged(id)
	}
	// One event for a save, whether the body changed, the metadata did, or both
	// — a receiver wants "this page changed", not our internal split.
	if len(body.Content) > 0 || metaChanged {
		s.fireWebhook("page.updated", id)
	}
	p, err := s.getPage(id)
	if err != nil {
		httpError(w, 500, err.Error())
		return
	}
	writeJSON(w, p)
}

// mergePropsPatch applies a field-level props patch to a page's stored props:
// the keys sent replace theirs, a key set to null is removed, the others stay.
// diff is what the activity log records for it ("" when nothing changed).
// Shared by PATCH /api/pages/{id} (propsPatch) and the place route, which
// takes the same patch for a row dragged into another group (spec 024, R4).
func mergePropsPatch(current string, patch map[string]json.RawMessage) (merged string, diff string, err error) {
	next := map[string]json.RawMessage{}
	json.Unmarshal([]byte(current), &next)
	before := map[string]json.RawMessage{}
	json.Unmarshal([]byte(current), &before)
	for k, v := range patch {
		if string(v) == "null" {
			delete(next, k)
		} else {
			next[k] = v
		}
	}
	b, err := json.Marshal(next)
	if err != nil {
		return "", "", err
	}
	if d := propsDiff(before, patch); len(d) > 0 {
		if db, err := json.Marshal(d); err == nil {
			diff = string(db)
		}
	}
	return string(b), diff, nil
}

// handleReindexSiblings renumbers a parent's children to 1,2,3,… so the
// float midpoint scheme (position = (a+b)/2) can't exhaust f64 precision under
// heavy reordering. The client calls this when a computed gap gets too small.
func (s *Server) handleReindexSiblings(w http.ResponseWriter, r *http.Request) {
	var body struct {
		ParentID    *string `json:"parentId"`
		WorkspaceID string  `json:"workspaceId"`
	}
	if err := decodeJSON(w, r, &body); err != nil {
		httpError(w, 400, "invalid JSON")
		return
	}
	// This endpoint had no check at all: with parentId=null it matched
	// `parent_id IS NULL` and so rewrote the order of EVERY root page on the
	// WHOLE instance — for any signed-in account, across all workspaces. Below a
	// page it needs write permission on that page; at the top level it is narrowed
	// to your own workspace.
	me := requestUser(r)
	var wsFilter string
	if body.ParentID != nil {
		if !s.canWriteReq(r, *body.ParentID) {
			httpError(w, 404, "page not found")
			return
		}
	} else {
		wsFilter = strings.TrimSpace(body.WorkspaceID)
		if wsFilter == "" {
			wsFilter = s.defaultWorkspaceFor(me)
		}
		if !s.isMember(me.ID, wsFilter) || !s.credentialMayEnter(me, wsFilter) {
			httpError(w, 404, "workspace not found")
			return
		}
		// Reordering the top level rewrites every root page's position: a write.
		if !s.mayCreateIn(me, wsFilter) {
			httpErrorCode(w, 403, "workspace_read_only", "You can only read this workspace, so its pages cannot be reordered.")
			return
		}
	}
	tx, err := s.db.Begin()
	if err != nil {
		httpError(w, 500, err.Error())
		return
	}
	defer tx.Rollback()

	rows, err := tx.Query(`SELECT id FROM pages WHERE parent_id IS ? AND trashed_at IS NULL
		AND (? = '' OR workspace_id = ?) ORDER BY position, created_at, id`, body.ParentID, wsFilter, wsFilter)
	if err != nil {
		httpError(w, 500, err.Error())
		return
	}
	var ids []string
	for rows.Next() {
		var id string
		if rows.Scan(&id) == nil {
			ids = append(ids, id)
		}
	}
	rows.Close()
	for i, id := range ids {
		if _, err := tx.Exec(`UPDATE pages SET position = ? WHERE id = ?`, float64(i+1), id); err != nil {
			httpError(w, 500, err.Error())
			return
		}
	}
	if err := tx.Commit(); err != nil {
		httpError(w, 500, err.Error())
		return
	}
	s.pagesChanged()
	writeJSON(w, map[string]int{"reindexed": len(ids)})
}

// reindexPage refreshes the full-text index for a single page.
//
// The old entry is found by the rowid recorded when it was written. `id` is an
// UNINDEXED column, so `DELETE … WHERE id = ?` read every entry in the index:
// each save cost time in proportion to the whole instance's text, about 25 ms
// a save at 5k pages and growing (#75, found by the spec 002 benchmarks). The
// id check stays beside the rowid, so a rowid FTS5 has handed out again after
// a bulk delete never removes another page's entry.
func (s *Server) reindexPage(id string) error {
	var ftsRowid sql.NullInt64
	s.db.QueryRow(`SELECT fts_rowid FROM pages WHERE id = ?`, id).Scan(&ftsRowid)
	if ftsRowid.Valid {
		if _, err := s.db.Exec(`DELETE FROM pages_fts WHERE rowid = ? AND id = ?`, ftsRowid.Int64, id); err != nil {
			return err
		}
		s.db.Exec(`UPDATE pages SET fts_rowid = NULL WHERE id = ?`, id)
	}
	var title, content string
	var trashedAt sql.NullString
	err := s.db.QueryRow(`SELECT title, content, trashed_at FROM pages WHERE id = ?`, id).Scan(&title, &content, &trashedAt)
	if err == sql.ErrNoRows {
		return nil
	}
	if err != nil {
		return err
	}
	// Keep the outgoing-links index in sync with the current content.
	s.updateLinks(id, content, trashedAt.Valid)
	if trashedAt.Valid {
		// In the trash: clear the passages, or the page keeps turning up in
		// the passage-based search.
		s.reindexChunks(id, "", "", nil, true)
		return nil
	}
	// Refresh the notes-list preview (snippet + first image) alongside the index.
	sn, th := extractSnippetAndThumb([]byte(content))
	s.db.Exec(`UPDATE pages SET snippet = ?, thumb = ? WHERE id = ?`, sn, th, id)
	body := extractText([]byte(content))
	var props, parentID string
	if s.db.QueryRow(`SELECT props, COALESCE(parent_id, NULLIF(template_of, ''), '') FROM pages WHERE id = ?`, id).Scan(&props, &parentID) == nil {
		body += " " + extractPropsText([]byte(props))
		// The uploads its Files & media values hold (spec 028, D3).
		s.recordRowFiles(id, parentID, props)
	}
	// Attached file texts (e.g. extracted PDFs) are searchable under the page.
	if rows, err := s.db.Query(`SELECT text FROM file_texts WHERE page_id = ?`, id); err == nil {
		for rows.Next() {
			var t string
			if rows.Scan(&t) == nil {
				body += " " + t
			}
		}
		rows.Close()
	}
	// Strip the snippet highlight markers so page content can never inject
	// fake <mark> tags into search results.
	clean := strings.NewReplacer("\x01", "", "\x02", "")
	res, err := s.db.Exec(`INSERT INTO pages_fts (id, title, body) VALUES (?, ?, ?)`,
		id, clean.Replace(title), clean.Replace(body))
	if err != nil {
		return err
	}
	if rowid, err := res.LastInsertId(); err == nil {
		s.db.Exec(`UPDATE pages SET fts_rowid = ? WHERE id = ?`, rowid, id)
	}
	// Passages in the same breath (see chunks.go). A failure here may not make the
	// page indexing fail — the full-text search is the foundation, the passages
	// are the refinement.
	var wsID string
	s.db.QueryRow(`SELECT workspace_id FROM pages WHERE id = ?`, id).Scan(&wsID)
	if err := s.reindexChunks(id, wsID, clean.Replace(title), []byte(content), false); err != nil {
		log.Printf("reindexChunks %s: %v", id, err)
	}
	return nil
}

func (s *Server) handleDeletePage(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if !s.canWriteReq(r, id) {
		httpError(w, 404, "page not found")
		return
	}
	if r.URL.Query().Get("permanent") != "1" {
		// Already in the trash is a success here: a stale tab (the page went
		// along with its parent in another tab) asks for what is already done,
		// and the sidebar and boards send this without checking first. An
		// agent is told instead, because it reports what it did.
		if _, err := s.trashTree(id); err != nil && !errors.Is(err, errAlreadyTrashed) {
			httpError(w, treeErrStatus(err), err.Error())
			return
		} else if err != nil {
			writeJSON(w, map[string]bool{"ok": true})
			return
		}
		s.audit("human", requestUser(r).ID, requestUser(r).Name, "trash_page", id, s.pageWorkspace(id), "")
		writeJSON(w, map[string]bool{"ok": true})
		return
	}
	s.audit("human", requestUser(r).ID, requestUser(r).Name, "delete_page", id, s.pageWorkspace(id), "")
	tx, err := s.db.Begin()
	if err != nil {
		httpError(w, 500, err.Error())
		return
	}
	defer tx.Rollback()

	ids, err := subtreeIDs(tx, id)
	if err != nil {
		httpError(w, 500, err.Error())
		return
	}
	if len(ids) == 0 {
		httpError(w, 404, "page not found")
		return
	}
	idArgs := make([]any, len(ids))
	for i, v := range ids {
		idArgs[i] = v
	}
	// Explicitly clear extracted file text for the subtree: older DBs may
	// predate the file_texts foreign key, so CASCADE can't be relied on.
	if _, err := tx.Exec(`DELETE FROM file_texts WHERE page_id IN (`+placeholders(len(ids))+`)`, idArgs...); err != nil {
		httpError(w, 500, err.Error())
		return
	}
	// chunks_fts is virtual and knows no cascade — otherwise the passages of the
	// deleted pages would stay in the search index and return hits on text that
	// no longer exists.
	if _, err := tx.Exec(`DELETE FROM chunks_fts WHERE chunk_id IN
		(SELECT id FROM page_chunks WHERE page_id IN (`+placeholders(len(ids))+`))`, idArgs...); err != nil {
		httpError(w, 500, err.Error())
		return
	}
	if _, err := tx.Exec(`DELETE FROM pages WHERE id = ?`, id); err != nil {
		httpError(w, 500, err.Error())
		return
	}
	if _, err := tx.Exec(`DELETE FROM pages_fts WHERE id IN (`+placeholders(len(ids))+`)`, idArgs...); err != nil {
		httpError(w, 500, err.Error())
		return
	}
	if err := tx.Commit(); err != nil {
		httpError(w, 500, err.Error())
		return
	}
	s.pagesGone(ids)
	writeJSON(w, map[string]bool{"ok": true})
}

// Trash and restore, for the browser and for agents alike (#1141). The MCP
// tool once had copies of its own: its restore brought back the page alone
// and left every sub-page in the trash, its trash told no webhook and no open
// board, and trashing a page already in the trash answered "Moved". One
// function per direction keeps the two doors from drifting apart again.

var (
	errTreeNotFound   = errors.New("page not found")
	errAlreadyTrashed = errors.New("page is already in the trash")
	errNotTrashed     = errors.New("page is not in the trash")
)

// parentTrashedError refuses to restore a page whose parent is still in the
// trash (#1143). Restoring it used to clear its parent link, so a row restored
// before its database became a loose page for good: once the database came
// back, the row was no longer one of its rows and never showed on its board
// again. Notion refuses the same way. The parent's title is carried so the
// person and the agent are told which page to restore first.
type parentTrashedError struct {
	parentID, title string
}

// Error is the English for curl and scripts. The browser builds its own from
// the title (an empty one becomes its own word for Untitled), and an agent is
// given the parent's id alone (treeErrForAgent): a title is text a person
// wrote, and an error message is no place for it unframed.
func (e *parentTrashedError) Error() string {
	title := e.title
	if title == "" {
		title = "Untitled"
	}
	return fmt.Sprintf("restore %q first: this page belongs inside it, and it is still in the trash", title)
}

// treeErrStatus is the HTTP status of trashTree's and restoreTree's errors.
func treeErrStatus(err error) int {
	switch {
	case errors.Is(err, errTreeNotFound):
		return 404
	case errors.Is(err, errAlreadyTrashed), errors.Is(err, errNotTrashed):
		return 400
	}
	var pt *parentTrashedError
	if errors.As(err, &pt) {
		return 409
	}
	return 500
}

// trashTree moves a page and its sub-pages to the trash and returns the ids
// that moved, the page first. Sub-pages already in the trash keep their own
// timestamp: one shared timestamp marks this batch, so restoreTree can
// un-trash exactly the pages that were trashed together.
func (s *Server) trashTree(id string) ([]string, error) {
	tx, err := s.db.Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	var trashedAt sql.NullString
	if err := tx.QueryRow(`SELECT trashed_at FROM pages WHERE id = ?`, id).Scan(&trashedAt); err == sql.ErrNoRows {
		return nil, errTreeNotFound
	} else if err != nil {
		return nil, err
	}
	if trashedAt.Valid {
		return nil, errAlreadyTrashed
	}
	ids, err := subtreeIDs(tx, id)
	if err != nil {
		return nil, err
	}
	moved, err := idsWhere(tx, ids, `trashed_at IS NULL`)
	if err != nil {
		return nil, err
	}
	ts := now()
	args := append([]any{ts, ts}, anyArgs(moved)...)
	if _, err := tx.Exec(`UPDATE pages SET trashed_at = ?, updated_at = ? WHERE id IN (`+placeholders(len(moved))+`)`, args...); err != nil {
		return nil, err
	}
	if _, err := tx.Exec(`DELETE FROM pages_fts WHERE id IN (`+placeholders(len(moved))+`)`, anyArgs(moved)...); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	s.pagesGone(moved)
	return moved, nil
}

// pagesGone tells everyone watching that pages were trashed or deleted.
func (s *Server) pagesGone(ids []string) {
	// Kick live editors of any page in the subtree so they don't keep
	// editing a trashed/deleted page.
	for _, pid := range ids {
		s.collab.reset(pid)
	}
	s.pagesChanged()
	// And the DATABASE the page belonged to, if any. Creating and updating have
	// always named it; trashing did not — so a board on a second screen kept
	// showing the card of a row that was already gone, until somebody reloaded.
	// The whole subtree, because a database can sit inside the part being
	// thrown away.
	for _, pid := range ids {
		s.rowChanged(pid)
	}
	// One event per page in the subtree: a receiver filtering on a single page
	// would otherwise never hear that it went, because only the root was named.
	for _, pid := range ids {
		s.fireWebhook("page.trashed", pid)
	}
}

// restoreTree brings a page back out of the trash with every sub-page of the
// same trash batch, and returns the ids that came back, the page first.
// Sub-pages trashed separately (earlier) keep their own trashed_at and stay in
// the trash. A page whose parent is still in the trash is refused
// (parentTrashedError): the parent comes back first. Only a parent that is
// gone for good sends the page to the top level.
func (s *Server) restoreTree(id string) ([]string, error) {
	tx, err := s.db.Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	var parentID, trashedAt sql.NullString
	err = tx.QueryRow(`SELECT parent_id, trashed_at FROM pages WHERE id = ?`, id).Scan(&parentID, &trashedAt)
	if err == sql.ErrNoRows {
		return nil, errTreeNotFound
	}
	if err != nil {
		return nil, err
	}
	if !trashedAt.Valid {
		return nil, errNotTrashed
	}
	var newParent any
	if parentID.Valid {
		var title string
		var parentTrashed sql.NullString
		switch err := tx.QueryRow(`SELECT title, trashed_at FROM pages WHERE id = ?`, parentID.String).Scan(&title, &parentTrashed); {
		case err == sql.ErrNoRows:
			// Gone for good: the top level is the only place left.
		case err != nil:
			return nil, err
		case parentTrashed.Valid:
			return nil, &parentTrashedError{parentID: parentID.String, title: title}
		default:
			newParent = parentID.String
		}
	}
	ids, err := subtreeIDs(tx, id)
	if err != nil {
		return nil, err
	}
	back, err := idsWhere(tx, ids, `trashed_at = ?`, trashedAt.String)
	if err != nil {
		return nil, err
	}
	args := append([]any{now()}, anyArgs(back)...)
	if _, err := tx.Exec(`UPDATE pages SET trashed_at = NULL, updated_at = ? WHERE id IN (`+placeholders(len(back))+`)`, args...); err != nil {
		return nil, err
	}
	if _, err := tx.Exec(`UPDATE pages SET parent_id = ? WHERE id = ?`, newParent, id); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	// The restore is committed: a page that fails to reindex is logged, not
	// reported as a failed restore (the caller would retry and be told "not
	// in the trash"), and the rest still get indexed and announced.
	for _, pid := range back {
		if err := s.reindexPage(pid); err != nil {
			log.Printf("restore: reindex %s: %v", pid, err)
		}
	}
	s.pagesChanged()
	// Same on the way back: a restored row has to reappear on an open board.
	for _, pid := range back {
		s.rowChanged(pid)
	}
	return back, nil
}

// idsWhere keeps the ids (in their order) whose page matches cond. ids is
// never empty here: it always holds at least the page itself.
func idsWhere(q querier, ids []string, cond string, condArgs ...any) ([]string, error) {
	rows, err := q.Query(`SELECT id FROM pages WHERE `+cond+` AND id IN (`+placeholders(len(ids))+`)`, append(condArgs, anyArgs(ids)...)...)
	if err != nil {
		return nil, err
	}
	match := map[string]bool{}
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return nil, err
		}
		match[id] = true
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}
	out := make([]string, 0, len(match))
	for _, id := range ids {
		if match[id] {
			out = append(out, id)
		}
	}
	return out, nil
}

func anyArgs(ids []string) []any {
	out := make([]any, len(ids))
	for i, v := range ids {
		out[i] = v
	}
	return out
}

func (s *Server) handleRestorePage(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if !s.canWriteReq(r, id) {
		httpError(w, 404, "page not found")
		return
	}
	_, err := s.restoreTree(id)
	if err != nil {
		var pt *parentTrashedError
		if errors.As(err, &pt) {
			// The browser names the parent in the reader's own language.
			httpErrorData(w, 409, "parent_in_trash", err.Error(), map[string]any{"parent": pt.title, "parent_id": pt.parentID})
			return
		}
		httpError(w, treeErrStatus(err), err.Error())
		return
	}
	// A restore was never logged, so the log showed a page going to the trash
	// and then simply being there again (#1142). An agent's restore is logged
	// with the same action (agentAuditEntry).
	s.audit("human", requestUser(r).ID, requestUser(r).Name, "restore_page", id, s.pageWorkspace(id), "")
	writeJSON(w, map[string]bool{"ok": true})
}

type searchResult struct {
	ID      string `json:"id"`
	Title   string `json:"title"`
	Icon    string `json:"icon"`
	Snippet string `json:"snippet"`
	// Heading: the heading path of the passage that matched, for example
	// "Contract › Termination". Empty when the hit comes from the fallback or
	// sits under no heading at all.
	Heading string `json:"heading,omitempty"`
}

func (s *Server) handleSearch(w http.ResponseWriter, r *http.Request) {
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	results := []searchResult{}
	if q == "" {
		writeJSON(w, results)
		return
	}
	match := ftsMatch(q)

	userID := requestUser(r).ID
	ws := s.scopeWorkspacesFor(requestUser(r), s.visibleWorkspaces(userID))
	if len(ws) == 0 {
		writeJSON(w, results)
		return
	}
	wargs := make([]any, 0, len(ws)+1)
	wargs = append(wargs, match)
	for _, v := range ws {
		wargs = append(wargs, v)
	}
	// The search runs over the PASSAGES, not over whole pages (see chunks.go):
	// the excerpt then comes from the paragraph that actually matches, and carries
	// its heading path along.
	//
	// Fetching in rounds rather than 40 at once: the canRead filter below throws
	// hits away, and with a fixed LIMIT the list stayed short as soon as a
	// workspace held many private pages belonging to other people — you got four
	// results and believed there were no more.
	results = s.searchChunks(userID, match, ws, 20)
	// Fallback: if the passage search finds nothing, the old page search counts.
	// It is the foundation; a mistake in the cutting may not make content
	// unfindable.
	if len(results) == 0 {
		results = s.searchPagesFallback(userID, match, ws, 20)
	}
	writeJSON(w, results)
}

// searchChunks searches the passages and returns the BEST one per page.
//
// The de-duplication happens in Go and not in SQL: `GROUP BY page_id` would
// upset the ranking, because FTS5 only guarantees its ordering on the outer
// query. Since the rows arrive ranked anyway, the first hit per page is the
// best one.
func (s *Server) searchChunks(userID, match string, ws []string, want int) []searchResult {
	out := []searchResult{}
	seen := map[string]bool{}
	args := make([]any, 0, len(ws)+1)
	args = append(args, match)
	for _, v := range ws {
		args = append(args, v)
	}
	for offset, round := 0, 0; len(out) < want && round < 8; round++ {
		qArgs := append([]any{}, args...)
		// On the read pool (#84): a search over a common word ranks every hit,
		// and on the writer's connection that held up every save meanwhile.
		//
		// Joined by the FTS rowid that page_chunks records, through its index,
		// and in this order. Joined by chunk_id instead, every hit read its
		// UNINDEXED chunk_id back out of the index's content table: a common
		// word at 20k pages spent 118 ms of 141 on that join alone (#78). The
		// CROSS JOIN pins the order, because left to itself the planner started
		// from page_chunks and ran the MATCH once per passage, which took
		// minutes.
		rows, err := s.rdb.Query(`
			SELECT c.page_id, p.title, p.icon, c.heading,
			       snippet(chunks_fts, 3, char(1), char(2), '…', 18)
			FROM chunks_fts
			CROSS JOIN page_chunks c ON c.fts_rowid = chunks_fts.rowid
			CROSS JOIN pages p ON p.id = c.page_id
			WHERE chunks_fts MATCH ? AND p.trashed_at IS NULL
			  AND c.workspace_id IN (`+placeholders(len(ws))+`)
			ORDER BY bm25(chunks_fts, 0.0, 5.0, 3.0, 1.0)
			LIMIT 60 OFFSET `+strconv.Itoa(offset), qArgs...)
		if err != nil {
			return out
		}
		// Drain the cursor BEFORE any canRead query. canRead runs on the writer,
		// so this no longer deadlocks, but a cursor held across 60 permission
		// checks would tie up a read connection for all of them.
		var cand []searchResult
		for rows.Next() {
			var res searchResult
			if rows.Scan(&res.ID, &res.Title, &res.Icon, &res.Heading, &res.Snippet) == nil {
				cand = append(cand, res)
			}
		}
		rows.Close()
		for _, res := range cand {
			if len(out) >= want {
				break
			}
			if seen[res.ID] {
				continue
			}
			if s.canRead(userID, res.ID) {
				seen[res.ID] = true
				out = append(out, res)
			}
		}
		if len(cand) < 60 {
			break
		}
		offset += 60
	}
	return out
}

// searchPagesFallback is the old, page-by-page search.
func (s *Server) searchPagesFallback(userID, match string, ws []string, want int) []searchResult {
	out := []searchResult{}
	args := make([]any, 0, len(ws)+1)
	args = append(args, match)
	for _, v := range ws {
		args = append(args, v)
	}
	for offset, round := 0, 0; len(out) < want && round < 8; round++ {
		qArgs := append([]any{}, args...)
		// On the read pool, like the passage search above.
		rows, err := s.rdb.Query(`
			SELECT p.id, p.title, p.icon, snippet(pages_fts, 2, char(1), char(2), '…', 14)
			FROM pages_fts JOIN pages p ON p.id = pages_fts.id
			WHERE pages_fts MATCH ? AND p.trashed_at IS NULL AND p.workspace_id IN (`+placeholders(len(ws))+`)
			ORDER BY bm25(pages_fts, 0.0, 5.0, 1.0)
			LIMIT 60 OFFSET `+strconv.Itoa(offset), qArgs...)
		if err != nil {
			return out
		}
		var cand []searchResult
		for rows.Next() {
			var res searchResult
			if rows.Scan(&res.ID, &res.Title, &res.Icon, &res.Snippet) == nil {
				cand = append(cand, res)
			}
		}
		rows.Close()
		for _, res := range cand {
			if len(out) >= want {
				break
			}
			if s.canRead(userID, res.ID) {
				out = append(out, res)
			}
		}
		if len(cand) < 60 {
			break
		}
		offset += 60
	}
	return out
}

func (s *Server) handleUpload(w http.ResponseWriter, r *http.Request) {
	// Admin-configurable per-file cap (default 50 MiB).
	maxUploadSize := s.maxUploadBytes()
	r.Body = http.MaxBytesReader(w, r.Body, maxUploadSize+1<<20) // +1MiB for multipart overhead
	if err := r.ParseMultipartForm(maxUploadSize); err != nil {
		// Distinguish "too big" (413) from a malformed body (400) so the client
		// can show a precise message.
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) || strings.Contains(err.Error(), "too large") {
			httpError(w, http.StatusRequestEntityTooLarge, fmt.Sprintf("file too large: max %d MB", maxUploadSize>>20))
		} else {
			httpError(w, 400, "upload malformed")
		}
		return
	}
	// If attaching to a page, require write access to it.
	if pageID := r.URL.Query().Get("page"); pageID != "" && !s.canWriteReq(r, pageID) {
		httpError(w, 403, "forbidden")
		return
	}
	file, header, err := r.FormFile("file")
	if err != nil {
		httpError(w, 400, "missing file field")
		return
	}
	defer file.Close()

	name := newID() + sanitizeExt(header)
	path := filepath.Join(s.dataDir, "files", name)
	dst, err := os.Create(path)
	if err != nil {
		httpError(w, 500, err.Error())
		return
	}
	defer dst.Close()
	if _, err := io.Copy(dst, file); err != nil {
		httpError(w, 500, err.Error())
		return
	}
	// PDFs attached to a page become searchable under that page.
	if strings.HasSuffix(name, ".pdf") {
		if pageID := r.URL.Query().Get("page"); pageID != "" {
			s.indexFileText(name, pageID, extractPDFText(path))
		}
	}
	// The file index (W125). header.Filename is the only place the human name
	// survives — the stored name is an opaque id.
	s.recordFile(name, r.URL.Query().Get("page"), filepath.Base(header.Filename))
	writeJSON(w, map[string]string{"url": "/files/" + name})
}

func sanitizeExt(h *multipart.FileHeader) string {
	ext := strings.ToLower(filepath.Ext(h.Filename))
	clean := strings.Builder{}
	for _, c := range ext {
		if (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '.' {
			clean.WriteRune(c)
		}
	}
	e := clean.String()
	if len(e) > 12 || e == "." {
		return ""
	}
	return e
}
