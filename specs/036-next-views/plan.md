# Implementation Plan: The other database views in the new frontend

**Branch**: `claude/upbeat-franklin-wudqdp` | **Date**: 2026-12-28 | **Spec**: [spec.md](spec.md) | **Issue**: #1211 (group 3)

**Input**: Feature specification from `/specs/036-next-views/spec.md`

## Summary

`web-next/` draws the seven other views behind the screen that draws the table,
so each works on the database's page and, the form excepted, in a document. The
rules come from `web/src/`; what has no rules of its own there (calendar,
timeline) gets a rule module first. The server gains two optional view
settings, the order of the groups and a timeline's scale, and lets a board hide
columns.

Slices, each its own pull request to main:

0. **Mockup** for the owner: the board (wide, phone, the Group panel), the
   calendar and the timeline (wide, phone). These are new layouts; list,
   gallery, chart and form follow today's and are judged on their screenshots.
1. **View settings on the server** (FR-009a, FR-009b, FR-012a): R3 and R4, with
   `set_view` and the tool page. Alone, because it reaches people now.
2. **Design-system pieces**: `ui/Card`, `ui/Board`, and the drag that a finger
   can start (R5), with catalogue sections.
3. **The board, and choosing a layout** (US1, US2): open, read, drag, add, a
   card's menu, 390 px; Add view and Layout offer table and board. New databases
   open on their board (FR-008).
4. **A board's groups** (FR-009a, FR-009b, US1.6): column order, the Group
   panel's list, hidden columns, lanes.
5. **List and gallery** (US3).
6. **Calendar** (US4).
7. **Timeline** (US4, FR-012a).
8. **Chart** (US5).
9. **Form**, in the database and public (US6).

A kind joins Add view and Layout in the slice that draws it.

## Technical Context

**Language/Version**: TypeScript 5.6 + React 18 (`web-next/src/`); Go 1.27 for slice 1.

**Primary Dependencies**: `chart.js` in `web-next/`, at the version `web/` ships (R7). Nothing else.

**Storage**: Two optional keys in a view's stored JSON, `groupOrder` and `timelineScale`; `hiddenGroups` also on a board. No table, column or index.

**Testing**: Go tests for slice 1 through both doors. A check script for each new rule module. Playwright on `withNextFixture`, a spec per slice, with keyboard, a finger's drag and 390 px. The parity spec of 035 grows by each kind of view (SC-001). Catalogue sections. Each regression test mutation-checked.

**Target Platform**: The binary with `NIGARI_NEXT=1`; slice 1 for everyone.

**Performance Goals**: SC-002, on the seeded 5,000 rows, in slices 3 and 5; the timeline over ten years in slice 7. A slice that misses its figure does not merge.

**Constraints**: `check-ui.mjs`; each kind of view a chunk of its own behind `OnDemand` (SC-005); no budget raised; no edit to `web/src/components/CollectionView.tsx`, which would make wiki pictures stale.

**Scale/Scope**: 5,000 rows, a column of 500, forty columns.

## CodeGraph

- `codegraph explore` on `useDatabaseTable`, `useViews`, `viewMenu`, `EmbeddedDatabase`, `DatabaseScreen`: one hook draws a database in both places, and decides there whether the view is a table. The new views belong behind it. `useViews` makes tables only, and a document can copy only tables (`useEmbedConfig`); both open up per slice.
- `codegraph explore` on `BoardView`, `useBoardDrag`, `boardLanes`, `cardLayout`: `web/`'s board draws no hidden groups, although a view turned into a board keeps the key (R3). `dropPatch`, `lanesFor`, `planCard` and `dropIndex` are plain rules; `useBoardDrag` is React and holds the finger's hold-then-drag.
- `codegraph explore` on `tableDrag.ts`: `web-next/`'s drag ignores fingers on purpose, because the table has menus for that (R5).
- `codegraph callers groupRows` (TypeScript): the tables and lists of `web/`, and `useGroups` in `web-next/`. An order added there as an optional setting changes nothing for a caller that does not pass it.
- `codegraph explore` on `CalendarView`, `TimelineView`: one caller each, no rules apart from the drawing. `callers dayOf`: the one reading of a stored date, which the new rules use too.
- `codegraph callers normalizeViews`, `checkViewGrouping`, `applyViewSpec`: REST and `set_view` each call the same check per key, and an embed's views go through `applyViewSpec`. `checkViewGrouping` leaves boards alone, so a board's hidden groups are neither checked nor refused today.
- `codegraph callers switchLayout` and its server twin `switchViewLayout`: both spread the stored view, so an unknown key survives a change of layout; a shared set of cases holds the two together.
- `codegraph explore` on `PublicForm` and the form routes: the routes are complete and public. In `web-next/`, `main.tsx` asks who is signed in before it draws anything, so the form's address has to be answered before that (R8).

## Constitution Check

- I. One binary, no external services ✅ `chart.js` is bundled, as in `web/`.
- II. Agent parity ✅ `set_view` and `get_collection` carry both settings in the slice that adds them. Sharing a form stays the named gap it is (#6).
- III. Gates are one function ✅ One check per key, called by both doors; no permission gate changes.
- IV. Derive from code ✅ Rules imported, not copied; the scale names compared between Go and TypeScript by a check script.
- V. English source ✅ Strings through `t()`, de/es/nl per slice.
- VI. Every surface, every time ✅ Table below.
- VII. Measured, not assumed ✅ 5,000 rows and the bundle, per slice.

## Decisions

- **R1. The screen decides once what draws the view.** The part of `useDatabaseTable` that every view needs (rows, filter bar, messages, menus, adding a row) stays; each kind is a component given the rows and those actions. Turned down: a screen per kind, which would repeat filters, the lock and unsent values seven times.
- **R2. Rules first for dates.** Two modules in `web/src/`, without interface: a month's days and their rows; a timeline's range, scale and bars, and what a drag of either writes. Only the new frontend uses them until the switch. Turned down: moving `web/`'s calendar and timeline onto them, which touches `CollectionView.tsx` for screens that go away.
- **R3. The order of the groups is `groupOrder` on the view**, a list of group keys as `hiddenGroups` holds them.
  - It is for a board, and for a table or list grouped by an option, person, relation, formula or rollup. Refused for a date (time has an order) and a checkbox. A chart keeps its own sort.
  - Keys not in it follow in the property's order; No value stays last. A key whose option was deleted is ignored, and dropped when the order is next set (not at any save: the activity log would show a change nobody made).
  - It is cleared, like hidden groups, when the view is grouped by another property. Reverse order applies on top; ordering by hand writes what is on the screen and turns Reverse off, so that a drag never lands elsewhere.
  - `hiddenGroups` now counts on a board too. A stored table with hidden groups that became a board starts hiding them in the new frontend, which is what the view says; the board counts them at its end. Lanes keep their property's order.
  - It is in the activity log. Turned down: ordering the property's options (changes every view, and an editor of one board seldom means that); a board-only key, since a board turned into a table would lose its order.
- **R4. A timeline's scale is `timelineScale`**: `day`, `week` or `month`; no key means the one that suits the range. A day is as wide as the scale says or wider, until the range fills the view. Choosing keeps the date in the middle in the middle. Not in the activity log, like a column's width. Turned down: a free zoom (nothing to name for an agent or a keyboard); keeping it per person (#822 asks for it per view).
- **R5. One gesture for dragging, now for fingers too.** `tableDrag.ts` learns to start after a hold, with `web/`'s waiting time, only for what asks for it: cards, columns, calendar entries and bars. Tables stay as they are. What a drag can do, the row's menu can do as well: Move to a column on a board, and Move to a date on a calendar and a timeline. Turned down: the browser's own drag and drop (no touch); a library.
- **R6. A date is moved by days, never by moments.** The day in the stored value is replaced and the rest kept. A bar's two dates go in one request, so nobody sees half of it. By keyboard, the keys that move a row (Ctrl+Shift with an arrow, ⌘ on a Mac) move an entry or a bar by a day, and up or down by a week on a calendar.
- **R7. Charts stay on `chart.js`**, with `web/`'s rules and colours (`chartLayout`, `chartTheme`), in a chunk of their own. Turned down: drawing them ourselves in SVG, which could not promise the same picture (US5.1); sharing `ChartFigure`, which brings `web/`'s components.
- **R8. The public form is answered before the app starts**, from its own chunk, with no question about who is signed in. It uses the value editors of 035 through a form field component.
- **R9. On a phone a calendar is a month and a day.** A month of 390 px has no room for names: days show marks, and the day chosen lists its rows below, with + to add one. The owner approved it on the [mockup](https://claude.ai/artifact/X9XgBCVbUqeD5aL6PWVReL) (2026-12-28, E4). Turned down: today's month, whose names are cut to a letter or two.
- **R10. Long columns are drawn as long tables are** (035, R4), per column, and only columns near the screen draw their cards.

## Surfaces

| Surface | Changes | Owner |
|---------|---------|-------|
| Domain logic and gates | A check each for `groupOrder` and `timelineScale`, and `hiddenGroups` checked on a board, in the functions both doors call. No permission gate changes. | backend |
| Schema and queries | No change: the keys live in the views' JSON; no query added. | backend |
| REST routes | No new route: `PUT /api/collections/{id}` accepts and checks the keys. The form and aggregate routes are used as they are. | backend |
| MCP tools | `set_view` takes `group_order` and `timeline_scale`, and `hidden_groups` on a board; it refuses as REST does, and its description says when. `get_collection` returns them. The skill text names them. | mcp |
| Closed-to-agents list | No change: sharing a form stays closed (#6). | mcp |
| UI components | Seven views in `web-next/`, light and dark, keyboard, finger and 390 px. `web/` unchanged. | ui |
| Translations | Every new string in de, es and nl per slice, with `web/`'s wording where the meaning is the same. | i18n |
| Server error codes | A code for each new refusal, in both frontends' `serverErrors.ts`; the form's codes in `web-next/`. | i18n |
| Wiki | Slice 1: `mcp-tools.md`. The screens: lines on #1215's "Wiki to write at the switch". | wiki |
| Tests | As Technical Context. | test |
| Performance | Rows load in the batches of 035; long columns are windowed (R10); SC-002 measured. | perf |
| Manifest | No new route or tool; `set_view`'s capability covers view settings. The parity test gets acts for the order and the scale. | mcp |
| Design system | Cards, columns, day cells, bars, chart frame and form fields are `web-next/src/ui/` components with catalogue and README first; existing tokens only, since a new one makes `web/`'s wiki pictures stale. | ui |
| Storage budgets | No change: no new or changed query. | perf |
| Page containers | Rows open from every view as the view says: full page, side peek, centre peek. No new page-level control. | ui |
| Aggregation | No property type is added. Charts read `server/aggregate.go` as `web/` does. | backend |
| Stored data | Two optional keys inside existing JSON, absent on everything stored: no upgrade step. | backend |
| Outside names | No new name: `/form/<token>`, view ids and browser keys stay `web/`'s. | ui |
| Menu icons | Layout, Card image, dates, Sub-group, scale, Move to a column and Move to a date each get one icon in `web-next/src/editor/menuIcons.tsx`, the one `web/` uses where it has the function. | ui |
| View lock | Both doors check the lock already; cases with the new keys join the lock test. While locked, ordering, hiding, layout and scale are not offered for everyone; moving rows is, since it changes rows. | backend |
| Cross-origin requests | No change: no new route or socket. | backend |
| Embedded views | Six views work in a document, with settings of their own; the new keys go through `applyViewSpec` and `embedViews.ts`, and cases join `server/testdata/embedviews`. A form does not, as today. | ui |
| Content actions | `VIEW_LEFT_OUT` in `web-next/src/actions/view.ts` empties; the row list gains Move to a column and Move to a date; the group list serves a board's columns. | ui |
| File references | No new holder: a gallery reads, and a form's files go through the existing claim. | backend |
| Protocol era | The changed tool answers through `mcpCall`; its test sends it in both eras. | mcp |
| Desktop app | No change: it loads what the server serves. | ui |
| Outside writes | No change: no new door writes a body. | backend |
| Second frontend | The screens land in `web-next/` only. `web/` ignores the new keys and keeps them on every save (a test holds this); a shared rule gains an optional setting `web/` does not pass. | ui |
| Body shapes | No change: no body is read or written. | backend |

**New concepts**: none for the registry. Both settings are view settings, and the registry already asks those about embeds, the lock and the log.

**Parity statement**: Agents order and hide groups and set a timeline's scale with `set_view`, with the checks of `PUT /api/collections/{id}`. Moving a card, an entry or a bar is a change of values, which `set_properties` does; adding on a day is `create_rows`.

## Project Structure

```text
specs/036-next-views/
├── spec.md
├── plan.md
└── tasks.md         # /speckit-tasks
```

No `research.md` (decisions above), no `data-model.md` or `contracts/` (two
optional keys, in R3 and R4), no `quickstart.md` (the tasks carry the checks).

**Files touched**: decided per slice in `tasks.md`, from the graph at the time.

## Complexity Tracking

None.
