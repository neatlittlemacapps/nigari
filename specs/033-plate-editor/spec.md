# Feature Specification: The editor runs on Plate

**Feature Branch**: `claude/sleepy-einstein-jy2kkc`

**Created**: 2026-12-08

**Status**: Draft

**Issues**: #1210 (step 4 of #1215)

**Input**: Issue #1210. Step 4 of the block-model work (#1215, `docs/decisions.md`,
2026-12-05): the editor in `web-next/` runs on Plate, with collaboration,
comments and the custom blocks (callout, table of contents, sub-pages,
bookmark, database, columns, mermaid, page links). Turn into keeps the data
the new type does not use (the Notion test: tick a to-do, turn it into a
bullet, turn it back, still ticked). One block menu with Turn into, Duplicate,
and acting on several selected blocks. A converter from stored BlockNote
documents (content and Yjs history) to Plate, tried on a copy of real data.
Spec 030's applier for outside writes ported to Plate so agents' edits keep
arriving live. The seven Go files that read BlockNote JSON read both shapes
until the switch.

## Context

From the code graph (`codegraph explore` on the editor schema, the custom
blocks, the collaboration provider and the outside-write path; `callers` on
`outsideWrite`; 2026-12-08) and the source:

- **`web-next/` has no page screen yet.** It is the sign-in and a signed-in
  page built from four components (spec 032). The editor needs a screen to
  live on before step 5 rebuilds the rest.
- **The current editor** is BlockNote 0.51.4: its default blocks plus seven
  custom blocks (`nigariSchema` in `web/src/pageLink.tsx`: callout, toc,
  subpages, bookmark, database, columns, mermaid) and one custom inline item,
  the page link. Some blocks store derived data the server needs: mermaid
  keeps its drawn picture because the print view cannot draw one; columns
  keeps its count and widths because the export divides the page by them; a
  database embed keeps its own views (spec 014).
- **Collaboration** is one Yjs document per page over nigari's own socket
  (`NigariProvider`, `web/src/collab.ts`); the server relays and stores
  updates (`yjs_state`, `yjs_updates`) and never reads them. A new live
  document is seeded from the stored body (`pages.content`), tagged with its
  generation so a stale tab cannot push an old copy back.
- **Outside writes** (spec 030): when an agent, a restore or an import
  rewrites a body, `outsideWrite` (`server/outside_write.go`) sends the old
  and new body to one open editor that may write, which applies the
  difference to the live document, out of the undo history, and answers; with
  no such editor the document is reset. Its callers include
  `handleRestoreRevision`, `mcpPrependMarkdown` and `appendMarkdownToPage`:
  the server **writes** bodies in BlockNote's shape, not only reads them.
- **The server reads BlockNote JSON** for the Markdown that agents get and
  edit (`blocksToMarkdown`, and find-and-replace edits that keep untouched
  blocks byte for byte, `cap_edits.go`), HTML export and print, public pages,
  search chunks, links and backlinks, embed views, notes and file references.
  **Comments hang on block ids** (`comments.block_id`), so a converted block
  must keep its id. Revisions (`page_revisions`) keep old bodies in
  BlockNote's shape.
- **Bundle cap**: `check-bundle.mjs` caps `web-next/`'s main chunk on its own
  budget (`nextBundleGzip`); the current frontend's main chunk, with
  BlockNote in it, measures 574,050 B gzip (`web/dist`, 2026-12-08).
- **Overlap.** No open pull request (2026-12-08). Twelve decisions in
  `docs/decisions.md` about BlockNote's dragging, handle and columns are made
  again for Plate (2026-12-05 entry).

## Clarifications

### Session 2026-12-08

- Q1: What shape does the server write on a page stored in the new shape
  (agent Markdown, find-and-replace edit, append, restore)? → The page's own
  shape: the server learns to write the new shape too (option A). Turned
  down: B, always BlockNote's shape with the new editor converting what
  arrives (a page would flip between shapes, and a block the server rewrites
  would lose the data Turn into keeps).
- Q2: When are stored pages converted? → In one run over the whole instance,
  with a report (option A); the same run is what the switch (step 9) uses, so
  it is tried as it will be used. An instance whose pages are converted
  refuses to serve the current frontend. Turned down: B, each page when the
  new editor first opens it (shapes stay mixed, and the report covers only
  the pages someone opened).
- Q3: The run cannot read the old live documents without collaboration code
  on the server, turned down on 2026-12-05. May it convert only what was
  saved to each page's body? → Yes. The owner is fine with the new version
  running on its own copy of the data, cut off from the real one, and with
  the real data migrated once when the work is done (#1214): "Make it easy on
  yourself." So the test instance is a separate server on a copy, converted
  once; the real instance is not touched until the switch, when the same run
  migrates it. Turned down: reading the old live documents on the server
  (a Yjs reader in Go).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Writing a page in the new editor, together (Priority: P1)

On the test instance (`NIGARI_NEXT=1`, a copy of the data), the owner opens a
page in the new interface and writes in it as in the current one: paragraphs,
headings, lists, to-dos, toggles, quotes, code, tables, dividers, images and
files, and the custom blocks. Someone else with the page open sees each edit
as it is made, and their presence, and nothing is lost on reload.

**Why this priority**: without an editor there is no product; everything else
in this step hangs on it.

**Independent Test**: two browsers on one page type at once; both end with
the same text; a reload shows it; every block type can be made and shows its
content.

**Acceptance Scenarios**:

1. **Given** a page open in two browsers, **When** both type, **Then** each
   sees the other's edits within a second and both end with the same text.
2. **Given** an edit made a moment ago, **When** the page is reloaded,
   **Then** the edit is there.
3. **Given** the slash menu, **When** each block type is chosen, **Then** it
   is made and can be edited, and each custom block shows what it shows today
   (a callout's tone and icon, the headings of the page, its sub-pages, a
   link's preview, a database's view, columns side by side, a drawn diagram,
   a page link by its current title).
4. **Given** a reader (no write access), **When** they open the page, **Then**
   they see it and cannot change it.

---

### User Story 2 - Turn into keeps a block's data (Priority: P1)

A person ticks a to-do, turns it into a bullet, then back into a to-do: it is
still ticked. The same holds for any data a type does not show: a callout's
tone survives a trip through paragraph, a heading's level a trip through a
list.

**Why this priority**: the owner's reason for the switch (the Notion test).

**Independent Test**: the Notion test in the browser, and the same through a
reload in between.

**Acceptance Scenarios**:

1. **Given** a ticked to-do, **When** it is turned into a bullet and back,
   **Then** it is ticked, with its text, comments and id unchanged.
2. **Given** a block turned into another type, **When** the page is
   reloaded, or an agent reads and rewrites a different block, **Then** the
   data the current type does not use is still on the block.
3. **Given** a block turned into a type that cannot hold its content (a table
   into a paragraph), **When** the choice is offered, **Then** it is not
   offered, or what would be lost is named before it happens.

---

### User Story 3 - One block menu, for one block or several (Priority: P1)

Each block has one menu, opened from its handle or the keyboard, with Turn
into, Duplicate, Delete, Copy link, Comment and moving. Selecting several
blocks (drag across them, or Shift with the arrows or a click) and opening
the menu acts on all of them.

**Why this priority**: the second requirement the switch carries.

**Independent Test**: select three blocks, turn them into to-dos, duplicate
them, delete them; undo brings each step back.

**Acceptance Scenarios**:

1. **Given** one block, **When** its menu is opened by pointer or keyboard,
   **Then** Turn into, Duplicate, Delete, Copy link, Comment and move are in
   it, and Escape closes it with focus back on the block.
2. **Given** several selected blocks, **When** Turn into or Duplicate or
   Delete is chosen, **Then** it applies to every one, in order, and one undo
   reverses it.
3. **Given** a block dragged by its handle, **When** it is dropped, **Then**
   it lands where the line showed, including into and out of columns.

---

### User Story 4 - An agent's edit arrives in the open editor (Priority: P1)

An agent rewrites a page, edits one sentence, or appends to it, while someone
has it open in the new editor. The change appears in place, without a reload,
without moving the person's cursor, and the person's own undo does not undo
the agent's change. This is spec 030's behaviour, kept.

**Why this priority**: agent parity (constitution) and spec 030 already
promise this to agents today; the switch must not take it away.

**Independent Test**: spec 030's browser tests, run against the new editor.

**Acceptance Scenarios**:

1. **Given** a page open in the new editor, **When** an agent edits one
   block, **Then** only that block changes on screen, the cursor stays, and
   undo does not reverse it.
2. **Given** several outside writes in a row, **When** they arrive, **Then**
   they apply in the order they committed.
3. **Given** a page open only by readers, or an editor that does not answer
   in time, **When** an outside write lands, **Then** the document resets
   from the stored body, as today.

---

### User Story 5 - Stored pages open in the new editor, unchanged (Priority: P1)

Every page written with the current editor opens in the new one with the same
content, the same block ids (so comments stay on their blocks), and nothing
dropped. The conversion is tried on a copy of real data first, and it reports
every block it could not carry.

**Why this priority**: the switch (step 9) is only possible if real pages
survive it; finding a loss now costs a fix, finding it at the switch costs
data.

**Independent Test**: convert a copy of real data; render each page's Markdown
before and after; they match; the report lists zero unconverted blocks, or
names each one.

**Acceptance Scenarios**:

1. **Given** a stored page, **When** it is converted, **Then** its Markdown,
   HTML export and public page read the same as before, and every comment is
   on the same block.
2. **Given** a page that had a live document, **When** it is converted,
   **Then** its saved body is converted and the page is named in the report
   (edits never saved to the body are not carried, Q3).
3. **Given** a block the converter does not know, **When** it is met,
   **Then** it is kept (its data not dropped) and named in the report.
4. **Given** an old revision, **When** it is shown or restored, **Then** it
   shows and restores as it would have before conversion.

---

### User Story 6 - The server and agents read both shapes (Priority: P1)

Until the switch, a page may be stored in either shape. Everything the server
does with a body (Markdown for agents, find-and-replace edits, export, print,
public pages, search, links and backlinks, embed views, file references)
works on both, with the same result for the same content.

**Why this priority**: the current version keeps running on real data
throughout (#1215); agents and the server must not notice which editor last
saved a page.

**Independent Test**: one page stored in each shape with the same content;
every reader returns the same output for both.

**Acceptance Scenarios**:

1. **Given** the same content in both shapes, **When** an agent calls
   `get_page`, searches, or lists backlinks, **Then** the answers are the
   same.
2. **Given** a page in the new shape, **When** an agent edits one sentence,
   **Then** only that block changes and every other block is kept as stored.
3. **Given** a page in the new shape, **When** an agent appends or replaces
   its content, **Then** the body is written in the new shape and the open
   editor shows it live.

### Edge Cases

- A tab open in the current editor on a page that is converted: it must not
  push the old document back (the generation check refuses it, as for an
  outside write).
- A block id that appears twice in a stored page (an old paste): kept
  unique on conversion, the comment stays with the first.
- A custom block written by a newer client than the converter knows: kept
  whole and reported (US5, 3).
- Columns nested in columns, or a database inside a column: converted as
  stored, or reported.
- An empty page, a page with only a title, a page that never had a live
  document.
- A page that is a database (no body): untouched.
- Undo after an outside write, and undo across a Turn into: never reverses
  someone else's change.
- Paste from the current editor or from Notion into the new one: keeps block
  types and ids are new.
- The instance started without `NIGARI_NEXT=1` on data the new editor has
  converted: it refuses to serve the current frontend and says
  why (Q2).

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `web-next/` MUST have a page screen that opens a page by its
  address, shows its title and icon, the editor, and its comments, and is
  reached from a plain list of the person's pages. The sidebar and every other
  screen are step 5.
- **FR-002**: The editor MUST offer every block type the current editor
  offers, and the eight custom ones (callout, table of contents, sub-pages,
  bookmark, database embed, columns, mermaid, page link), each storing what
  the server needs from it today (a diagram's picture, columns' widths, an
  embed's own views).
- **FR-003**: Edits MUST reach others with the page open, live, with
  presence, over nigari's own socket, and survive reload, reconnect and
  offline edits, with the generation checks of spec 030 kept.
- **FR-004**: Turn into MUST keep every field of a block that the new type
  does not use, and give it back when the block returns to a type that uses
  it (the Notion test). A conversion that would lose content MUST be refused
  or say what is lost first.
- **FR-005**: Each block MUST have one menu, by pointer and keyboard, with
  Turn into, Duplicate, Delete, Copy link, Comment and move; with several
  blocks selected it MUST act on all of them as one undo step.
- **FR-006**: An outside write MUST reach the open new editor as a block
  difference, applied in commit order, out of the person's undo history,
  answered to the server; the reset path MUST stay for readers-only rooms and
  timeouts (spec 030's contract, unchanged on the server side).
- **FR-007**: A converter MUST turn a stored BlockNote page into the new
  shape keeping block ids, content, and every stored field saved to the body
  (Q3); it MUST report each block it could
  not carry and keep that block's data.
- **FR-008**: The converter MUST be run on a copy of real data before this
  step is done, and its report (pages, blocks, losses) recorded in the pull
  request.
- **FR-009**: Every server reader of a body MUST accept both shapes and give
  the same output for the same content; a check MUST fail when a reader is
  given one shape only.
- **FR-010**: When the server writes a body on a page in the new shape
  (agent Markdown, find-and-replace edit, append, restore), it MUST
  write it in the new shape, keeping every block it does not change as
  stored (Q1).
- **FR-011**: Conversion of stored pages MUST happen in one run over the
  whole instance, which writes the conversion report, can be run again
  safely, and changes nothing on an instance that is already converted (Q2).
  An instance whose pages are converted MUST refuse to serve the current
  frontend, so it is never given a page in the new shape.
- **FR-012**: Every string MUST go through `t()` with German, Spanish and
  Dutch; the editor's controls MUST be built from `web-next/src/ui/`
  components under spec 032's rules (no `className` from outside, tokens
  only); light and dark; a keyboard path for every menu.
- **FR-013**: The editor MUST load as its own chunk so the main chunk stays
  under `nextBundleGzip`; the editor chunk gets a cap of its own, set from
  its measured size.
- **FR-014**: The current frontend, its editor, and every route and MCP tool
  MUST keep working unchanged on an instance running the current frontend.

### Key Entities

- **Block**: id, type, content (text with marks, or none), children, and
  fields; fields a type does not use are kept, not dropped.
- **Stored body**: a page's blocks as JSON in `pages.content` (and in
  revisions), in BlockNote's or the new shape; the shape is told from the
  body itself.
- **Live document**: a page's collaborative document, one per page, seeded
  from the stored body; its layout differs between the two editors, so a
  converted page starts a new one.
- **Conversion report**: per run, pages and blocks converted, and each block
  not carried with its page and reason.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: The Notion test passes in a browser test, including across a
  reload.
- **SC-002**: On a copy of real data, 100% of pages convert with identical
  Markdown before and after, and the report lists every block it could not
  carry (target zero).
- **SC-003**: 100% of comments are on the same block after conversion.
- **SC-004**: Spec 030's browser tests pass against the new editor unchanged
  in what they assert.
- **SC-005**: For each server reader, the same content in both shapes gives
  byte-identical output in a Go test.
- **SC-006**: Two people typing on one page see each other's edits within one
  second on the test instance.
- **SC-007**: The `web-next/` main chunk stays under `nextBundleGzip`.

## Assumptions

- The page screen is minimal (FR-001); the sidebar, search, database screens
  and settings are step 5 (#1211).
- A copy of real data comes from the owner (the cloud session has none); until
  then the converter is tested on a corpus holding every block type, its
  fields and every custom block.
- The old Yjs history is not replayed into the new layout: a converted page's
  live document is seeded from its converted body. Revisions keep their old
  shape and are read through FR-009.
- Wiki and screenshots wait for the switch (#1214); `wiki/mcp-tools.md`
  changes only if an MCP tool's behaviour does.
- Plate is MIT and on Slate, chosen 2026-12-05; its packages and their
  licences go through `scripts/licenses.mjs`.
