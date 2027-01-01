package server

// Who wrote a version, kept with the version (upgrade step 9) and read by both
// doors: the list a browser shows and the one an agent gets (spec 037, R3).
//
// The account does not tell: an agent acts as the person it belongs to. The
// list over MCP used to guess from the activity log, which has no entry for a
// save from the editor: it took the author's next entry, however late, and
// called what somebody typed in the morning their agent's work of the afternoon
// (#1699). Only the code that writes a version knows.

type revisionAuthor struct {
	id, name string
	kind     string // "human" or "agent"
}

// authorOf is who a request writes as. A token's write is an agent's or a
// script's, as the activity log has it (handleEditPage).
func authorOf(u *user) revisionAuthor {
	if u.TokenScope != "" {
		return agentFor(u)
	}
	return revisionAuthor{u.ID, u.Name, "human"}
}

// agentFor is who an MCP tool writes as.
func agentFor(u *user) revisionAuthor {
	return revisionAuthor{u.ID, u.Name, "agent"}
}

// namelessAgent wrote text added at the end of a page over MCP, where the
// account behind the call is not known (appendMarkdownToPage).
var namelessAgent = revisionAuthor{"", "agent", "agent"}

// writtenBy is what both lists answer. A version from before step 9 that step
// could not place says so, rather than naming a person who may not have typed it.
func writtenBy(kind string) string {
	if kind == "" {
		return "unknown"
	}
	return kind
}
