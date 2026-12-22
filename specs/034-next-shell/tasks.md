---
description: "Tasks for spec 034: the new frontend's shell and navigation in web-next/"
---

# Tasks: The new frontend's shell and navigation

**Input**: `specs/034-next-shell/` (spec.md with Q1–Q2, plan.md with R1–R7
and the approved mockup C1–C6).

**Tests**: requested by the spec (SC-001 to SC-006). Every new browser test is
mutation-checked: switch off the code it guards, rebuild, see it fail, restore.
Browser tests run on `withNextFixture` (`web/tests/fixture.mjs`) after
`cd web-next && npm run build` on the branch.

**Issues**: parent #1409 (sub-issue of #1211); tasks T001–T045 are #1410–#1454

**Delivery**: one pull request per slice (plan, Summary). Slice 1 is T002 to T007; T001 goes with slice 3;
slice 2 is US1, US4 and US7; slice 3 is US2 and US5; slice 4 is US3 and US6;
slice 5 is US8 and US9; the last phase rides with slice 5. Each slice ends with
the gate, `/code-review`, CodeGraph `sync` and `callers` on what it added, and
`ux-ui-audit` (light and dark, 1280 and 390 px) when anything is visible.

## Format: `[ID] [P?] [Story] [surface] Description`

## Phase 1: Setup

- [x] T001 [test] `web-next/scripts/check-editor.mjs`: the page actions list (`web-next/src/actions/page.ts`, T022) held to the block list's rules: every action has its icon in `web-next/src/editor/menuIcons.tsx`, one function one icon, a left-out action names its reason (R5). Built in slice 3, with T022. Mutation-check: an action without an icon, and a left-out action without a reason, must fail.
- [x] T002 [P] [ui] `web-next/src/settings.ts`: the browser settings shared with `web/` (R3): read and write `nigari-ws`, `nigari-tabs`, `nigari-recents`, `nigari-notes-mode`, `nigari-sidebar-collapsed` with the same value shapes `web/src/App.tsx` uses, and the new `nigari-expanded` (page ids per workspace). A browser that refuses storage falls back to defaults, as `main.tsx` does for the theme. Head comment: why the keys are shared and that the shapes must not change.

## Phase 2: Foundational (blocking): the design-system pieces (R1)

**Purpose**: the four components every screen uses, each with a catalogue section in `web-next/catalog/main.tsx` and a `## Name` entry in `web-next/src/ui/README.md`, under `check-ui.mjs`.

- [x] T003 [P] [ui] `web-next/src/ui/Tree.tsx`: rows with indent, chevron, icon, title, an optional trailing mark ("Shared", "Collection"), and on hover or focus + and ⋯; the rows it is given, nothing fetched. Arrow keys move, Right and Left expand and collapse, Enter opens; focus visible. Drop zones before, inside and after with `ui/DropLine` and a tint (R4), only when not on touch. Indent stops growing past a set depth on a phone. Renders expanded branches only.
- [x] T004 [P] [ui] `web-next/src/ui/Drawer.tsx`: a panel from the left over the page on a phone (`popover.width`, 320 px, never wider than the screen; from Base UI's dialog): focus goes in, Escape or a press outside closes it, focus returns to the button that opened it (C5).
- [x] T005 [P] [ui] `web-next/src/ui/SearchBox.tsx`: a dialog in the middle of the screen with a field and a list; ↑ ↓ move, Enter picks, Escape closes and focus returns; an optional heading over the list ("Recently opened"); a footer of key hints (C4). Also serves the trash's dialog (its own field and rows with actions).
- [x] T006 [P] [ui] `web-next/src/ui/DocTabs.tsx`: the row of open pages above the top bar (C2): active tab marked, close button with its name ("Close tab {title}"), middle-click closes, overflow scrolls sideways.
- [x] T007 [test] `web/tests/catalog.mjs web-next` covers the four new sections (it runs every catalogue section); add a keyboard step for Tree and SearchBox in the catalogue test if the existing per-section checks do not reach them.

**Checkpoint**: slice 1 pull request.

## Phase 3: User Story 1 - Finding and opening pages from a sidebar (P1) 🎯 MVP

**Goal**: a sidebar beside every signed-in screen with the tree in the workspace's tree mode.

**Independent Test**: open a page three levels deep from the tree, reload, same branches open and the page marked.

- [x] T008 [US1] [ui] `web-next/src/shell/Shell.tsx`: the layout (C1): the 260 px sidebar beside the screen, `PageScreen` and the other screens inside it; collapse with «, a button brings it back, kept in `nigari-sidebar-collapsed`. `web-next/src/App.tsx` renders the shell for a signed-in person.
- [x] T009 [US1] [ui] `web-next/src/shell/useShelf.ts`: pages, favourites and workspaces loaded once and kept current from `/api/events` (R6): a `pages` event reloads after 250 ms, every reconnect reloads, 60 s of silence rebuilds the stream; one stream for the shell.
- [x] T010 [US1] [ui] `web-next/src/shell/Sidebar.tsx`: Search and New page buttons (wired in US3 and US2), Favourites, and the tree from `ui/Tree`: Documents and Collections as two sections, or one Pages tree, by the workspace's `treeMode`, through `childrenForSection` and `topLevelForDocs` imported from `web/src/treeMode.ts` (R2); counts as `web/` shows them; expanded branches kept in `nigari-expanded`; the open page marked and its parents expanded.
- [x] T011 [US1] [ui] `web-next/src/router.ts`: `/` opens the active tab, else the last opened page, else the home screen (R7); unknown addresses go to `/`; `web-next/src/pages/Home.tsx` with New page and the recently opened list.
- [x] T012 [US1] [ui] `web-next/src/pages/NotYet.tsx`: a database, or another screen not yet built, opens its title and "This opens in a later version of the new frontend." (C6, FR-010).
- [x] T013 [US1] [ui] Remove `web-next/src/pages/PageList.tsx` and its strings; the page screen's ‹ Pages link goes (C2), `PageScreen` keeps its other top-bar controls.
- [x] T014 [P] [US1] [i18n] `web-next/src/locales/{de,es,nl}.json`: every new string of US1, with `web/`'s wording where the meaning is the same.
- [x] T015 [US1] [test] `web/tests/next-shell.mjs`: nested pages in both tree modes; open a deep page from the tree; reload keeps branches and mark; a database under a document shows in exactly one place in each mode; a change in a second tab (and over REST, as an agent would) shows within 2 s (SC-002); a database opens the "later version" page; keyboard path through the tree.
- [x] T016 [US1] [perf] Measure SC-003 on a seeded instance of 5,000 pages: time from the pages answer to the tree drawn, median of five; record it in the pull request.

## Phase 4: User Story 4 - Switching workspaces (P2)

**Goal**: the switcher at the top of the sidebar.

- [x] T017 [US4] [ui] `web-next/src/shell/WorkspaceSwitcher.tsx`: picture and name with a chevron, a `ui/Menu` of the person's workspaces; the choice kept in `nigari-ws`; a page opened from another workspace switches the sidebar to it; the open page never shows the other workspace's content.
- [x] T018 [P] [US4] [i18n] `web-next/src/locales/{de,es,nl}.json`: US4's strings.
- [x] T019 [US4] [test] `web/tests/next-shell.mjs`: two workspaces, switch, reload keeps it; a link into the other workspace switches.

## Phase 5: User Story 7 - On a phone (P1)

**Goal**: the sidebar as a drawer below the phone width.

- [x] T020 [US7] [ui] `web-next/src/shell/Shell.tsx` and `web-next/src/pages/PageScreen.tsx`: below the phone width, ☰ at the left of the top bar opens the sidebar in `ui/Drawer`; picking a page closes it; every control 44 × 44 (`finger`); no dragging on touch (C5).
- [x] T021 [US7] [test] `web/tests/next-shell.mjs` at 390 px: open the drawer, expand, open a child, drawer closed and child shown; Escape and a tap outside close it, focus returns to ☰; rows measure at least 44 px.

**Checkpoint**: slice 2 pull request (US1, US4, US7).

## Phase 6: User Story 2 - Making and arranging pages (P1)

**Goal**: the page actions from the sidebar.

- [x] T022 [US2] [ui] `web-next/src/actions/page.ts`: the page actions list (R5): Add inside, Add to / Remove from favourites, Open in new tab; Rename, Duplicate, Move to top level; Move to trash. Export Markdown, Move to workspace and the template actions are named as left out with their reason (groups 4 and 5). Actions that change a page are left out for a page the person may only read (FR-006). Icons from one function each.
- [x] T023 [US2] [ui] `PageMenu` in `web-next/src/shell/menus.tsx` (the sidebar's lazy menus chunk, beside the person's and the workspaces'), run by `web-next/src/shell/usePageCommands.ts`: the row's ⋯ and a right-click open `ui/Menu` from that list (a sheet on a phone); Rename edits the title in the row; each action calls the existing route (`createPage`, `PATCH /api/pages/{id}`, `POST /api/pages/{id}/duplicate`, favourites, `DELETE /api/pages/{id}`) and a refusal shows the server's message (`web-next/src/serverErrors.ts`, entries added from `web/`'s list where missing).
- [x] T024 [US2] [ui] `web-next/src/shell/Sidebar.tsx`: New page makes an untitled page in the current workspace and opens it with the caret in its title; + on a row adds a page inside.
- [x] T025 [US2] [ui] `web-next/src/shell/Sidebar.tsx`: drag a row before, after or inside another (R4) through `PATCH /api/pages/{id}`; a drop into the page's own subtree is refused before it is sent.
- [x] T026 [P] [US2] [i18n] `web-next/src/locales/{de,es,nl}.json`: US2's strings.
- [x] T027 [US2] [test] `web/tests/next-shell-actions.mjs`: make a page and a child, rename, drag to the top level, favourite, duplicate, trash the copy, each checked in the tree and after a reload; a reader sees no changing actions; a refused action shows its message and changes nothing; a drop into its own child is refused.

## Phase 7: User Story 5 - The trash (P2)

**Goal**: Trash at the sidebar's foot opens a dialog.

- [x] T028 [US5] [ui] `web-next/src/shell/Trash.tsx`: in `ui/SearchBox`'s dialog form (C4): the workspace's trashed pages, newest first, "Deleted by {name} · {when}" (an agent marked as in `web/`), pages trashed with their parent under it; its own search; Restore; Delete forever after a confirmation; kept current by T009.
- [x] T029 [P] [US5] [i18n] `web-next/src/locales/{de,es,nl}.json`: US5's strings.
- [x] T030 [US5] [test] `web/tests/next-shell-actions.mjs`: trash a page, find it by search, restore it to its old place (top level when its parent is gone); trash again, Delete forever with Cancel then with confirm.

**Checkpoint**: slice 3 pull request (US2, US5).

## Phase 8: User Story 3 - Searching (P1)

- [x] T031 [US3] [ui] `web-next/src/shell/Search.tsx`: Ctrl+K / ⌘K (a key handler on the shell, not a global one in a component) and the Search button open `ui/SearchBox`: empty, recently opened pages (`nigari-recents`); typed, `GET /api/search` across workspaces with title, icon and workspace; picked, the page opens; "No results" when none.
- [x] T032 [P] [US3] [i18n] `web-next/src/locales/{de,es,nl}.json`: US3's strings.
- [x] T033 [US3] [test] `web/tests/next-shell-search.mjs`: the shortcut opens it, recent pages listed, typing finds a page by its text, ↓ and Enter open it, Escape returns focus.

## Phase 9: User Story 6 - The user menu (P2)

- [x] T034 [US6] [ui] `web-next/src/shell/UserMenu.tsx` (built as `PersonMenu` in `shell/menus.tsx`, the menus' own chunk; theme in `src/theme.ts`): the person at the sidebar's foot opens `ui/Menu`: Theme (Light, Dark, System, written to `nigari-theme` and applied at once), Language (the person's preference through `PUT /api/me/prefs`), Notes mode (wired in US9), Sign out.
- [x] T035 [P] [US6] [i18n] `web-next/src/locales/{de,es,nl}.json`: US6's strings.
- [x] T036 [US6] [test] `web/tests/next-shell-search.mjs`: dark from the menu survives a reload; a language change shows the interface in it; Sign out lands on the sign-in.

**Checkpoint**: slice 4 pull request (US3, US6).

## Phase 10: User Story 8 - Document tabs on the desktop (P2)

- [x] T037 [US8] [ui] `web-next/src/shell/useTabs.ts` and `Shell.tsx`: open pages as tabs in `ui/DocTabs` above the top bar on a wide screen, kept in `nigari-tabs` with `web/`'s shape; opening a page makes or activates its tab; closing the active one opens its neighbour, the last one the home screen; Ctrl+Alt+←/→ cycles; back and forward restore the tabs (history state as `web/` writes it); none on a phone. (Rules in `shell/tabs.ts`, checked by `scripts/check-tabs.mjs`.)
- [x] T038 [P] [US8] [i18n] `web-next/src/locales/{de,es,nl}.json`: US8's strings.
- [x] T039 [US8] [test] `web/tests/next-shell-tabs.mjs`: open three, close the middle, cycle with the keys, reload keeps two and the active one, back restores the earlier set; no tab row at 390 px.

## Phase 11: User Story 9 - Notes mode (P3)

- [x] T040 [US9] [ui] `web-next/src/shell/NotesList.tsx`: with Notes mode on (`nigari-notes-mode`), a 300 px column between sidebar and page on a wide screen, in the drawer above the tree on a phone (C3): the workspace's documents newest first with title, first line and when; a Tags section in the sidebar filters it, Clear filter clears. (Which pages are notes in `shell/notes.ts`, checked by `scripts/check-notes.mjs`; the cards are `ui/NoteList`; the Documents tree steps aside while it is on, as in `web/`.)
- [x] T041 [P] [US9] [i18n] `web-next/src/locales/{de,es,nl}.json`: US9's strings.
- [x] T042 [US9] [test] `web/tests/next-shell-tabs.mjs`: Notes mode on, pick a tag, open a note, reload still on; set in `web/`'s key, on in the new frontend; off removes the column.

## Phase 12: Polish

- [x] T043 [wiki] Issue #1215, "Wiki to write at the switch": lines for the sidebar, both tree modes, tabs, Notes mode, search, trash, the user menu and the phone drawer.
- [x] T044 [perf] The main chunk measured against `nextBundleGzip` at each slice; if over, load the trash, search results or notes list on demand, measured again; never raise the budget without the owner.
- [x] T045 [ui] `ux-ui-audit` of the whole shell on the test instance, light and dark, 1280 and 390 px; findings fixed or filed under #1215.

**Checkpoint**: slice 5 pull request (US8, US9, Polish).

## Dependencies

- Phase 1 and 2 before every story; T002 before any story that keeps a setting.
- US1 before every other story (the shell and `useShelf`). US4 and US7 follow US1.
- US2 before US5 (Move to trash). US3 and US6 need only US1. US9 needs US6 (its switch).
- US8 needs US1; US9 needs US7 for its phone form.

## Parallel opportunities

- T003–T006 are four components in four files.
- Each story's translation task runs beside its UI tasks once the strings are fixed.
- US3 and US6 can be built side by side after slice 3.

## Implementation strategy

MVP is slice 2 (US1, US4, US7): with it the new frontend can reach every page.
Each later slice adds a story group and is mergeable on its own.
