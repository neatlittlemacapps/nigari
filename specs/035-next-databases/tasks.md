---
description: "Tasks for spec 035: the databases core in web-next/"
---

# Tasks: Databases core in the new frontend

**Input**: `specs/035-next-databases/` (spec.md with its answers, plan.md with
R1–R8 and the approved mockup D1–D6).

**Tests**: requested by the spec (SC-001 to SC-007). Every new test is
mutation-checked: switch off the code it guards, rebuild, see it fail, restore.
Browser tests run on `withNextFixture` (`web/tests/fixture.mjs`) after
`cd web-next && npm run build` on the branch.

**Issues**: parent #1478 (sub-issue of #1211); tasks T001–T055 are #1479–#1533

**Delivery**: one pull request per slice (plan, Summary), named at each
checkpoint. Each ends with the gate, `/code-review`, CodeGraph `sync` and
`callers` on what it added; a visible one also with a short `ux-ui-audit`
(light and dark, 1280 and 390 px) and its strings in de, es and nl. Before each,
one open bug is closed in its own small pull request.

## Format: `[ID] [P?] [Story] [surface] **Title.** Description`

## Phase 1: Setup: a calculation per column, on the server (FR-004, FR-004a, R3)

**Independent Test**: set a column's average over MCP, read it back over both doors, see it refused for a text column and while the views are locked.

- [x] T001 [backend] **A view keeps a calculation per column, checked on save.** `checkViewCalcs` in a new `server/viewcalcs.go`: `calcs` maps a property id to `none`, `count`, `filled`, `empty`, `percent_filled`, `sum`, `avg`, `min`, `max`, `earliest` or `latest`; `sum`, `avg`, `min`, `max` only on a number, formula or rollup, `earliest` and `latest` only on a date; only on a table; an empty map removes the key. Strict for each entry this save changes; a stale entry is kept and drawn as the default (R3). Called from `normalizeViews` (`server/viewopen.go`) and `applyViewSpec` (`server/mcp_schema.go`); REST answers 400 `invalid_view_calculation`; `calcs` joins `viewAuditKeys`.
- [x] T002 [mcp] **Agents set and read a column's calculation.** `set_view` takes `calculations` (`server/mcp.go`, `viewSpec`): a map, an empty value back to the default, an unknown id refused; an embed's views too; the description says which calculation fits which type. `get_collection` returns it on the view; one line in `server/skill.go`; `wiki/mcp-tools.md`.
- [x] T003 [P] [ui] **The calculation's names and error in the frontends.** `calcs` on `ViewDef` (`web/src/types.ts`); the names and which type takes which in `web/src/viewCalcs.ts`, with the figures' own function there (rows and a property in, a figure out; today's default when nothing is chosen); `invalid_view_calculation` in both `serverErrors.ts`, de, es, nl.
- [x] T004 [test] **Tests for the calculation, both doors.** `server/viewcalcs_test.go`: each refusal, stale entries, untouched bytes of older views; a case in `TestEveryViewDoorIsRefusedWhileLocked`, in `server/testdata/embedviews`, in `parityActs`, and in both protocol eras through `mcpRequest`. `web/scripts/check-view-calcs.mjs`: the Go and TypeScript names and type rules agree, and the figures on sample rows. A browser check that `web/` keeps a stored calculation when it saves a column width.

**Checkpoint**: slice 1 pull request.

## Phase 2: Foundational (blocking): design-system pieces for reading (R1, R2)

**Purpose**: what every later slice draws with. Each has a catalogue section and a `web-next/src/ui/README.md` entry.

- [x] T005 [ui] **Rules that mix with web/'s interface get a module of their own.** From `web/src/rowDrag.ts`, `pageOpen.ts`, `filesValue.ts` and `layoutChange.ts`, move the pure part into modules both frontends import (R1). No change in behaviour: `web/`'s specs on row dragging, opening rows and files pass unchanged.
- [x] T006 [P] [ui] **`ui/OptionChip`.** One chip for a select, multi-select, status, person and relation, in every place (FR-021); a long name is cut with its full name on hover and read out; colours from the data roles, in light and dark.
- [x] T007 [P] [ui] **`ui/Table`, on a wide screen.** Headings, cells, group headers, a foot; the grid keyboard pattern (arrows, Home, End, Enter, Escape, one Tab stop); column widths; blocks of rows out of sight replaced by their measured height above 200 rows, never the block with focus, an open editor or a dragged row (R4).
- [x] T008 [ui] **`ui/Table`, stacked on a phone.** From the same rows (D1, 4A): the name with its leading checkbox and ⋯, the properties under it two side by side with the label above the value, a long value over the full width, an empty property left out (D3), "Part of …" above a sub-item's name (D2); every control 44 px high, nothing scrolls sideways.
- [x] T009 [P] [ui] **A value drawn for every property type.** `web-next/src/database/Value.tsx`: the 16 types, computed ones included, read only, the same in a cell and on a row's page; numbers, bars and rings as set; links, files, the checklist's progress.
- [x] T010 [test] **Catalogue and keyboard checks for the new pieces.** `web/tests/catalog.mjs web-next` over the new sections with long text, no value and forty columns, at 1000 and 390 px, and the table's keyboard path.

**Checkpoint**: slice 2 pull request.

## Phase 3: User Stories 1 and 8: the table, and on a phone (P1) 🎯 MVP

**Goal**: a database opens in the new frontend and is worked in, on a wide screen and a phone.

**Independent Test**: change one value of each editable type, add and rename a row, reload, find all of it, in the current frontend too; the same at 390 px by touch.

- [x] T011 [US1] [ui] **A database's data, live.** `web-next/src/database/useDatabase.ts`: schema, views and rows through the existing routes in their batches, the first shown before the rest arrive; the event stream reloads rows, schema, views and lock (FR-006); a value is shown at once and put back with the reason when refused, "Not saved" while offline (R7); where views are read and saved is a parameter (R6).
- [x] T012 [US1] [ui] **The database screen.** `web-next/src/pages/DatabaseScreen.tsx` in its own chunk behind `OnDemand` (SC-006), opened by `PageScreen` and the tree in place of `NotYet`: title, view tabs with the last open one kept, the table in the view's order, the leading checkbox, default totals; a view of a later type says so and keeps its settings (FR-014); three different sentences for no properties, no rows and no match.
- [x] T013 [P] [US1] [ui] **Editors for text, number, date, checkbox, links.** `ui/ValueEditor` parts opened in place from a cell: Enter and leaving save, Escape keeps the old value; the same values stored as `web/`; catalogue sections.
- [x] T014 [P] [US1] [ui] **Editors for options, people and relations.** Search, pick, make and clear; a hundred options stay usable; a status by its groups; who may be picked respected; a relation never names a row the person may not see.
- [x] T015 [P] [US1] [ui] **Editors for files and the checklist.** Upload, order and remove files; the checklist whole: add, tick, rename, order and remove items, with its progress (FR-003).
- [x] T016 [US1] [ui] **New rows.** New takes what the filters pin down (`collectionRow.ts`, FR-009), puts its name ready to type, and says so with a link when the row does not match the view; nothing is offered to a reader.
- [x] T017 [US8] [ui] **The database on a phone.** The views as one button with a list, the stacked rows, editors and menus as sheets from the bottom, values edited in place.
- [x] T018 [P] [US1] [i18n] **Strings of the table and its editors** in `web-next/src/locales/{de,es,nl}.json`, with `web/`'s wording.
- [x] T019 [US1] [test] **Browser tests of the table.** `web/tests/next-database.mjs`: every type edited, reloaded and read in `web/`; Escape; a refusal; a change from another window within 2 s without losing a cell being typed in (SC-004); a reader; keyboard only; 390 px by touch with 44 px measured.
- [x] T020 [US1] [test] **Both frontends show the same table.** `web/tests/next-database-parity.mjs`: a seeded database with every type, every table view opened in both, the same rows, order and totals (SC-001); each later slice adds its part (filters, groups).
- [x] T021 [US1] [perf] **Measure 5,000 rows.** First rows within 1 s (SC-002), a key in a cell within 100 ms (SC-003), median of five on a seeded instance; the first load within `nextBundleGzip`. In the pull request; a missed figure stops the merge.

**Checkpoint**: slice 3 pull request.

## Phase 4: User Story 2: a row as a page, and beside the table (P1)

**Goal**: rows open with their properties, as page, side peek or centre peek.

**Independent Test**: from a Side peek view, change a property and the text, open another row, press Back twice and stand on the table alone.

- [x] T022 [US2] [ui] **`ui/PropertyList` on a row's page.** Between title and text in `PageScreen`: every property with the table's editors, each property's page visibility, "N more properties", and who may not edit (FR-007).
- [x] T023 [US2] [ui] **`ui/Peek` and opening a row.** Side or centre as the view says, filling a phone's screen; `PageScreen` inside with title, properties, text, comments and save state; focus in and back to the row, Escape; the open row tinted; Ctrl/⌘-click opens a tab.
- [x] T024 [US2] [ui] **A peek's address and Back.** The same address as `web/`: a reload and a copied link open it again, Back steps through the rows and then closes, a filter that hides the row leaves it open.
- [x] T025 [P] [US2] [i18n] **Strings of the row page and peek** in `web-next/src/locales/{de,es,nl}.json`.
- [x] T026 [US2] [test] **Browser tests of the row page and peek.** `web/tests/next-row.mjs`: the independent test, both peeks, reload, copied link, keyboard, 390 px, and a property edited in the peek shown in the table.

**Checkpoint**: slice 4 pull request.

## Phase 5: User Story 3, first half: the filter bar (P1)

**Goal**: filter, sort and quick filters in one bar, personal until saved (FR-011, FR-011a, R8, D6).

**Independent Test**: as two people on one view, filter as the first, see the second's unchanged, save for everyone, see it change.

- [x] T027 [US3] [ui] **`ui/FilterBar`.** The sort, a chip per filter in words, a chip without a value in a quieter look, + Filter with a property search, Reset and Save for everyone at the end only when there is something to save; wraps on a wide screen, scrolls sideways on a phone; `ChipPopover` given a set and an unset look, and a sheet on a phone; catalogue.
- [x] T028 [US3] [ui] **Every condition of every type in a chip.** The condition's menu, the values with the editors' choosers, dates relative and exact, a status's groups, "me"; Remove; what the bar cannot edit is kept as stored and can only be removed.
- [x] T029 [US3] [ui] **Personal filter, sort and quick filters.** Through `viewState.ts` and the existing route: chips are stored filters, the person's own, or quick picks; Save for everyone turns a chip without a value into a quick filter within its types and limit, and says when it cannot; the toolbar's button shows or hides the bar (`nigari-filter-bar`) and, hidden, counts the filters; while locked only one's own.
- [x] T030 [P] [US3] [i18n] **Strings of the filter bar** in `web-next/src/locales/{de,es,nl}.json`, conditions in `web/`'s wording.
- [x] T031 [US3] [test] **Browser tests of the filter bar.** `web/tests/next-filter-bar.mjs`: two people; Reset; a chip without a value; a quick filter; a filter made in `web/` for every type and condition shown and giving the same rows (T020's file); keyboard; 390 px.

**Checkpoint**: slice 5 pull request.

## Phase 6: User Story 3, second half: groups and totals (P1)

**Independent Test**: group by Status, add a row in a group, add a group, choose Average, and see it all in another window except the empty group.

- [x] T032 [US3] [ui] **Grouping.** Every property that can group, periods, order, a status by its groups, hidden and empty groups, folding per person, through `rowGroups.ts`; the group menu; a row in several groups; the same on a phone.
- [x] T033 [US3] [ui] **Choosing a column's calculation.** From the foot cell and the heading's menu, only those that fit the type; the table and each group show it; no line when all are none; a phone's totals line opens the same menu (D4).
- [x] T034 [US3] [ui] **+ New in a group.** The group's value and the filters', offered only where `groupDropPatch` can write it (FR-015).
- [x] T035 [US3] [ui] **+ New group.** Adds an option to a select, multi-select or status (which asks its group), only for who may change the database, asking first from a document; the empty group shows for that person until they leave (FR-015a, R5, D5).
- [x] T036 [P] [US3] [i18n] **Strings of groups and totals** in `web-next/src/locales/{de,es,nl}.json`.
- [x] T037 [US3] [test] **Browser tests of groups and totals.** `web/tests/next-groups.mjs`: the independent test, each calculation's figure against a known set, a locked view, a group whose value cannot be written; groups and their totals join the parity file.
- [x] T038 [US3] [perf] **Measure grouping 5,000 rows.** On and off within 1 s (SC-002, #994), and a key still within 100 ms.

**Checkpoint**: slice 6 pull request.

## Phase 7: User Story 4: changing the database itself (P1)

**Independent Test**: make a database from the sidebar, add one property of each type with its settings, reorder and delete one, use them in a row.

- [x] T039 [US4] [ui] **One list of property actions.** `web-next/src/actions/property.ts` for the heading's menu, a row page's menu and the list of all properties; icons in `editor/menuIcons.tsx`; `check-editor.mjs` covers the list.
- [x] T040 [US4] [ui] **Every type's settings.** Options with colours, a status's groups, number display, relation, rollup with its condition, formula, who may be picked, the checklist; in one panel, a sheet on a phone.
- [x] T041 [US4] [ui] **All properties in one place.** Add, rename, change type, duplicate, reorder, delete; asks first when values are lost, naming property and database; a locked view's refusal says which view and loses nothing typed; from a document it always asks.
- [x] T042 [US4] [ui] **New database.** In the sidebar, at the top level and inside a page; opens with its name ready to type (FR-017).
- [x] T043 [P] [US4] [i18n] **Strings of the schema** in `web-next/src/locales/{de,es,nl}.json`.
- [x] T044 [US4] [test] **Browser tests of the schema.** `web/tests/next-schema.mjs`: the independent test, each question and refusal, keyboard, 390 px.

**Checkpoint**: slice 7 pull request.

## Phase 8: User Stories 5 and 6: views and arranging rows (P2)

**Independent Test**: add a view, hide, move and resize columns, lock, and find it fixed as another person; drag a row in a sorted view and Reset.

- [ ] T045 [US5] [ui] **Views and their settings.** `web-next/src/actions/view.ts`: add, rename, move, remove; property visibility, how rows open, quick filters, sub-items; only layouts that can be drawn are offered (FR-013); the lock with who and when.
- [ ] T046 [US5] [ui] **Moving and resizing columns.** By dragging and from the heading's menu, by keyboard too, kept on this view alone, through `columnMoves.ts`.
- [ ] T047 [US6] [ui] **One row menu.** `web-next/src/actions/row.ts`: open, open in, add below, edit property, comment, favourite, copy link, duplicate, move to trash; from ⋯, a right-click and the keyboard; group 4's actions named with their reason.
- [ ] T048 [US6] [ui] **Dragging rows, and sub-items.** A drop between rows or into a group, by keyboard too; a sort steps aside for that person only; sub-items nest and fold, a loop does not loop; not on touch, where the menu moves a row.
- [ ] T049 [P] [US5] [i18n] **Strings of views and rows** in `web-next/src/locales/{de,es,nl}.json`.
- [ ] T050 [US6] [test] **Browser tests of views and rows.** `web/tests/next-views.mjs` and `web/tests/next-rows.mjs`: both independent tests, the lock as another person, keyboard, sub-items in the parity file.

**Checkpoint**: slice 8 pull request.

## Phase 9: User Story 7: a database inside a document (P2)

**Independent Test**: in a document, edit a cell and add a row past the first 25; find both on the database's page, its views unchanged.

- [ ] T051 [US7] [ui] **The embed takes the same table.** `web-next/src/editor/blocks/Database.tsx` uses the shared table with the document's own views (R6), 25 rows and Show more, an added row shown past them; its own `TableView` and filter panel go; the editor's chunk does not grow by the database's (`nextEditorGzip`). Changing the database's properties from a document always asks first (FR-016, T041: until here no document changes them).
- [ ] T052 [US7] [ui] **Keys, focus and the toolbar in a document.** Keys in the table never reach the text and the other way round; undo stays the text's; the toolbar shows on hover, focus and touch.
- [ ] T053 [US7] [test] **Browser tests of the embed.** `web/tests/next-embed.mjs`: the independent test, keys both ways, a reader's own view, 390 px.

## Phase 10: Polish

- [ ] T054 [P] [wiki] **What the wiki has to say at the switch.** Lines on #1215's "Wiki to write at the switch" for each screen of this spec; `docs/decisions.md` for what the slices decided.
- [ ] T055 [test] **The whole at once.** SC-001 to SC-007 gone through on the wiki's sample instance; what fails becomes an issue under the epic.

**Checkpoint**: slice 9 pull request.

## Dependencies

- Phase 1 stands alone; T033 needs it. Phase 2 before every story.
- US1 and US8 (slice 3) before all others. US2 (slice 4) reuses its editors.
- T027–T029 before T032 (the toolbar and the personal state). T039–T041 before T045's hidden columns; T035's status question may use T040's group picker.
- US7 last: it takes what the others built.

## Parallel opportunities

- T003 beside T001; T006, T007 and T009 are three components; T013, T014 and T015 three editors.
- Each slice's translations once its strings are fixed (a Sonnet helper's work).
- Slices 5 and 7 touch different files and can run as the two streams `steward` allows.

## Implementation strategy

The MVP is slice 3: a database opens and is worked in, on a phone too. Every
later slice adds a story and is mergeable on its own.
