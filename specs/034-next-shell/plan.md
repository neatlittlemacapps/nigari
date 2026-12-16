# Implementation Plan: The new frontend's shell and navigation

**Branch**: `claude/next-shell-1211` | **Date**: 2026-12-16 | **Spec**: [spec.md](spec.md) | **Issue**: #1211 (group 1)

**Input**: Feature specification from `/specs/034-next-shell/spec.md`

## Summary

`web-next/` gets the shell `web/` has: a sidebar (workspace switcher,
Search, New page, Favourites, the page tree in the workspace's tree mode,
Trash, user menu), document tabs, Notes mode, search on Ctrl+K, a drawer on
phones, and addresses that open all of it. It replaces spec 033's flat page
list. No server change: every action calls a route `web/` already calls.

Delivered in slices, each its own pull request to main:

0. **Mockup** (structural change, owner's rule of 2026-11-26): desktop and
   phone, light and dark, of the sidebar with the tree in both modes, the
   tab bar, the Notes column, the search box, the trash and the user menu.
   Approved by the owner on 2026-12-16 ("Ok"), the private Design canvas
   "Shell mockup (spec 034)", with C1 (a 260 px sidebar: switcher and
   collapse, Search, New page, Favourites, the tree in the workspace's mode,
   Trash and the person at the foot), C2 (tabs above the top bar on a wide
   screen; ‹ Pages goes), C3 (Notes as a 300 px column, Tags in the
   sidebar), C4 (search and trash as dialogs in the middle; Delete forever
   confirms), C5 (phone: no tabs, ☰ opens a drawer of 44 px rows) and C6 (a
   database opens a "later version" page) as proposed.
1. **Design-system pieces** (R1): `ui/Tree`, `ui/Drawer`, `ui/SearchBox`,
   `ui/DocTabs`, each with a catalogue section and a README entry, before
   any screen uses them.
2. **Shell and tree** (US1, US4, US7): the layout with the sidebar beside
   every signed-in screen, the tree in either mode, the workspace switcher,
   live updates, collapse, the phone drawer, `/` and the "not here yet"
   screen for databases. The flat list goes.
3. **Arranging pages and the trash** (US2, US5): the page actions list,
   the row menu and right-click, New page, drag to move, the trash.
4. **Search and the user menu** (US3, US6).
5. **Tabs and Notes mode** (US8, US9).

## Technical Context

**Language/Version**: TypeScript 5.6 + React 18 (`web-next/src/`). No Go change.

**Primary Dependencies**: Base UI and Tailwind token classes, already in `web-next/`. No new package: drag is the browser's own, as in `web/` and the editor's block drag (R4).

**Storage**: None on the server. In the browser, the same `localStorage` keys `web/` uses where a setting is shared (R3), plus one new key for expanded branches.

**Testing**: Playwright on `withNextFixture` (`web/tests/fixture.mjs`): one spec per slice (tree and live update, page actions and trash, search and user menu, tabs and Notes mode), keyboard paths and 390 px. Catalogue sections for the four components through `web/tests/catalog.mjs web-next`. Each new regression test mutation-checked.

**Target Platform**: The binary with `NIGARI_NEXT=1`.

**Performance Goals**: SC-003 (5,000 pages drawn within 300 ms of arriving) measured on a seeded test instance; only expanded branches are rendered. Main chunk within `nextBundleGzip`; trash, search results and Notes list may load on demand if the budget needs it, measured first.

**Constraints**: `check-ui.mjs` (tokens only, components own their look). Real instances untouched.

**Scale/Scope**: About 2,700 lines of `web/` shell (Sidebar, SidebarMenus, TrashSection, SearchModal, UserMenu's three items, TabBar, NotesList) rebuilt, not copied.

## CodeGraph

- `codegraph explore "Sidebar page tree workspace switcher SearchModal TrashSection UserMenu TabBar navigation"`: `App` renders `Sidebar` once; `Sidebar` renders `TrashSection`, `UserMenu` and the `TreeItem`s, and gets every action as a prop or calls `api` itself. `TabBar` and `SearchModal` each have one caller, `App`. No tests reach any of them within three hops: what they do is learned from the source and the browser specs, which the new specs cover again.
- `codegraph callers PageList` and `useRoute`: one caller each, the new frontend's `App`. Replacing the list touches only `App` and `router.ts`.
- `treeMode.ts` (`childrenForSection`, `topLevelForDocs`): the one rule for where a child database shows. Its comments record two bugs from getting it wrong. The new tree imports it (R2) rather than restating it.
- Source of `App` (`web/`): the event stream (`/api/events`, a `pages` event reloads the list after 250 ms; reload on every reconnect; a 60-second watchdog) and the shared `localStorage` keys `nigari-ws`, `nigari-tabs`, `nigari-recents`, `nigari-notes-mode`, `nigari-sidebar-collapsed`, `nigari-theme`. Expanded branches are not kept today (`useState(new Set())`), so FR-003's keeping of them is new.
- `server/server.go` routes: pages (create, patch, duplicate, delete), favourites, search, workspaces and events all exist with their checks. Nothing on the server is added or changed.
- Checks: `check-content-actions.mjs` and `check-menu-icons.mjs` read `web/` only; `web-next/scripts/check-editor.mjs` holds the same rules for `web-next/` (`actions/block.ts`, `editor/menuIcons.tsx`), so the page list joins it (R5).

## Constitution Check

- I. One binary, no external services ✅ No new dependency or service.
- II. Agent parity ✅ No new capability: agents already make, move, trash, restore, favourite and search pages over MCP. The shell is how a person reaches them.
- III. Gates are one function ✅ No gate touched; every action goes through the existing routes.
- IV. Derive from code ✅ `treeMode.ts` imported, not restated; the page actions list is checked (R5).
- V. English source ✅ Strings through `t()`, de/es/nl per slice.
- VI. Every surface, every time ✅ Table below.
- VII. Measured, not assumed ✅ SC-003 and the bundle measured per slice.

## Decisions

- **R1. Four new `ui/` components.** `Tree` (rows with indent, chevron, icon, title, a ⋯ and drop zones before, inside and after; arrow keys, Right and Left to expand; the rows it is given, nothing fetched); `Drawer` (a panel from the left over the page on a phone, Base UI's dialog, as `SidePanel`'s sheet is from the bottom); `SearchBox` (a dialog with a field and a list of results, arrow keys and Enter); `DocTabs` (the tab row of open pages, close button, middle-click). Turned down: `SidePanel` with a `side` prop for the drawer (its wide form takes no focus and stays open beside the page, the drawer's opposite); `OptionList` for search results (it leaves focus in the editor, built for `/` and `[[`); `ui/Tabs` for open pages (a tab row of fixed choices, no closing). **Widths from tokens that exist** (slice 1): the sidebar and the drawer `popover.width` (320 px; the mockup's 260 and 85% were sketches), the search box `dialog.width.md` (520 px). Turned down: new `sidebar`/`search` tokens now, because any token added to `component.tokens.json` rewrites `web/src/tokens.css`, which 66 wiki screenshots hash, so all of them would have to be retaken for a value `web/` does not use; they come with the switch (#1214), when the shots are retaken anyway.
- **R2. `treeMode.ts` shared.** `web-next/` imports the same module from `web/src/` (it has no imports of its own, by design; the editor already imports `dropTarget.ts` and `columnWidths.ts` this way), so the rule cannot drift between frontends. Turned down: a copy in `web-next/` (two places to get it wrong a third time).
- **R3. Browser settings shared with `web/`.** Same keys and same value shapes for workspace, tabs, recently opened, Notes mode, collapsed sidebar and theme (spec 032 already reads the theme). A person who restarts the instance with or without `NIGARI_NEXT` finds the same state. Language stays the server-side preference (`/api/me/prefs`), which both already read. Expanded branches get a new key, `nigari-expanded`, a list of page ids per workspace; `web/` does not read it.
- **R4. Drag with the browser's own drag and drop**, as `web/`'s sidebar does, with `ui/DropLine` for before and after and a tinted row for inside. Not on touch (spec edge case). Turned down: a drag library (bundle, and a third way of dragging next to `web/`'s and the editor's).
- **R5. A page actions list in `web-next/src/actions/page.ts`**, from which the row menu and the right-click menu are built, as the Content actions surface requires. `web-next/` already checks its own lists and icons: `check-editor.mjs` fails a block action without an icon in `editor/menuIcons.tsx`, and draws every icon to find two alike. The page list joins that check, with its icons in the same table, in slice 3 with the list itself. Turned down (found while building slice 1): extending `web/`'s `check-content-actions.mjs` and `check-menu-icons.mjs`, which test `web/`'s files by name and would duplicate a rule `web-next/` already holds.
- **R6. Live updates as in `web/`.** One event stream for the shell; a `pages` event reloads pages, favourites and trash after 250 ms; every reconnect reloads; a 60-second silence rebuilds the stream. The page screen's own socket is unchanged.
- **R7. `/` opens the active tab** (or, with no tabs, the last opened page; or a home screen with New page and the recently opened list). Unknown addresses go to `/`. The database screen and any other screen not yet built say "This opens in a later version of the new frontend" with the page's title.

## Surfaces

| Surface | Changes | Owner |
|---------|---------|-------|
| Domain logic and gates | No change: every action calls an existing route with its checks; readers are refused by the server and shown the message (FR-005, FR-006). | backend |
| Schema and queries | No change: no table, column or query added. | backend |
| REST routes | No change: pages, favourites, search, workspaces, events as `web/` uses them. | backend |
| MCP tools | No change: agents already have every capability here; the shell is a person's way to reach them. | mcp |
| Closed-to-agents list | No change: nothing new is closed or opened. | mcp |
| UI components | `web-next/` only: the shell, tree, drawer, search, trash, user menu, tabs and Notes column, light and dark, keyboard path for each; `web/` unchanged. | ui |
| Translations | Every new string in `web-next/` in de, es and nl, per slice; reused from `web/`'s wording where the meaning is the same. | i18n |
| Server error codes | No new code; the refusals shown (no right to write, not found) already have entries in `web-next/src/serverErrors.ts`, or get them from `web/`'s list where missing. | i18n |
| Wiki | Deferred to #1214: lines added to #1215's "Wiki to write at the switch" (sidebar, tree modes, tabs, Notes mode, search, trash, phone drawer). | wiki |
| Tests | Playwright per slice on `withNextFixture` (tree, live update, both tree modes, page actions, drag, trash, search, user menu, tabs, Notes mode, 390 px); catalogue sections; `check-editor.mjs` over the page list (R5). | test |
| Performance | No new query. The tree renders expanded branches only; SC-003 measured on a 5,000-page seeded instance. | perf |
| Manifest | No change: no route or tool. | mcp |
| Design system | Four new components (R1) in `web-next/src/ui/` with catalogue and README, built before their screens; tokens only, under `check-ui.mjs`; phone controls 44 × 44 (`finger`). | ui |
| Storage budgets | No change: no query on a hot path. | perf |
| Page containers | The shell holds the full page; side and centre peek are group 2 (rows). The page screen's top bar keeps its controls and gains the drawer button on phones. | ui |
| Aggregation | No change: no property type. | backend |
| Stored data | No change on the server. Browser keys shared with `web/` (R3); one new key, `nigari-expanded`. | ui |
| Outside names | New: the browser key `nigari-expanded`. Existing keys reused with their shapes unchanged. | ui |
| Menu icons | The row menu, right-click menu, workspace switcher and user menu are `ui/Menu`; each function one icon, icons in `web-next/src/editor/menuIcons.tsx`, checked by `check-editor.mjs` (R5). | ui |
| View lock | No change: nothing here writes a database's views. | backend |
| Cross-origin requests | No change: no new route or socket; the event stream is the existing one. | backend |
| Embedded views | No change: no view read by id. | ui |
| Content actions | Page actions listed once in `web-next/src/actions/page.ts`; both page menus built from it; the actions left for later groups (export, move to workspace, templates) named there with their reason (R5). | ui |
| File references | No change: workspace pictures and page icons are shown, not stored. | backend |
| Protocol era | No change: no MCP answer. | mcp |
| Desktop app | No change: it loads what the server serves. | ui |
| Outside writes | No change: no new door that writes a body. | backend |
| Second frontend | Lands in `web-next/` only. The shared browser keys (R3) and `treeMode.ts` (R2) keep the two frontends in step; `web-next/`'s own check holds its action lists (R5). | ui |
| Body shapes | No change: the shell reads page metadata, never bodies. | backend |

**New concepts**: none for the registry. The shared browser keys are recorded under Second frontend's existing rule.

**Parity statement**: No capability changes. Agents make, move, trash, restore, favourite and search pages over MCP as before; the new shell only gives people the same actions in the new frontend.

## Project Structure

```text
specs/034-next-shell/
├── spec.md
├── plan.md
└── tasks.md         # /speckit-tasks
```

No `research.md` (the decisions are above), no `data-model.md` (no new
entity on the server; the one browser key is in R3), no `contracts/` (no
route or tool), no `quickstart.md` (the tasks carry the checks).

**Files touched**: decided per slice in `tasks.md`, from the graph at the time.

## Complexity Tracking

None.
