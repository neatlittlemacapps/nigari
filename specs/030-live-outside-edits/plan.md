# Implementation Plan: An outside edit arrives live in open editors

**Branch**: `claude/upbeat-pascal-k47n84` | **Date**: 2026-12-04 | **Spec**: [spec.md](spec.md) | **Issue**: #26

**Input**: Feature specification from `/specs/030-live-outside-edits/spec.md`

## Summary

Today every outside write ends in `resetYjsDoc`, which closes every open editor
with a 4001 and reloads it. After this change, when a page has an editor open
that may write it, the server hands the write's **before** and **after** to that
one editor, the *applier*. The applier changes only the blocks the write
touched, outside its undo history, and confirms. The change then reaches every
other editor as ordinary live updates.

`doc_gen` keeps moving on every outside write. Two new numbers on `pages`,
`live_gen` and `doc_base`, tell an editor that is merely catching up apart from
one holding a replaced document. The three doors in `docgen.go` stay shut to the
second kind.

With no writer open, no confirmation within 5 seconds, the applier gone, or
content it cannot draw, today's reset runs. Decisions and rejected options:
[research.md](research.md). Socket messages: [contracts/collab-socket.md](contracts/collab-socket.md).

## Technical Context

**Language/Version**: Go 1.27 (server, one package `server/`), TypeScript 5.6 + React 18 (`web/src/`)

**Primary Dependencies**: Go standard library + pure-Go SQLite; Mantine, BlockNote, Yjs in the frontend. New dependencies: none. The undo exclusion uses y-prosemirror's existing `addToHistory` meta (R2).

**Storage**: One SQLite file; one writer connection (`s.db`) plus a read-only pool for long reads (`s.rdb`); schema in `server/db.go`. Schema change: `pages.live_gen` and `pages.doc_base` (INTEGER NOT NULL DEFAULT 0). Upgrade step 8 adds them and sets both to `doc_gen` for every existing page.

**Testing**: `go test ./...` (`testServer`, `callTool`, scope fixtures), `npm run check` (tsc + check scripts), Playwright in `web/tests/`

**Target Platform**: One static binary (`CGO_ENABLED=0`), Linux/macOS/Windows; browser, desktop shell, MCP clients

**Performance Goals**: An outside write still returns to its caller as fast as today (FR-011). The server's extra work is one `canWrite` per open connection, at most until it finds a writer, plus one queued message. The applier's diff is linear in the number of top-level blocks, and the LCS runs only on blocks without an id match. SC-002: the change shows within 2 s.

**Constraints**: No external services. English source strings as translation keys. Agent parity except the closed list in `server/mcp_workspace.go`. The server never decodes Yjs (owner, 2026-10-27).

**Scale/Scope**: Pages up to several thousand blocks. Rooms with a handful of editors.

## CodeGraph

- `codegraph callers resetYjsDoc`: 10 call sites across 8 files, which are all the outside-write doors (REST content, MCP write/replace/prepend/append, find-and-replace, restore over REST and MCP, import, embed views). Every one is moved to the new `s.outsideWrite(pageID, before)`. No other caller exists, so no door is missed.
- `bumpDocGen` (text search, because the graph sees a constant, not its uses): the same 8 files. Every statement that moves `doc_gen` is followed by a `resetYjsDoc`, so "before" can be read in the same place.
- `codegraph callers materializeGuard` / `keepRefusedCopy`: 1 caller each, `handleUpdatePage`. The new `doc_catching_up` answer lives in one place.
- `codegraph callers docGen`: only `handleCollab`. The join check and the hello are the only readers of the generation on the socket side.
- `codegraph explore "collab websocket 4001 reseed editor"`: `NigariProvider` (`collab.ts`) is the only client of the socket, and `CollabEditor` (`Editor.tsx`) is its only owner. The 4001 handling is `handleClosed` → `replaced()` → the `onReset` remount. The autosave (`flush` in `Editor.tsx`) already treats `doc_replaced` as a reload. That is where `doc_catching_up` goes.
- `codegraph callers recheckCollabAccess`: `handleCollab` only. Per-update `canWrite` happens in the read loop, so a reader never gets to apply anything. R3 checks `canWrite` again when it picks the applier.
- Tests: the graph links only `server/docgen_test.go` to these paths. No Playwright spec covers an outside write into an open editor, so this feature adds the first.

## Constitution Check

- I. One binary, no external services: ✅ no new service or dependency.
- II. Agent parity: ✅ agents keep every write they have. Their writes now arrive live. No tool changes shape.
- III. Gates are one function: ✅ every door keeps its gates before the write. `outsideWrite` runs after them, and the applier is picked through `canWrite`.
- IV. Derive from code: ✅ a Go test calls every outside-write door against an open room, listing the doors by calling them, as `TestEveryViewDoorIsRefusedWhileLocked` does.
- V. English source: ✅ no new user-facing strings.
- VI. Every surface, every time: ✅ see below.
- VII. Measured, not assumed: ✅ SC-002 is timed in the Playwright spec. The applier's diff is timed on a 3,000-block page in a check script.

## Surfaces

| Surface | Changes | Owner |
|---------|---------|-------|
| Domain logic and gates (`canRead`/`canWrite`, `credentialMayEnter`, validation, `audit`, `fireWebhook`) | `server/collab.go`: `outsideWrite` (queue, applier pick via `canWrite`, 5 s timer, fallback to `resetYjsDoc`), `applied`/`applyFailed` handling in `handleCollab`. `resetYjsDoc` sets `doc_base = live_gen = doc_gen`. `server/docgen.go`: `materializeGuard` three-way rule, comment rewritten. The 8 door files swap `resetYjsDoc` for `outsideWrite(pageID, before)`. Audit, webhooks and revisions unchanged (FR-012). | backend |
| Schema and queries (`server/db.go`, indexes, `ensureColumn`) | Two columns on `pages`, read by primary key only, so no index is needed. | backend |
| REST routes (`server/server.go`, middleware) | No new route. `PATCH /api/pages/{id}?materialize=1` gains the `409 doc_catching_up` answer (contract). | backend |
| MCP tools (`server/mcp*.go`, descriptions, `wrapUntrusted`, read-scope refusal) | No new tool. The `write_content` description loses "open editors reload" and says the change arrives live. Gates unchanged. | mcp |
| Closed-to-agents list (`not_available_via_mcp`) | No change: nothing is closed or opened. | mcp |
| UI components (`web/src/…`, light + dark, keyboard) | `web/src/collab.ts`: `outside`, `gen`, hello `gen`. A new pure module `web/src/outsideWrite.ts` holds the block diff and the conflict detection (R1, R7). `Editor.tsx` `CollabEditor` wires it with `editor.transact` + `addToHistory: false`, plus the retry on `doc_catching_up`. Nothing visible changes, so there is no light/dark or keyboard work. | ui |
| Translations (`t()`, `de.json` and `nl.json` required, `es.json`) | No change: no new string. | i18n |
| Server error codes (`web/src/serverErrors.ts`) | No change: `doc_catching_up` is handled silently by the autosave and never shown. | i18n |
| Wiki (`wiki/*.md`, `mcp-tools.md`, stale screenshots) | `wiki/editor-blocks.md` ("An agent writing into the page replaces what you see"), `wiki/collaboration.md` (the list of what reloads an open editor), `wiki/agents.md`/`mcp-tools.md` where `write_content` mentions the reload, and `docs/what-it-does.md` ("Not built yet: such an edit still reloads"). No screenshot shows this. | wiki |
| Tests (Go incl. refusal paths, Playwright spec, check scripts) | Go tests: every door against a room with a writer goes live, with a reader-only room, without a room, and on timeout. Applier socket closes mid-write. A reader's `applied` is ignored (refusal). The three doors with `doc_base`/`live_gen`. Restart with `live_gen < doc_gen` resets. `check-outside-write.mjs`: the diff, conflicts, id and content matching, the 3,000-block time. `web/tests/live-outside-edit.mjs`: typing while an agent edits, undo, two editors, timing. | test |
| Performance (query plans, payload size, per-request work) | A write's request gains one indexed `SELECT content` before the write and one enqueue after it. The `outside` message carries the page twice, to one connection only. | perf |
| Manifest (`capabilities.json`, `gapBudget`, parity acts) | No change: no route or tool added, and no capability changes who may do what. | mcp |
| Design system (`web/src/ui/`, tokens, `check-tokens.mjs` budgets, catalogue) | No change: nothing is drawn. | ui |
| Storage budgets (benchmarks on the seeded workspace, p95 budgets, read time limit) | No change: no hot-path query changes. The new reads are by primary key on the writer. | perf |
| Page containers | No change in behaviour per container: the full page and the side peek both mount `CollabEditor`, and the applier logic lives there. The Playwright spec checks the side peek as the second editor. | ui |
| Aggregation | No change: no property type. | backend |
| Stored data | Upgrade step 8 (`liveDocGenerations`) in `server/upgrade_steps.go`, with fixture `server/testdata/upgrade/step-7.db`. It is expand-only: new columns with defaults, backfilled from `doc_gen`. | backend |
| Outside names | No change: socket message keys are new and nothing renames an existing one. The hello's `gen` keeps its name and changes meaning only for this frontend's own provider. | backend |
| Menu icons | No change: no menu. | ui |
| View lock | No change: no path writes a database's views. Embed views live in the document, and their door keeps `checkViewsUnlocked` where it has it. | backend |
| Cross-origin requests | No change: no new socket or route. `/collab` already calls `crossOriginSocket`. | backend |
| Embedded views | The embed-view door (`embedviews.go`) goes live like the others. The applier treats an embed block like any block. Its `local.views` change counts as a changed block, so it is covered by the diff test. | ui |
| Content actions | No change: no action added. | ui |
| File references | No change: a write that carries files keeps its `checkFilesValue`/`recordFile` path before `outsideWrite`. | backend |
| Protocol era | No change: MCP answers are the same in both eras. The test of the doors sends `write_content` in both through `mcpRequest`. | mcp |
| Desktop app | No desktop release is needed for the feature itself: the desktop app loads the server's frontend. No brand, sign-in route or `/api/health` change. | ui |
| Outside writes | Introduced here: the 10 doors call `outsideWrite(pageID, before)` after moving `doc_gen`; `resetYjsDoc` stays only as its fallback; `TestNoDoorResetsTheLiveDocumentDirectly` and `TestEveryOutsideWriteStartsANewGeneration` hold later doors to it. | backend |

**New concepts**: Yes, the **live generation**. A new door that writes a page's
body from outside the editor must call `outsideWrite(pageID, before)`, never
`resetYjsDoc` directly, and must move `doc_gen` in the same statement.
`resetYjsDoc` stays the only way to discard a live document, as the fallback
inside `outsideWrite`. This is added to `.specify/memory/surfaces.md` as "Outside
writes", checked by the door-listing Go test.

**Parity statement**: Agents write pages over MCP (`write_content`,
find-and-replace, `revisions` restore, `import_url`) with the same checks as
the REST routes, and their writes arrive live exactly as REST writes do: both
end in `outsideWrite`.

## Project Structure

### Documentation (this feature)

```text
specs/030-live-outside-edits/
├── plan.md
├── research.md            # R1–R7
├── contracts/collab-socket.md
└── tasks.md               # /speckit-tasks
```

Skipped: `data-model.md`, because the two columns are fully described above
and in R4. `quickstart.md` is also skipped: its scenarios are the spec's
acceptance scenarios, and the Playwright spec runs them.

### Source Code (repository root)

**Files touched**:

- **Server**:
  - `server/collab.go`, `server/docgen.go`, `server/upgrade_steps.go`
    (+ `testdata/upgrade/step-7.db`);
  - the 8 door files: `pages.go`, `mcp_pages.go`, `mcp.go`, `cap_edits.go`,
    `history.go`, `mcp_history.go`, `mdimport.go`, `embedviews.go`;
  - tests: `docgen_test.go` and a new `outside_write_test.go`.
- **Frontend**:
  - `web/src/collab.ts`, `web/src/outsideWrite.ts` (new),
    `web/src/components/Editor.tsx` (wiring only);
  - `web/scripts/check-outside-write.mjs` (new), added to `web/package.json`;
  - `web/tests/live-outside-edit.mjs` (new), added to
    `web/tests/package.json`.
- **Docs**:
  - `wiki/editor-blocks.md`, `wiki/collaboration.md`, `wiki/mcp-tools.md`;
  - `docs/what-it-does.md`, `docs/decisions.md`;
  - `.specify/memory/surfaces.md`.

## Complexity Tracking

No violations.
