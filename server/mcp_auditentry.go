package server

import "regexp"

// agentAuditEntry turns an agent's call into the log entry a person's same act
// gets (#1142). The generic entry used the tool's name as the action and its
// reply as the detail, so the activity log read "set_trashed · Demo trip"
// twice, once for the trash and once for the restore, and a page an agent
// made read `created "Created page "Packing list" with id 7885…"`, cut off on
// a phone.
//
// Now set_trashed is logged as trash_page or restore_page, the actions the
// browser logs, and a call that creates a page names the new page itself, with
// no detail, as create_page: the log then shows the page by title, as a link,
// as it does for a person's new page or database. Every other tool keeps the generic entry.
func agentAuditEntry(tool, pageID string, trashed *bool, reply string) (action, page, detail string) {
	switch tool {
	case "set_trashed":
		if trashed != nil && !*trashed {
			return "restore_page", pageID, ""
		}
		return "trash_page", pageID, ""
	case "create_page", "create_database":
		// A person's new database is a create_page too (it is a page of
		// type collection), so both read "created" with the database's title.
		if id := createdID(reply); id != "" {
			return "create_page", id, ""
		}
	}
	return tool, pageID, reply
}

// The two shapes a create reply takes: `Created page "Title" with id <id> …`
// (create_page, create_database) and `Created page <id> from template <id>`
// (create_page from a template). The title is quoted with %q, so it can hold
// the words "with id" but never an unescaped quote: the id is read after the
// closing quote, or straight after "Created page".
var createdIDPattern = regexp.MustCompile(`^Created (?:page|database) (?:"(?:[^"\\]|\\.)*" with id )?([0-9a-f]{32})\b`)

func createdID(reply string) string {
	if m := createdIDPattern.FindStringSubmatch(reply); m != nil {
		return m[1]
	}
	return ""
}
