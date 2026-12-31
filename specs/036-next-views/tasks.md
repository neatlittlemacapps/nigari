---
description: "Tasks for spec 036: the other database views in web-next/"
---

# Tasks: The other database views in the new frontend

**Input**: `specs/036-next-views/` (spec.md with its answers, plan.md with
R1–R10) and the [mockup](https://claude.ai/artifact/X9XgBCVbUqeD5aL6PWVReL) the
owner approved on 2026-12-28, E1 to E6 as drawn.

**Tests**: requested by the spec (SC-001 to SC-006). Every new test is
mutation-checked: switch off the code it guards, rebuild, see it fail, restore.
Browser tests run on `withNextFixture` (`web/tests/fixture.mjs`) after
`cd web-next && npm run build` on the branch.

**Issues**: parent #1566 (sub-issue of #1211); tasks T001–T051 are #1567–#1617

**Delivery**: one pull request per slice (plan, Summary), named at each
checkpoint. Each ends with the gate, `/code-review`, CodeGraph `sync` and
`callers` on what it added; a visible one also with a short `ux-ui-audit`
(light and dark, 1280 and 390 px) and its strings in de, es and nl.

## Format: `[ID] [P?] [Story] [surface] **Title.** Description`

## Phase 1: Setup: the order of groups and a timeline's scale, on the server (FR-009a, FR-009b, FR-012a, R3, R4)

**Independent Test**: order a board's columns, hide one and set a timeline to weeks over MCP, read it back over both doors, see each refused where it means nothing and while the views are locked.

- [x] T001 [backend] **A view keeps an order of its groups, checked on save.** `groupOrder` in `server/viewgrouporder.go`: a list of group keys, no key twice, at most as many as `hiddenGroups`; on a board, and on a table or list grouped by an option, person, relation, formula or rollup; refused for a date and a checkbox; an empty list removes the key. Strict for what this save changes; a stale one is kept from failing an unrelated save, and keys of deleted options are dropped when the order is next set. Cleared when the view is grouped by another property. Called from `normalizeViews` (`server/viewopen.go`) and `applyViewSpec` (`server/mcp_schema.go`); REST answers `invalid_view_group`; it joins `viewAuditKeys`.
- [x] T002 [backend] **A board hides columns.** `hiddenGroups` on a board is checked by the same function, and cleared with the order when the board is grouped by another property. What a stored board already carries never makes an unrelated save fail.
- [x] T003 [P] [backend] **A timeline keeps its scale.** `timelineScale` in a new `server/viewscale.go`: `day`, `week` or `month`, only on a timeline; empty or null removes it (the scale that suits the range). Both doors; REST answers `invalid_view_scale`; not in the activity log (R4).
- [x] T004 [mcp] **Agents set and read all three.** `set_view` takes `group_order` and `timeline_scale`, and `hidden_groups` on a board (`server/mcp.go`, `viewSpec`), an embed's views too; an empty value sets each back; the description says which view and property each fits. `get_collection` returns them; `server/skill.go`; `wiki/mcp-tools.md`.
- [x] T005 [P] [ui] **The settings' names and errors in the frontends.** `groupOrder` and `timelineScale` on `ViewDef` (`web/src/types.ts`); an optional order in `groupRows` (`web/src/rowGroups.ts`) and in the board's column rule, which `web/` does not pass; the scale names; `invalid_view_scale` in both `serverErrors.ts`, de, es, nl.
- [x] T006 [test] **Tests for the settings, both doors.** Go: each refusal, stale values, regrouping, untouched bytes of older views, `TestEveryViewDoorIsRefusedWhileLocked`, `server/testdata/embedviews`, the layout change's shared cases, `parityActs`, both protocol eras. A check script: the scale names agree between Go and TypeScript, and the order on sample groups (new option after the ordered ones, No value last, Reverse on top). A browser check that `web/` keeps both keys when it saves a view.

**Checkpoint**: slice 1 pull request.

## Phase 2: Foundational (blocking): design-system pieces for cards and columns (FR-015, R5)

- [x] T007 [P] [ui] **`ui/Card`.** `web-next/src/ui/Card.tsx`: name, picture, properties, "+N more" that opens in place, ⋯; long values end in "…" within the card, chips included (#1178); 44 px controls by touch; catalogue and README.
- [x] T008 [P] [ui] **`ui/Board`.** `web-next/src/ui/Board.tsx`: columns with heading, count and +, lanes that fold, the place a drop lands, the line that counts hidden columns; on a phone columns side by side with the next one at the edge (E1); one Tab stop, arrows between cards and columns; cards out of sight not drawn, per column, never the one with focus or being dragged (R10).
- [x] T009 [ui] **A drag a finger can start.** `web-next/src/ui/tableDrag.ts`: starts after a hold (`web/`'s waiting time) where the caller asks for it, scrolls near an edge both ways, and ends on Escape; tables unchanged.
- [x] T010 [test] **Catalogue and keyboard checks.** Sections with long text, 500 cards, forty columns and lanes, at 1000 and 390 px; a hold drags, a swipe scrolls; the tables' drag specs pass unchanged.

**Checkpoint**: slice 2 pull request.

## Phase 3: User Stories 1 and 2: the board, and choosing a layout (P1) 🎯 MVP

**Independent Test**: make a database, land on its board, add a card in a column, move it by dragging and by keyboard, find its value in the table; turn a grouped table into a board and back with its settings as they were.

- [x] T011 [US1] [ui] **The screen decides once what draws the view.** `web-next/src/database/useDatabaseTable.tsx`: what every view needs stays, the table becomes one component of several, each kind a chunk behind `OnDemand` (R1, SC-005); on the page and in a document.
- [x] T012 [US1] [ui] **The board.** `web-next/src/database/BoardView.tsx` on `web/`'s rules (`boardLanes.ts`, `cardLayout.ts`): columns, counts, "No …", cards as the board shows and orders their properties, + New with the filters' values and the name ready to type; no rows and no match each say so; a missing property says what to do.
- [x] T013 [US1] [ui] **Moving a card.** By pointer, finger and keyboard, and Move to a column in the row menu (`web-next/src/actions/row.ts`); the place it lands shown; a refused drop goes back with the reason; nothing offered to a reader.
- [x] T014 [US2] [ui] **Add view and Layout.** `web-next/src/actions/view.ts`: the kinds that can be drawn, with `switchLayout` and the current first settings; not while locked; a document can copy a board (`useEmbedConfig.ts`).
- [x] T015 [US1] [ui] **A new database opens on its board** (FR-008), and a link to one too.
- [x] T016 [P] [US1] [i18n] **Strings of the board and layouts** in `web-next/src/locales/{de,es,nl}.json`, with `web/`'s wording.
- [x] T017 [US1] [test] **Browser tests of the board.** `web/tests/next-board.mjs`: the independent test, a refusal, a reader, a change from elsewhere during a drag, a multi-select card in two columns, 390 px by touch, a board in a document; boards join `next-database-parity.mjs`.
- [x] T018 [US1] [perf] **Measure a board of 5,000 rows.** First cards within 1 s, a drag without visible lag, a column of 500 and forty columns; the first load within its budget. A missed figure stops the merge.

**Checkpoint**: slice 3 pull request.

## Phase 4: User Story 1, second half: a board's groups (P1)

**Independent Test**: order the columns by dragging one and in the Group panel, hide one, find both as another person; drop a card in another lane and see both values change at once.

- [x] T019 [US1] [ui] **The columns' own order.** Dragging a column by its heading, by keyboard, and as a list in the Group panel (E2); new options after the ordered ones, "No …" last; ordering by hand turns Reverse off (R3); tables and lists with groups follow and offer it too.
- [x] T020 [US1] [ui] **Hidden columns.** Shown and hidden in the same list; the line under the board names them, counts their cards and shows them again (E3, FR-009b).
- [x] T021 [US1] [ui] **Lanes.** Sub-group from the Group panel, folding per person, a drop that sets both values in one change, scrolling to a lane out of sight while dragging.
- [x] T022 [P] [US1] [i18n] **Strings of a board's groups** in `web-next/src/locales/{de,es,nl}.json`.
- [x] T023 [US1] [test] **Browser tests of a board's groups.** `web/tests/next-board-groups.mjs`: the independent test, a new option, a locked view, a table with hidden groups turned into a board, keyboard, 390 px; lanes join the parity file.

**Checkpoint**: slice 4 pull request (closes #1179).

## Phase 5: User Story 3: a list and a gallery (P2)

**Independent Test**: open the same rows as list and gallery, tick a row's box in the list, set a status on a gallery card.

- [x] T024 [P] [US3] [ui] **The list.** `web-next/src/database/ListView.tsx`: name, tags and the first three shown properties, led by the first shown checkbox; groups and sub-items as today.
- [x] T025 [P] [US3] [ui] **The gallery.** `web-next/src/database/GalleryView.tsx` on `ui/Card`: the picture from where the view says, and Card image to change it.
- [x] T026 [US3] [ui] **Both offered, and in a document.** Add view and Layout; 25 rows with Show more in a document (FR-006).
- [x] T027 [P] [US3] [i18n] **Strings of list and gallery** in `web-next/src/locales/{de,es,nl}.json`.
- [x] T028 [US3] [test] **Browser tests and figures.** `web/tests/next-list-gallery.mjs`: the independent test, keyboard, 390 px, a document, the parity file; 5,000 rows within 1 s in each.

**Checkpoint**: slice 5 pull request.

## Phase 6: User Story 4, first half: the calendar (P2)

**Independent Test**: open a calendar, drag a row to another day, move one by keyboard, add one on a day, find the dates in the table with their times kept.

- [x] T029 [US4] [ui] **Rules for a month's days.** A module in `web/src/` without interface (R2): the days with the week's first day, each day's rows, rows without a date, and a date moved by days with its time kept (R6); a check script.
- [x] T030 [US4] [ui] **The calendar.** `ui/` day cells and `web-next/src/database/CalendarView.tsx`: previous, next, Today; the rest counted and opened; "N without a date" lists them; the date property chosen, or added first when there is none.
- [x] T031 [US4] [ui] **Moving and adding by date.** Pointer, finger, keyboard and Move to a date in the row menu; + on a day with the filters' values; a refusal goes back with the reason.
- [x] T032 [US4] [ui] **The calendar on a phone.** A month with marks and the chosen day's rows below, with + (E4, R9).
- [x] T033 [P] [US4] [i18n] **Strings of the calendar** in `web-next/src/locales/{de,es,nl}.json`.
- [x] T034 [US4] [test] **Browser tests of the calendar.** `web/tests/next-calendar.mjs`: the independent test, a full day, a reader, both week starts, a change of clocks, 390 px, a document, the parity file.

**Checkpoint**: slice 6 pull request.

## Phase 7: User Story 4, second half: the timeline (P2)

**Independent Test**: open a timeline of three days and see it fill the width, choose Month around the same date, drag a bar and one of its ends.

- [x] T035 [US4] [ui] **Rules for a timeline.** A module in `web/src/` without interface (R2): range, the scale that suits it, day widths that fill the view, bars, and what a drag of a bar or an end writes; an end never before its start; a check script.
- [x] T036 [US4] [ui] **The timeline.** `ui/` bar and `web-next/src/database/TimelineView.tsx`: names in sight while scrolling, today marked, rows without a date listed; Day, Week, Month saved on the view, for the moment only for who may not change it (E6, R4).
- [x] T037 [US4] [ui] **Moving bars and adding.** Bar and ends by pointer, finger and keyboard, two dates in one request (R6); Move to a date and the ends from the ⋯ menu; a row added on a day.
- [x] T038 [US4] [ui] **The timeline on a phone.** The name above its bar, bars over the full width (E5).
- [x] T039 [P] [US4] [i18n] **Strings of the timeline** in `web-next/src/locales/{de,es,nl}.json`.
- [x] T040 [US4] [test] **Browser tests and figures.** `web/tests/next-timeline.mjs`: the independent test, an end before its start, a locked view, a reader, 390 px, a document, the parity file; ten years of rows measured.

**Checkpoint**: slice 7 pull request (closes #822).

## Phase 8: User Story 5: a chart (P2)

**Independent Test**: make a chart, change its kind, grouping and value, open a bar's rows by keyboard, save it as a picture.

- [x] T041 [US5] [ui] **The chart.** `chart.js` in `web-next/` at `web/`'s version through `npm install`, notices through `scripts/licenses.mjs`; `ui/` chart frame and `web-next/src/database/ChartView.tsx` with `chartLayout` and `chartTheme`, a chunk of its own (R7).
- [x] T042 [US5] [ui] **Chart settings.** Every setting of today; nothing to group by says what to do; Save as picture.
- [x] T043 [US5] [ui] **The rows behind a part.** By pointer, and from a list of names and values that keyboard and screen reader reach without the picture.
- [x] T044 [P] [US5] [i18n] **Strings of the chart** in `web-next/src/locales/{de,es,nl}.json`.
- [x] T045 [US5] [test] **Browser tests of the chart.** `web/tests/next-chart.mjs`: the independent test, each kind, more groups than drawn, light and dark, 390 px, a document, the parity file.

**Checkpoint**: slice 8 pull request.

## Phase 9: User Story 6: a form (P2)

**Independent Test**: share a form, fill it in signed out on a phone, find the row in the database.

- [x] T046 [US6] [ui] **The form in the database.** `ui/` form fields and `web-next/src/database/FormView.tsx`: heading and description edited in place, the shown properties that can be filled in; Share publicly, and a question before Copy link replaces the old link.
- [x] T047 [US6] [ui] **The public form.** `/form/<token>` answered in `web-next/src/main.tsx` before anyone is asked who they are, from its own chunk (R8): files, a thank you, a revoked link said so, a failed send that keeps everything typed.
- [x] T048 [P] [US6] [i18n] **Strings of the form and its errors** in `web-next/src/locales/{de,es,nl}.json`.
- [x] T049 [US6] [test] **Browser tests of the form.** `web/tests/next-form.mjs`: the independent test, every field type, files, a revoked link, a failed send; signed out, no request but the form's own.

**Checkpoint**: slice 9 pull request.

## Phase 10: Polish

- [x] T050 [P] [wiki] **What the wiki has to say at the switch.** Lines on #1215's "Wiki to write at the switch" for each view; `docs/decisions.md` for what the slices decided.
- [x] T051 [test] **The whole at once.** SC-001 to SC-006 on the wiki's sample instance; no view left that says it comes later (SC-004); nothing left in `VIEW_LEFT_OUT` (now `VIEW_ELSEWHERE`: settings that stand on the view itself); what fails becomes an issue under the epic.

**Checkpoint**: with slice 9's pull request.

## Dependencies

- Phase 1 stands alone; T019, T020 and T036 need it. Phase 2 before every story.
- T011 before every view. T014 grows by one kind in each later slice.
- US3, US4, US5 and US6 are independent of each other after slice 3; T025 needs T007.

## Parallel opportunities

- T003 beside T001; T007 and T008; T024 and T025.
- Each slice's translations once its strings are fixed (a Sonnet helper's work).

## Implementation strategy

The MVP is slice 3: a new database opens on a board that works, on a phone too.
Every later slice adds a view and is mergeable on its own.
