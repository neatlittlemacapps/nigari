# Implementation Plan: Page extras in the new frontend

**Branch**: `claude/sleepy-knuth-cnjl82` | **Date**: 2026-12-31 | **Spec**: [spec.md](spec.md) | **Issue**: #1211 (group 4)

**Input**: Feature specification from `/specs/037-next-page-extras/spec.md`

## Summary

`web-next/` gets what a page has around its text, built as `web/` has it
(FR-000). The server side exists; it changes in two small places, both for
history. History alone gets a new screen.

Slices, each its own pull request to main:

1. **A restore never loses text** (#1638): the bug found while planning. Alone
   and first, because it reaches people now.
2. **The page's head** (US1): title, icon, cover, description, tags, the path in
   the top bar; also for a row's page, a database and a peek.
3. **The page's menu and top bar** (US1, FR-002 to FR-004): one list of page
   actions; favourite, private, full width, move to another workspace.
4. **History** (US2): R3 and R4.
5. **Sharing** (US3), with the security review.
6. **Workspace templates** (US4.1 to 4.3), then **7. a database's templates**
   (US4.4, 4.5).
8. **Import, export and print** (US5).
9. **Files** (US6): the PDF viewer, files below a page.
10. **Structure panel and raw trail** (US7).

An action joins the menus in the slice that builds it, and leaves
`PAGE_LEFT_OUT` or `ROW_LEFT_OUT` there; both are empty after slice 9.

## Technical Context

**Language/Version**: TypeScript 5.6 + React 18 (`web-next/src/`); Go 1.27 for slices 1 and 4.

**Primary Dependencies**: None new.

**Storage**: No change. Full width stays the page's `_fullWidth` value.

**Testing**: Go tests for slices 1 and 4 through both doors. Playwright on `withNextFixture`, a spec per slice, with keyboard, touch and 390 px. Check scripts for the action lists. Catalogue sections for new components. Each regression test mutation-checked.

**Target Platform**: The binary with `NIGARI_NEXT=1`; slice 1 for everyone.

**Performance Goals**: `nextBundleGzip` and `nextEditorGzip` are not raised. Opening a page is measured before and after slice 2 (SC-005).

**Constraints**: `check-ui.mjs`; everything but the head is loaded when first opened (FR-016); no edit that makes `web/`'s wiki pictures stale.

**Scale/Scope**: 50 versions, a template database of thousands of rows, several thousand files.

## CodeGraph

- `codegraph explore` on `PageHeader`, `StructurePanel`, `NoteTrail`: one component of `web/` holds the head, the top bar, the menu, sharing and import together, with the trail at its foot. It cannot be imported; its rules partly can. `suggestTags`, `collectTags` and `tagColorClass` are plain functions already.
- `codegraph impact PageScreen`: every page, row page and peek of `web-next/` goes through it, so the head lands once (Page containers).
- `codegraph callers IconPicker`: in `web-next/` only the callout uses it, and it offers no uploaded picture, which a page icon can be.
- `codegraph callers SidePanel`: only the comments. The structure panel is its second user.
- `codegraph callers snapshotRevision`, `snapshotRevisionNow`: the restore over REST is the one restore that keeps the two-minute limit; MCP's inserts its own row. Both also differ in the title: MCP restores it, REST does not (`wiki/history-and-audit.md` says so).
- `codegraph explore` on `storeBodyString`, `handleGetRevision`: a restore converts an old version, reading one does not.
- `codegraph explore` on `web-next`'s `Editor`: its document comes from the live connection, so a version cannot be shown by giving it another body (R4).

## Constitution Check

- I. One binary, no external services ✅ Nothing added.
- II. Agent parity ✅ Agents have history, sharing, templates and page settings. Importing files stays the named gap it is (#8).
- III. Gates are one function ✅ No gate changes; the two restores come to share one function (R1).
- IV. Derive from code ✅ Rules are imported from `web/src/`; the action lists are compared by the check scripts.
- V. English source ✅ `web/`'s strings, which have de, es and nl.
- VI. Every surface, every time ✅ Table below.
- VII. Measured, not assumed ✅ Bundle and page opening, per slice.

## Decisions

- **R1. A restore always saves the present text first**, through `snapshotRevisionNow`, on both doors. Turned down: a shorter limit, which still loses text; not limiting any save, which would fill the 50 versions in minutes of typing.
- **R2. "As before" is checked, not remembered.** Each slice compares its screen with `web/`'s on the same page, and the pull request shows both. A difference is either one the new frontend already made (Undo in place of a question, a sheet on a phone, Comments in the phone's top bar) or a fault. The six choices F1 to F6 of the [mockup](https://claude.ai/artifact/AvmrNSHa3FEpZP8rmBjxw7) do not count where they differ from `web/`; only its history frames (4 to 6) are used.
- **R3. A version is read in the instance's shape.** `GET /api/pages/{id}/revisions/{revId}` answers what a restore would store, converted if it is older. The list also says whether a person or an agent wrote, from the function MCP uses. Turned down: converting in the browser, a second converter to keep equal.
- **R4. A version is drawn by the editor's own blocks, read-only and without a connection.** It never joins the live document, writes nothing and shows no comments. Turned down: the server's HTML export, which does not look like the page; pictures of versions, which would have to be stored.
- **R5. The history says what a version is.** A version an agent's rewrite left holds the text from before it, one from the browser the text as saved (`wiki/history-and-audit.md`). The preview makes this visible, so the screen shows time and author and claims no more. A restore from the interface keeps the page's title, as today, and its question says so when the version had another.
- **R6. Actions stay one list.** The page's own menu, the sidebar's and a row's are drawn from `web-next/src/actions/`, each action naming where it stands, as `web/` has it. Turned down: a list per menu, which is how they drifted before.
- **R7. The icon picker learns to upload**, as an option that the page uses and the callout does not.
- **R8. The structure panel is a `SidePanel`**, so it and the comments share a place and one rule for closing each other.

## Surfaces

| Surface | Changes | Owner |
|---------|---------|-------|
| Domain logic and gates | The two restores share how they save the present text (R1). No permission changes. | backend |
| Schema and queries | No change. Who wrote a version is looked up as MCP does, for at most 50. | backend |
| REST routes | No new route. Two answers of the revision routes change (R3); `web/` ignores the new field and reads no version's body. | backend |
| MCP tools | No change to a tool's answer. `revisions` keeps saving first; a test holds it. | mcp |
| Closed-to-agents list | No change. | mcp |
| UI components | The slices above, in `web-next/`, light and dark, keyboard, touch and 390 px. `web/` unchanged. | ui |
| Translations | `web/`'s strings, copied with their three languages; new ones for history. | i18n |
| Server error codes | No new code. Those of sharing, import and upload get entries in `web-next/`'s `serverErrors.ts` where missing. | i18n |
| Wiki | Slice 1: the two-minute sentence in `history-and-audit.md`. The rest: lines on #1215's "Wiki to write at the switch". | wiki |
| Tests | As Technical Context. | test |
| Performance | The head is in the first load and stays within its budget; the rest loads when opened. Lists of files and templates draw in steps. | perf |
| Manifest | No new route or tool. | mcp |
| Design system | Head, cover picker, tag field, version list, trail and template card are `web-next/src/ui/` components, catalogue and README first, existing tokens only. | ui |
| Storage budgets | No change: no new query on a hot path. | perf |
| Page containers | Head, menu and panels work in a full page, both peeks and the dialog that edits a database's template. History covers the window from any of them. | ui |
| Aggregation | No change: no property type. | backend |
| Stored data | No change. | backend |
| Outside names | No new name; the remembered open panel keeps `web/`'s browser key. | ui |
| Menu icons | Each function takes the icon `web/` gives it, in `web-next/src/editor/menuIcons.tsx`. | ui |
| View lock | No change: a row from a template writes rows, not views. | backend |
| Cross-origin requests | No change: no new route. | backend |
| Embedded views | A database's templates are offered by New in a document too, as in `web/`. | ui |
| Content actions | Both left-out lists empty; the page list gains the page menu's actions (R6). | ui |
| File references | No new holder: covers and icons go through the existing check. | backend |
| Protocol era | No tool changes. | mcp |
| Desktop app | Downloads and print open as in `web/`; checked in slice 8. | ui |
| Outside writes | No new door; the restore keeps `outsideWrite`. | backend |
| Second frontend | Screens in `web-next/` only. Slice 1 repairs both, as it is the server's. | ui |
| Body shapes | Reading a version goes through the shared conversion (R3), tested on a converted and an unconverted instance. | backend |

**New concepts**: none for the registry.

**Parity statement**: Agents read and restore versions with `revisions`, share with `set_sharing`, use templates with `save_as_template` and `database_templates`, and change a page's head and full width with `update_page`. Importing files stays #8.

## Project Structure

```text
specs/037-next-page-extras/
├── spec.md
├── plan.md
└── tasks.md         # /speckit-tasks
```

No `research.md` (decisions above), no `data-model.md` or `contracts/` (nothing
stored, two answers in R3), no `quickstart.md` (the tasks carry the checks).

**Files touched**: decided per slice in `tasks.md`, from the graph at the time.

## Complexity Tracking

None.
