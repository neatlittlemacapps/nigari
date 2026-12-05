# Feature Specification: An outside edit arrives live in open editors

**Feature Branch**: `claude/upbeat-pascal-k47n84`

**Created**: 2026-12-04

**Status**: Draft

**Issues**: #26

**Input**: Issue #26, follow-up to spec 003 (find-and-replace edits, FR-008).
Today an edit from outside the editor reloads every open editor on the page.
Instead, it should reach them as a live change, the way a colleague's typing
does, and nobody's work should be interrupted. The owner answered the issue's
open questions on 2026-10-27 (`docs/decisions.md`):

- **Who applies the change:** an open editor applies it, not the server. The
  server never learns the editor's document format.
- **Which writes:** every outside write: edits, rewrites and agent writes.
- **No editor open:** the path used today stays.

## Context

What follows comes from the code graph (`codegraph explore` on `resetYjsDoc`,
`handleCollab`, `docgen.go`, `NigariProvider`, `CollabEditor`, and
`codegraph callers resetYjsDoc`, 2026-12-04) and from reading the source.

- **One door for every outside write.** Each outside write replaces the page's
  stored text, then calls `resetYjsDoc`. That call deletes the stored live
  document and closes every open editor with close code 4001. Ten call sites
  reach it:
  - REST content saves;
  - MCP `write_content`, replace, prepend and append;
  - find-and-replace edits;
  - restoring a revision, over REST and over MCP;
  - Markdown import and append;
  - an embedded view changing in a document.
- **What an editor does after a 4001.** `NigariProvider.replaced()` fences
  off the old document, and the page remounts: the editor loads the new text
  and seeds a fresh live document from it. Keystrokes that had not been saved
  yet go into the page history as a copy (`keepRefusedCopy` in `docgen.go`).
  The cursor, the selection, the scroll position and the undo history are all
  lost.
- **Generations guard against stale state.** `docgen.go` keeps a generation
  number (`doc_gen`) for each page. Three doors check it, so a document that
  was replaced cannot come back:
  - an autosave from an older generation is refused;
  - a reconnect that names an older generation gets a 4001;
  - a seed from an older text is refused.

  This feature must keep all three intact. The generation is still the thing
  that settles who is stale.
- **The server never reads the live document.** `collab.go` relays and stores
  the editors' updates without decoding them. The owner decided that this
  stays true, so only an open editor can turn new text into a live change.
- **Who may change the live document.** Only an editor with write access may
  send live changes: the socket checks `canWrite` for each incoming update. A
  reader's open editor therefore cannot be the one that applies an outside
  write.
- **Overlap.** No open spec or plan touches `collab.go`, `docgen.go` or
  `collab.ts`. Spec 003's FR-008 names this feature as its follow-up.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - An agent's edit appears while I keep typing (Priority: P1)

A person is writing in a page. An agent fixes a word further down: through
MCP, a REST call, or a find-and-replace. The fix appears in the person's
editor within a moment, the same as a colleague's typing would. The person's
cursor, selection, scroll position, undo history and unsaved keystrokes all
stay as they were. Nothing reloads.

**Why this priority**: This is the whole point of #26. Today a one-word agent
fix interrupts everyone who has the page open.

**Independent Test**: Open a page in a browser and type into the first
paragraph without stopping. From an agent, edit a later paragraph. The edit
shows up without a reload, the typed text is still there, and the cursor has
not moved.

**Acceptance Scenarios**:

1. **Given** a person typing in paragraph 1, **When** an agent replaces a word
   in paragraph 5, **Then** the person sees the new word in paragraph 5 without
   a reload, and their text in paragraph 1 is unchanged, saved, and not copied
   into the page history.
2. **Given** a person with a selection in paragraph 2, **When** an agent appends
   a paragraph at the end, **Then** the selection and scroll position are
   unchanged and the new paragraph appears at the end.
3. **Given** a person who presses undo after an agent's edit arrived, **When**
   the undo runs, **Then** it undoes the person's own last change, not the
   agent's edit.

---

### User Story 2 - Every outside write behaves the same way (Priority: P1)

Whatever writes the page from outside the editor, the open editors receive
the change live. That covers:

- a whole-page rewrite;
- a prepend or an append;
- a find-and-replace;
- restoring an older revision;
- a Markdown import into an existing page;
- an embedded view changing.

**Why this priority**: The owner chose a single path for all outside writes,
so there is one behaviour to test and none of them is left behind.

**Independent Test**: Run each kind of outside write against a page that is
open in an editor. None of them causes a reload, and each leaves the editor
showing the same text that the page now stores.

**Acceptance Scenarios**:

1. **Given** an open editor, **When** an agent rewrites the whole page, **Then**
   the editor shows the new content without a reload. Blocks the rewrite did
   not change keep their place, and so does the cursor in them.
2. **Given** an open editor, **When** someone restores an older revision,
   **Then** the editor shows the restored content without a reload.
3. **Given** two people with the page open, **When** an agent edits it,
   **Then** both see the edit, and it is applied once, not twice.

---

### User Story 3 - Nobody has the page open (Priority: P2)

An agent writes a page that no editor has open. The write behaves exactly as
it does today. The next person to open the page sees the new content.

**Why this priority**: This is today's behaviour, and the owner chose to keep
it. It is listed so that the change is tested not to break it.

**Independent Test**: With no editor open, write a page over MCP, then open
it. The new content shows.

**Acceptance Scenarios**:

1. **Given** no open editor, **When** an agent writes the page, **Then** the
   next editor to open it shows the new content.

---

### Edge Cases

- **Both changed the same block.** A person is typing in a block that the
  agent's write also changes. The agent's version of that block arrives live.
  The person's unsaved text in that block is kept in the page history as a
  copy, as it is today, so that neither side's text is lost. Blocks that only
  one side changed merge with nothing lost.
- **Only readers have the page open.** No open editor may apply the change.
  The readers' editors get today's reload with the new content. They have no
  typing to lose.
- **The applying editor goes away or never answers.** It closes its tab, loses
  its network or crashes while the change is pending. After a short wait the
  write falls back to today's path, so the open editors never keep showing the
  old text for good.
- **Two outside writes in quick succession.** Both end up in the editors in
  the order the server accepted them. The editors' final text equals the
  stored text.
- **An editor that reconnects after an outside write.** Its socket was down
  when the change was applied live. When it comes back it catches up without
  a reload, as long as the live document that holds the change is the same
  one it left. If that document was replaced while it was away (the fallback
  ran), it reloads, as today.
- **A write that the editor cannot represent.** Content that the editor cannot
  draw as blocks falls back to today's path. Such content is not expected from
  the editor's own Markdown and block formats.
- **A very large rewrite.** A page of several thousand blocks still arrives
  without a reload. The person's editor may pause briefly, but no longer than
  a reload would take.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: When an outside write changes a page that has at least one
  editor open with write access, that change MUST reach every open editor of
  the page as a live change, with no reload.
- **FR-002**: FR-001 MUST hold for every outside write: REST content saves,
  every MCP content tool (write, replace, prepend, append), find-and-replace
  edits, revision restores over REST and MCP, Markdown import into an existing
  page, and embedded view changes.
- **FR-003**: An open editor MUST keep its cursor, selection, scroll position,
  undo history and unsaved typing in every block the outside write did not
  change.
- **FR-004**: Undo in any editor MUST NOT undo an outside write. An outside
  write is undone the way it is today, by restoring a revision.
- **FR-005**: The change MUST be applied to the live document once, however
  many editors have the page open.
- **FR-006**: Once the change is applied, the live document MUST hold the same
  content as the stored page.
- **FR-007**: If no editor with write access is open, or if the change has not
  been applied within a few seconds, the write MUST fall back to today's path:
  reload the open editors, and keep their unsaved typing in the page history.
- **FR-008**: Unsaved text in a block that the outside write also changed MUST
  be kept in the page history as a copy, as it is today, so neither side's
  text is lost.
- **FR-009**: The safety that stops a replaced document from coming back MUST
  stay intact:
  - an autosave of a superseded document is refused;
  - a reconnect from a superseded document reloads;
  - a seed from superseded text is refused.

  An editor that took the change live MUST NOT be treated as stale for it.
- **FR-010**: The server MUST NOT need to read or build the editor's live
  document format (owner, 2026-10-27).
- **FR-011**: The write's answer to its caller (REST or MCP) MUST stay as it is
  today: the write is accepted when the page's stored text is changed, not when
  the editors have caught up.
- **FR-012**: An outside write MUST keep every check it has today: permission,
  workspace gate, validation, audit entry, webhook and revision. Applying it
  live MUST NOT let anyone change a page they could not change before.

### Key Entities

- **Outside write**: a change to a page's stored text made anywhere other than
  the page's live editor. It has a page, an author (a person or an agent), the
  new text, and the generation it creates.
- **Live document**: the shared editing state that the open editors sync.
  Today an outside write discards it. After this feature, it absorbs the
  write.
- **Generation**: the page's number that says which live document is current.
  It decides what counts as stale.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: With a page open in an editor, every one of the outside writes
  in FR-002 shows up in that editor without a reload. Measured by one browser
  test per kind of write.
- **SC-002**: A one-word agent edit shows in an open editor within 2 seconds
  on the same machine.
- **SC-003**: While someone is typing, an agent's edit to another block loses
  none of their keystrokes and moves their cursor 0 times.
- **SC-004**: After any outside write, every open editor shows text equal to
  the stored page, checked by reading the page back.
- **SC-005**: When the applying editor is closed mid-write, the open editors
  show the new content within 10 seconds, through the fallback.
- **SC-006**: Every gate test that exists for outside writes today still
  passes unchanged.

## Assumptions

- The editor can turn the stored text into blocks and compare them with its
  live document. It already does this when it seeds a new document, so no new
  format is needed.
- "Within a few seconds" in FR-007 is a plan-level number, chosen so that a
  slow but healthy connection rarely falls back. 5 seconds is the starting
  point.
- The agent does not show up as a live presence (an avatar or cursor) while
  its edit is applied. That is a separate feature.
- A database row's properties are not part of this feature: they already
  update live. Only the page's document content is.
- Desktop and browser editors behave the same, because the desktop app loads
  the same frontend.
