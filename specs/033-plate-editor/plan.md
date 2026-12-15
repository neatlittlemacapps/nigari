# Implementation Plan: The editor runs on Plate

**Branch**: `claude/plate-editor-1796710470` | **Date**: 2026-12-08 | **Spec**: [spec.md](spec.md) | **Issue**: #1210

**Input**: Feature specification from `/specs/033-plate-editor/spec.md`

## Summary

`web-next/` gets a page screen with an editor on Plate: every block the
current editor has, the custom blocks, live collaboration over nigari's own
socket, comments, one block menu acting on one or several blocks, and Turn
into that keeps a block's fields. Spec 030's applier moves with it. On the
server, one function reads a body in either shape for every reader, writers
store a converted page in the new shape through the same converter, and a
command converts a whole instance once, with a report. The real instance is
untouched: only an instance that has been converted by that command takes
the new shape, and it then serves only the new frontend.

Delivered in slices, each its own pull request to main (spec 031's "beside
the current version" rule):

1. **Server: both shapes** (R1–R4): the reader, the converter, writers on
   converted pages, the command and the instance marker. No UI. Proven by the
   corpus test (SC-005) and the converter's report on the corpus.
2. **Editor core** (R6, R9, R10): page list and page screen, the editor with
   the default blocks, collaboration and presence, read-only for readers, the
   lazy chunk and its cap. Mockups of the page screen first: approved by
   the owner on 2026-12-08 ("Ok"), the private Design canvas "Page screen
   mockup (#1306, spec 033 slice 2)", with C1 (top bar: back to Pages, title,
   Saved, avatars; comments button in slice 6), C2 (one flat list across
   workspaces) and C3 (on a phone the text toolbar sits above the keyboard)
   as proposed.
3. **Custom blocks**: callout, table of contents, sub-pages, bookmark,
   database embed, columns, mermaid, page link.
4. **Block menu and Turn into** (R7): one menu, selection of several blocks,
   drag and drop, the Notion test. Mockups of the menu first: approved by
   the owner on 2026-12-10 ("Ok"), the private Design canvas "Block menu
   mockup (spec 033 slice 4)", with C1 (+ and grip in the margin; the grip
   or ⌘/ opens the menu, Escape back to the block), C2 (Turn into,
   Duplicate, Copy link, Comment; Move up, Move down; Delete; no Colour),
   C3 (an accent tint per selected block; Copy link and Comment are for one
   block), C4 (the original dimmed, a copy under the pointer, one drop
   line) and C5 (on a phone no handle: a grip button in the bar above the
   keyboard opens the menu as a sheet; Move up and down stand in for
   dragging) as proposed.
5. **Outside writes** (R8): the applier ported; spec 030's browser tests on
   the new editor.
6. **Comments** on blocks, in the new screen. Mockup first: approved by the
   owner on 2026-12-15 ("Ok"), the private Design canvas "Comments mockup
   (spec 033 slice 6)", with C1 (a panel at the right that the page makes
   room for; a sheet on a phone; the top bar's Comments button with the open
   count), C2 (the page's own comments first, then one group per block in
   page order headed by its first line, then "On a removed block"), C3 (a
   mark with the open count beside a block; resolved ones behind "Show n
   resolved"), C4 (Comment in the block menu opens the block's group with
   its box focused; block and group share the accent tint) and C5 (resolve,
   edit, delete, six reactions and earlier versions as `web/` has them; no
   replies, which neither `web/` nor the server has) as proposed.
7. **The trial on real data** (FR-008): the owner's copy converted, the
   report in the pull request, losses fixed or filed as bugs under #1215.

## Technical Context

**Language/Version**: Go 1.27 (server, one package `server/`), TypeScript 5.6 + React 18 (`web-next/src/`)

**Primary Dependencies**: New in `web-next/`: Plate (`platejs` and the plugin packages for the blocks above), its Yjs integration (slate-yjs), `yjs` and `y-protocols` (already used by `web/`). All MIT; versions pinned and licences added through `scripts/licenses.mjs` in slice 2. Mermaid is loaded as in `web/` (lazy). No Go dependency.

**Storage**: No new table or column. `pages.content` holds the new shape on a converted instance (R1); `app_settings.block_format` marks it (data-model.md). Not an upgrade step (R4; see Complexity Tracking).

**Testing**: Go: the corpus in both shapes through every reader (SC-005), the converter's report, writers on converted pages, the command run twice, the start refusal. `web-next`: unit tests on Turn into's field rule; Playwright: the Notion test (SC-001), two editors typing (SC-006), block menu by keyboard, spec 030's outside-write specs pointed at the new editor (SC-004).

**Target Platform**: One static binary; the new frontend only with `NIGARI_NEXT=1`.

**Performance Goals**: The reader adds one decode per body read; measured on the seeded workspace's export and search reindex against today (Storage budgets). Main chunk under `nextBundleGzip` (109,208 B); editor chunk capped at its first measurement.

**Constraints**: One binary, no Node or Yjs on the server (2026-12-05). Real instances keep BlockNote until #1214.

**Scale/Scope**: Every page of an instance in one run; the corpus covers every block type and field in data-model.md.

## CodeGraph

- `codegraph explore "blocks.tsx custom block specs …; outsideWrite applier; collab.ts Yjs provider"`: the seven custom block specs and the page link inline item in `nigariSchema`; mermaid, columns and database store data the server reads (picture, widths, embed views). `NigariProvider` carries generations, a watchdog and outside writes: it is ported whole (R6), not rebuilt.
- `codegraph callers outsideWrite`: 12 callers, among them `handleRestoreRevision`, `mcpPrependMarkdown` and `appendMarkdownToPage`. The server writes bodies, not only reads them, which raised Q1; writers on converted pages go through the converter (R3).
- `codegraph explore` on `server/outside_write.go`: the applier contract (gen, before, after, one applier, reset fallback) needs no server change; only the body shape it carries changes on a converted instance.
- Text search over `server/` for block JSON (`"children"`, BlockNote names): readers in chunks, links, public pages, export and print, embed views, notes, files, find-and-replace edits and history all decode bodies on their own. That is why R2 puts one reader in front of them instead of teaching each both shapes.
- `comments.block_id`: comments hang on block ids, so the converter keeps ids (data-model.md).
- Before slices 2–6 each pull request runs `codegraph explore` on what it replaces in `web/` (Editor, blockNoteGuards, the side menu and drag modules) and records what behaviour it must keep.

## Constitution Check

- I. One binary, no external services ✅ The converter and the run are Go in the binary; collaboration keeps nigari's socket (R6).
- II. Agent parity ✅ Agents read and write converted pages through the same tools with the same output (US6, SC-005). No new capability.
- III. Gates are one function ✅ No gate changes; the reader is one function every reader calls (R2).
- IV. Derive from code ✅ A Go test fails when a body is decoded outside the reader (R2); the corpus test keeps the two shapes equal.
- V. English source ✅ Strings through `t()`, de/es/nl per slice.
- VI. Every surface, every time ✅ Table below; a new registry row, "Body shapes".
- VII. Measured, not assumed ✅ Bundle, reader cost and the real-data report are measured; no Plate version or size is quoted before it is measured.

## Surfaces

| Surface | Changes | Owner |
|---------|---------|-------|
| Domain logic and gates (`canRead`/`canWrite`, `credentialMayEnter`, validation, `audit`, `fireWebhook`) | No gate changes. The page screen uses the existing page, comment and collab routes, which already check access. The run is a command on a stopped instance (no user, no audit entry; its report is the record). | backend |
| Schema and queries (`server/db.go`, indexes, `ensureColumn`) | No schema change. `app_settings.block_format` is a row in an existing table. The run reads every page once, outside serving. | backend |
| REST routes (`server/server.go`, middleware) | No new route. Routes returning or taking a body (page get/save, export, revisions, edits) go through the reader and writers of R2/R3; their answers are unchanged for BlockNote bodies. | backend |
| MCP tools (`server/mcp*.go`, descriptions, `wrapUntrusted`, read-scope refusal) | No new tool; `get_page`, `write_content` (all modes), `revisions`, `search`, `get_links` read and write through R2/R3, same output for the same content. Descriptions unchanged: agents never see the stored shape. | mcp |
| Closed-to-agents list (`not_available_via_mcp`) | No change: the run is an operator's command, like `backup` and `restore`, not a capability. | mcp |
| UI components (`web/src/…`, light + dark, keyboard) | `web-next/` only: page list, page screen, editor, block menu, selection, comments; keyboard path for each menu; light and dark. `web/` unchanged. | ui |
| Translations (`t()`, `de.json` and `nl.json` required, `es.json`) | Every new string in `web-next/` in de, es and nl, per slice. | i18n |
| Server error codes (`web/src/serverErrors.ts`) | One new refusal: the editor on an instance whose pages are not converted (and the reverse at start, which is a log line). Its code gets entries in `web-next/src/serverErrors.ts`. | i18n |
| Wiki (`wiki/*.md`, `mcp-tools.md`, stale screenshots) | Deferred to #1214 for screens. The command `convert-blocks` is for operators of a test instance until then; added to #1215's "Wiki to write at the switch". `mcp-tools.md` unchanged (tools behave the same). | wiki |
| Tests (Go incl. refusal paths, Playwright spec, check scripts) | Go: corpus test, converter report, writers on converted pages, command idempotence, start refusal, the "one reader" check. Playwright: Notion test, two editors, block menu by keyboard, spec 030's outside-write specs on the new editor. Catalogue sections for new components. | test |
| Performance (query plans, payload size, per-request work) | One decode per body read: measured on export and reindex of the seeded workspace before and after slice 1. No new query. | perf |
| Manifest (`capabilities.json`, `gapBudget`, parity acts) | No change: no route or tool added or changed in what it may do. | mcp |
| Design system (`web/src/ui/`, tokens, `check-tokens.mjs` budgets, catalogue) | `web-next/` rules (spec 032): new components in `web-next/src/ui/` with catalogue and README; no `className` from outside; tokens only. The editor's content styles are token classes too. | ui |
| Storage budgets (benchmarks on the seeded workspace, p95 budgets, read time limit) | Benchmarks for page read and export on a converted copy of the seeded workspace, against the same budgets. | perf |
| Page containers | Only the full page exists in `web-next/` in this step; side and centre peek come with step 5 (#1211), which builds them from the same page screen. | ui |
| Aggregation | No change: no property type. | backend |
| Stored data | A JSON shape inside `pages.content` changes, on a converted instance only. Not an upgrade step: it would run on the real instance too (R4). The command becomes the upgrade step at the switch (#1214), with its fixture then. | backend |
| Outside names | New: the command `convert-blocks`, the `app_settings` key `block_format`, the report file in the data directory. All new names, none renamed. | backend |
| Menu icons | The block menu's items (Turn into, Duplicate, Delete, Copy link, Comment, move) get functions and icons in `web-next/`'s counterpart of `menuIcons.ts`; one icon per function. | ui |
| View lock | Unchanged: an embed's own views are kept as stored; no path writes a database's views. | backend |
| Cross-origin requests | No new route or socket; the collab socket's existing check stays. | backend |
| Embedded views | A database embed's own views (`local`) are kept by the converter and read by `server/embedviews.go` through R2, so embed views work on converted pages. | ui |
| Content actions | The block's actions are listed once in `web-next/` (Turn into, Duplicate, Delete, Copy link, Comment, move) and the block menu and the multi-select menu are both built from that list. | ui |
| File references | Image, video, audio and file blocks keep their `url`; file-reference readers go through R2. No new value pointing at uploads. | backend |
| Protocol era | No change to MCP answers (same output for both shapes). | mcp |
| Desktop app | No change: it loads what the server serves. | ui |
| Outside writes | The applier is ported to the new editor (R8); doors are unchanged and still call `outsideWrite`. `check-outside-write.mjs` gains the new editor's applier. | backend |
| Second frontend | Lands in `web-next/`; the server changes keep working for `web/` on unconverted instances (the reader returns today's output for an array body). | ui |
| Body shapes | Introduced here: the shared reader (R2), the converter and writers (R3, R4), the type table (data-model.md) and the corpus test. | backend |

**New concepts**: **Body shapes**, added to `.specify/memory/surfaces.md` in this pull request: until the switch, a page's body is stored in BlockNote's shape or the new one; a new server reader decodes bodies only through the shared reader, and a new writer stores a converted page's body through the converter.

**Parity statement**: Agents read and write converted pages over MCP with `get_page`, `write_content`, `revisions`, `search` and `get_links`, with the same checks as the REST routes, and the same output as for the same content in BlockNote's shape.

## Project Structure

### Documentation (this feature)

```text
specs/033-plate-editor/
├── plan.md
├── research.md      # R1–R10
├── data-model.md    # the new shape, the shared type table
└── tasks.md         # /speckit-tasks
```

No `contracts/` (no route or tool changes) and no `quickstart.md` (the tasks
carry the checks).

**Files touched**: decided per slice in `tasks.md`, from the graph at the time.

## Answered: the old live documents (R5)

The owner agreed on 2026-12-08 (spec Q3): the new version runs on its own
copy of the data, cut off from the real one, and the real data is migrated
once at the switch (#1214). The run converts what was saved to each body and
names every page that had a live document.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| A stored JSON shape changes without an upgrade step (Stored data) | Only an instance the owner converts by command may change; the real one stays on BlockNote until #1214 | An upgrade step runs on every instance, the real one included |
