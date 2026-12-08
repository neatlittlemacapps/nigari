# Research: The editor runs on Plate

Decisions for spec 033, each with the options turned down. Versions of Plate
and its collaboration packages are not stated here: they are pinned when they
are installed (T-setup) and measured then, not quoted from memory.

## R1. The new shape, and how the server tells the two apart

**Decision**: A converted body is stored as an object,
`{"format":"plate","blocks":[…]}`; a BlockNote body stays a JSON array. The
server tells the shapes apart by the first non-space byte (`{` or `[`), never
by looking inside blocks. In `blocks`, each element is a Plate element: `id`,
`type`, `children` (text leaves with marks, or nested elements), and its
fields at the top level of the element.

**Rationale**: an empty page, or a page holding only paragraphs, looks the
same in both shapes if the shape is guessed from the blocks; a marker cannot
be misread. The object also leaves room for a later version number.

**Rejected**: guessing from the blocks (`props`/`content` vs `children`):
ambiguous on empty and paragraph-only pages. A column `pages.format`: a second
place that can disagree with the body, and revisions would need one too.

## R2. One reader for both shapes on the server

**Decision**: Every server reader goes through one function that takes a
stored body in either shape and returns the internal blocks the readers
already work on (`mdBlock` and the raw blocks `cap_edits.go` splits by).
Plate elements are mapped onto it field by field (data-model.md). The readers
themselves do not change, so the same content gives the same output by
construction; a Go test holds a corpus in both shapes and compares every
reader's output byte for byte (SC-005). A check (`check-blockshape`, Go test)
fails when a function outside the reader unmarshals a body as BlockNote
blocks directly.

**Rejected**: teaching each of the readers both shapes (the issue's wording,
"seven Go files read both shapes"): the same mapping written seven times, and
the next reader added gets it wrong. Converting Plate to BlockNote JSON text
and passing that on: a second serialisation per read, and BlockNote's shape
would stay the server's model after the switch.

## R3. What the server writes on a converted page (Q1)

**Decision**: Writers keep producing blocks the way they do today (Markdown
to blocks, find-and-replace regions), and a page in the new shape gets them
through the converter of R4 before they are stored. Blocks a write does not
touch are kept byte for byte, as `cap_edits.go` does today, so Turn into's
kept fields survive an agent's edit elsewhere on the page. Restoring a
revision stored in the old shape writes it converted.

**Rejected**: a second Markdown-to-Plate writer in Go: two paths from
Markdown that can drift; the converter is needed anyway.

## R4. The converter and the run (Q2)

**Decision**: The converter is Go, in `server/`, a pure function from a
BlockNote body to the new shape, plus its report. The run is a command of the
binary (`nigari convert-blocks`), run on a stopped instance: it converts
every page's body in one transaction per page, resets each converted page's
live document (`yjs_state`, `yjs_updates`) and moves its `doc_gen` so a tab
still holding the old document is refused (spec 030's check), writes
`block_format = plate` to `app_settings`, and prints the report (also saved
to the data directory). Run again, it converts only what is still an array
and reports what it did. The server refuses to start the current frontend on
an instance marked `plate`, and the new frontend refuses to open an editor on
one that is not, both with a sentence saying which command to run.

Revisions are not rewritten: they stay in the old shape and are read through
R2. Database pages (no body) are untouched.

**Rejected**: an upgrade step (`upgrade_steps.go`): it would run on every
instance, the real one included, which stays on BlockNote until the switch
(#1214). At the switch the same command becomes the upgrade step. Converting
in the browser: needs BlockNote in `web-next/` and a person to open every
page. Converting at server start behind `NIGARI_NEXT=1`: a setting meant for
choosing a frontend would rewrite data.

## R5. Edits held only in the old live document

**Finding**: the current editor writes the body on every change (debounced),
so a page's body lags its live document only when a tab closed inside that
window or was offline and never came back. Reading the old live document in
Go means decoding Yjs on the server, which the 2026-12-05 decision turned
down.

**Decision**: the run does not read the old live documents. It lists in its
report every page that had a stored live document, so the owner can compare
those on the copy. **This narrows FR-007 and US5 scenario 2** ("including
edits held only in the live document") to "edits saved to the body"; the
owner agreed (spec Q3): the new version runs on its own copy, and the real
data is migrated once at the switch.

**Rejected**: a Yjs reader in Go (turned down 2026-12-05); a browser step
that opens each page in the old editor before the run (a person or a
headless browser in the run, against "one binary").

## R6. Collaboration

**Decision**: the new editor keeps nigari's socket and server unchanged. The
provider (`NigariProvider`: generations, watchdog, presence, reconnect,
outside writes) moves to `web-next/` as its own module, unchanged in
behaviour, and Plate's collaboration plugin is given it as a custom provider;
the document's shared type is the one slate-yjs uses. Presence and cursors
come from the same awareness.

**Rejected**: Plate's ready-made providers (Hocuspocus, WebRTC): a second
server or peer-to-peer, against "one binary".

## R7. Turn into keeps fields

**Decision**: a block's fields live on the element; Turn into changes `type`
and leaves every other field where it is (Plate's block type change sets only
`type`, which the Notion test proves in a browser test, SC-001, and a unit
test on the value). Where a target type reads a field under another name
(a to-do's ticked state), the mapping is in one table shared by the editor
and the Go converter (data-model.md), so both sides agree. A Turn into that
would lose content (a table into a paragraph) is not offered.

**Rejected**: storing hidden fields under a separate key (`_kept`): two places
for one value, and every block type must move values in and out.

## R8. Outside writes in the new editor

**Decision**: spec 030's applier is ported, not redesigned: the server sends
`before` and `after` bodies (in the new shape on a converted instance), the
editor diffs them by block id and applies the difference as one transaction
with an origin the undo manager does not track, then answers. Its browser
tests run against the new editor (SC-004).

## R9. The page screen and new components

**Decision**: a minimal page screen (FR-001): a list of pages, then a page by
its address with title, icon, editor and comments. New `ui/` components it
needs (menu, popover, toolbar, the block handle) follow spec 032's rules and
get catalogue sections and README entries. The page screen and the block menu
are structural, so mockups go to the owner before they are built (frontend
rule, 2026-11-26).

## R10. Bundle

**Decision**: the editor is a lazy chunk; the main chunk stays under
`nextBundleGzip`. The editor chunk gets its own cap (`nextEditorGzip`) set
from its first measured size, in the pull request that adds it.
