package server

// Tool annotations (MCP ToolAnnotations: title, readOnlyHint,
// destructiveHint, idempotentHint, openWorldHint), #1145.
//
// Without them every client applied the spec's most cautious defaults: every
// tool counted as a possibly destructive, non-idempotent,
// open-world write. Clients asked permission for a search as for a trash,
// Claude Code never retried a read after a dropped connection, and the
// Claude and ChatGPT connector directories refuse a server whose tools carry
// none (found by an mcptest report on the owner's instance, 2026-11-29).
//
// readOnlyHint is not written here: it is derived from readTools, the list
// that refuses read-only tokens in mcpCall, so a tool cannot be advertised as
// read-only while the gate treats it as a write, or the other way round.
// The three tools whose action decides (revisions, comments,
// database_templates) are not in readTools and so are not read-only: they
// can write.
//
// Hints are advice to clients, never a gate: nigari's own checks decide what
// a call may do whatever a client makes of them. Two things the hints leave
// out on purpose: a read tool called with a page_id still refreshes the
// caller's own presence there (bookkeeping, not a change to anyone's data),
// and a write may fire a webhook an admin configured (the admin's reach, not
// the tool's).

// mcpToolHint is what readTools cannot tell: a person-readable title, and for
// a tool that writes whether it can remove or overwrite something
// (destructive) and whether repeating the same call changes nothing more
// (idempotent). The spec's meaning of destructive is "not only additive":
// trashing counts although the trash keeps the page, because the page leaves
// where people look for it.
type mcpToolHint struct {
	title       string
	destructive bool
	idempotent  bool
}

var mcpToolHints = map[string]mcpToolHint{
	// Reading.
	"list":              {title: "List pages, templates, tags and more"},
	"search":            {title: "Search pages"},
	"get_page":          {title: "Read a page"},
	"query_rows":        {title: "Query database rows"},
	"get_collection":    {title: "Read a database's properties and views"},
	"get_links":         {title: "Read links between pages"},
	"whoami":            {title: "Who am I"},
	"get_workspace":     {title: "Read a workspace and its rules"},
	"get_permissions":   {title: "Check permissions on a page"},
	"get_import_status": {title: "Check an import's progress"},

	// Only adding: a new page, row, database, file, note or copy.
	"create_page":      {title: "Create a page"},
	"create_rows":      {title: "Create database rows"},
	"create_database":  {title: "Create a database"},
	"duplicate_page":   {title: "Duplicate a page"},
	"save_as_template": {title: "Save a page as a template"},
	"embed_database":   {title: "Embed a database in a page"},
	"upload_file":      {title: "Upload a file"},
	"import_url":       {title: "Import records from a URL"},
	"note":             {title: "Leave a note on a page"},

	// Changing or removing what is there.
	"update_page":             {title: "Update a page's title, icon or place", destructive: true, idempotent: true},
	"write_content":           {title: "Write a page's content", destructive: true},
	"set_properties":          {title: "Set a row's property values", destructive: true, idempotent: true},
	"update_schema":           {title: "Change a database's properties", destructive: true},
	"set_view":                {title: "Create or change a database view", destructive: true},
	"delete_view":             {title: "Delete a database view", destructive: true, idempotent: true},
	"set_trashed":             {title: "Move a page to the trash or restore it", destructive: true, idempotent: true},
	"set_sharing":             {title: "Share a page by public link", destructive: true},
	"revisions":               {title: "Page history and restore", destructive: true},
	"comments":                {title: "Read and write comments", destructive: true},
	"delete_comment":          {title: "Delete a comment", destructive: true, idempotent: true},
	"database_templates":      {title: "Manage a database's templates", destructive: true},
	"workspace":               {title: "Create or change a workspace", destructive: true},
	"working_on":              {title: "Say what you are working on", destructive: true, idempotent: true},
	"propose_workspace_rules": {title: "Propose workspace rules", destructive: true, idempotent: true},
}

// mcpOpenWorld are the tools that reach outside this nigari: import_url
// fetches a public URL. Every other tool touches only nigari's own data.
var mcpOpenWorld = map[string]bool{"import_url": true}

// annotateMCPTools writes each tool's title and annotations into the
// catalogue. A tool without an entry is left unlabelled rather than stop the
// server; TestEveryToolIsAnnotated fails on it, so it cannot ship that way.
func annotateMCPTools(tools []map[string]any) {
	for _, t := range tools {
		name, _ := t["name"].(string)
		h, ok := mcpToolHints[name]
		if !ok {
			continue
		}
		ann := map[string]any{
			"title":         h.title,
			"readOnlyHint":  readTools[name],
			"openWorldHint": mcpOpenWorld[name],
		}
		// destructiveHint and idempotentHint mean something only for a tool
		// that writes; the spec ignores them on a read-only one.
		if !readTools[name] {
			ann["destructiveHint"] = h.destructive
			ann["idempotentHint"] = h.idempotent
		}
		t["title"] = h.title
		t["annotations"] = ann
	}
}

func init() { annotateMCPTools(mcpTools) }
