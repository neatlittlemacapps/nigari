# Implementation Plan: Databases core in the new frontend

**Branch**: `claude/next-databases-1211` | **Date**: 2026-12-23 | **Spec**: [spec.md](spec.md) | **Issue**: #1211 (group 2)

**Input**: Feature specification from `/specs/035-next-databases/spec.md`

## Summary

`web-next/` gets the database screen: the table with every property type
editable, a row's properties on its page and in peeks, filter, sort and
grouping, the schema, the views, and the same table inside a document, from
the first slice at 390 px too. The rules around the screen are imported from
`web/src/`; the screen itself is new, in parts. One thing is new on the
server: a calculation per column, kept on the view (R3).

Slices, each its own pull request to main:

0. **Mockup**: the private Design canvas "Databases mockup (spec 035)"
   (table grouped with totals, the filter bar, side peek, the phone's rows two
   ways, a filter chip's sheet), with questions D1–D6. Approved by
   the owner on 2026-12-23, with 4A for a phone's rows (spec, Clarifications).
1. **Calculations on the server** (FR-004, FR-004a): the view key, its check,
   `set_view`, the wiki's tool page. Alone, because it is the only part people
   on the current frontend run.
2. **Design-system pieces, reading**: `ui/OptionChip`, `ui/Table` in both
   forms, and the value display for all types, with catalogue sections.
3. **The table, read and edited** (US1, US8): the database's address, live
   updates, `ui/` cell editors, New, keyboard, the phone's rows. `NotYet` goes
   for databases with a table view.
4. **A row's page and peeks** (US2).
5. **The filter bar: filter, sort, personal state, quick filters** (US3, first half).
6. **Grouping, totals, + New in a group, + New group** (US3, second half).
7. **The schema** (US4), New database included.
8. **Views and arranging rows** (US5, US6).
9. **In a document** (US7): the embed takes the same table.

## Technical Context

**Language/Version**: TypeScript 5.6 + React 18 (`web-next/src/`); Go 1.27 for slice 1.

**Primary Dependencies**: None new. Base UI and Tailwind token classes are in `web-next/`; long tables are windowed by our own code (R4).

**Storage**: One new optional key inside a view's stored JSON, `calcs` (R3). No table, column or index.

**Testing**: Go tests for slice 1 (both doors, the refusals, the lock, the log, an embed's views). Playwright on `withNextFixture`, a spec per slice, with keyboard and 390 px. One parity spec opens the same seeded database in both frontends and compares rows, order, groups and default totals for every table view (SC-001). Catalogue sections per component. Each regression test mutation-checked.

**Target Platform**: The binary with `NIGARI_NEXT=1`; slice 1 for everyone.

**Performance Goals**: SC-002 and SC-003 measured on a seeded 5,000-row database in slice 3 and again in slice 6. A slice that misses its figure does not merge.

**Constraints**: `check-ui.mjs`; the main chunk within `nextBundleGzip`, so the database screen is its own chunk behind `OnDemand` (SC-006); no budget raised.

**Scale/Scope**: 16 property types, 5,000 rows, forty columns.

## CodeGraph

- `codegraph explore` on the view save (`handlePutCollection`, `normalizeViews`, `checkViewColOrder`, `auditViewChanges`, `checkViewsUnlocked`): two doors write a view. REST goes through `normalizeViews`; `set_view` through `applyViewSpec`, which an embed's views on the server use as well. Both call one check per key, so a new key needs one function and two calls.
- `codegraph callers viewPropertyRefs`: one caller, the refusal to delete a property a locked view uses. Layout keys (`hidden`, `colOrder`) are left out there on purpose; `calcs` follows them (R3).
- `updateView` in `CollectionView` and `embedViews.ts`: both save a view by spreading over the stored one, so the current frontend keeps a key it does not know. A test in slice 1 holds this.
- `codegraph callers groupDropPatch`: only the current table. It is the one rule for which groups a value can be written into, so + New in a group asks it too.
- `codegraph callers usePersonalViews`, `ViewSettingsMenu`, `TableView`: one caller each, `CollectionView`. No other screen depends on the current table, and nothing in `web/` has to change for the new one.
- `codegraph explore` on `web-next/`'s `Embed` and `PageScreen`: `Embed` reads views through `web/src/embedViews.ts` already, and has a read-only `TableView` of its own, which slice 9 removes. `PageScreen` is where a database's address turns into `NotYet`.
- Imports of the rule modules: `viewState`, `rowGroups`, `columnMoves`, `tableLead`, `collectionRow`, `embedRows`, `quickFilters`, `viewSort`, `statusGroups` import only rules, types and text helpers. `rowDrag`, `pageOpen`, `layoutChange` and `filesValue` reach React, dialogs or `web/src/ui/` (R1).

## Constitution Check

- I. One binary, no external services ✅ Nothing new.
- II. Agent parity ✅ `set_view` and `get_collection` carry the calculation in the slice that adds it; everything else agents can do already.
- III. Gates are one function ✅ `checkViewCalcs`, called by both doors; no permission gate changes.
- IV. Derive from code ✅ Rules imported, not copied (R1); the calculation names are compared between Go and TypeScript by a check script.
- V. English source ✅ Strings through `t()`, de/es/nl per slice.
- VI. Every surface, every time ✅ Table below.
- VII. Measured, not assumed ✅ 5,000 rows and the bundle, per slice.

## Decisions

- **R1. The rules are shared, the screen is not.** `web-next/` imports the rule modules from `web/src/`, as spec 034 did with `treeMode.ts`. A module that mixes a rule with `web/`'s own interface gets the rule moved to a module of its own, which both import, with no change in behaviour. Turned down: importing `CollectionView` or its parts (they bring Mantine and `web/`'s look); copying the rules (two answers to what a filter means).
- **R2. New `ui/` components**, built before a screen uses them: `OptionChip` (one chip everywhere: #1180, #1032, #1178); `Table` (cells, headings, groups, foot; the grid's keyboard pattern; a `stacked` form for a phone, from the same rows); `ValueEditor` parts per kind of value (text, number, date, choice, person, relation, files, checklist), each opened from a cell, a property row or a phone's sheet; `PropertyList` for a row's page; `Peek` (side or centre); `FilterBar` (R8), whose chips are `ChipPopover`, given a set and an unset look. Turned down: growing `DataTable`, which is plain text and has users that need no more; `SidePanel` for the peek (it takes no focus, a peek does).
- **R3. A calculation is `calcs` on the view**, a map from property id to one of `none`, `count`, `filled`, `empty`, `percent_filled`, `sum`, `avg`, `min`, `max`, `earliest`, `latest`; `sum` to `max` as charts name them. `sum`, `avg`, `min`, `max` need a number, formula or rollup; `earliest` and `latest` a date. No key means today's default, so nothing stored changes. Refused when this save sets something wrong. An entry a later schema change made stale is kept and drawn as the default, as `cardImage` does; dropping it, as first planned after `colOrder`, would make a save of unchanged views a change, which locked views refuse and the log reports. And it does not keep a locked view's property from being deleted. It is layout with a meaning people look for, so unlike `colOrder` it is in the activity log. The error code is `invalid_view_calculation`. The figures are computed in the browser from the rows it holds; an agent reads the choice, and gets count, sum, average, minimum and maximum from `query_rows`' aggregates as it does today. Turned down: a default written into every view (a change to each stored view, and the current frontend would show nothing for it); figures computed by the server (a request per edit for rows already here).
- **R4. Long tables draw what is near the screen.** Rows are drawn in blocks; a block out of sight is an empty space of its measured height. Focus, an open editor and a dragged row keep their block drawn. The cost: the browser's own find does not see rows out of sight, so this starts only above 200 rows. Turned down: a windowing library (a dependency for one screen, and row heights vary here); drawing everything (#994's 30 seconds).
- **R5. + New group shows its empty group** to the person who added it until they leave the screen; then the view's Show empty groups decides, as for any group. Turned down: turning Show empty groups on (changes the view for everyone, as a side effect).
- **R6. One screen for page and document.** The table takes where its views are read and saved as a parameter: the database, or the embed's own block. Slice 3 builds it so; slice 9 adds the second. Turned down: a separate embed table, which is what exists.
- **R7. Saving a cell is one request per value**, shown at once and put back with the reason when refused. A live update never replaces the cell being edited; the later save stands, as today.
- **R8. One filter bar** (owner, 2026-12-23), over the state that exists: a chip is a stored filter, the person's own, or a quick filter's pick; `viewState.ts` merges them as today, so nothing new is stored and both frontends show the same rows. A chip added without a value is the person's until Save for everyone, which stores it in `quickFilters` within its types and limit, and says so when it cannot. Whether the bar is shown is kept in the browser. A filter the bar cannot edit is a chip that can only be removed. Turned down: a panel of all conditions (the first mockup); separate rows for quick filters and personal changes, which is what `web/` has.

## Surfaces

| Surface | Changes | Owner |
|---------|---------|-------|
| Domain logic and gates | `checkViewCalcs` beside `checkViewColOrder`, called from `normalizeViews` and `applyViewSpec`; no permission gate changes. | backend |
| Schema and queries | No change: the key lives in the views' JSON; no query added. | backend |
| REST routes | No new route: `PUT /api/collections/{id}` accepts and checks the key. | backend |
| MCP tools | `set_view` takes `calculations`, says which fit which type, and refuses as REST does; `get_collection` returns it on the view; the skill text names it. | mcp |
| Closed-to-agents list | No change: nothing is closed or opened. | mcp |
| UI components | The database screen, row properties, peeks and embed in `web-next/`, light and dark, keyboard and 390 px. `web/` unchanged. | ui |
| Translations | Every new string in de, es and nl per slice, with `web/`'s wording where the meaning is the same. | i18n |
| Server error codes | `invalid_view_calculation` in both frontends' `serverErrors.ts`. | i18n |
| Wiki | Slice 1: `mcp-tools.md`. The screens: lines on #1215's "Wiki to write at the switch" (the current frontend is what the wiki describes until #1214). | wiki |
| Tests | As Technical Context: Go for slice 1, a Playwright spec per slice, the parity spec, catalogue sections, the calculation-names check. | test |
| Performance | Rows load through the existing route in its batches; drawing is windowed (R4); SC-002 and SC-003 measured twice. | perf |
| Manifest | No new route or tool; `set_view`'s capability already covers view settings. The parity test gets a pair of acts for the calculation. | mcp |
| Design system | The components of R2 in `web-next/src/ui/` with catalogue and README first; existing tokens only, since a new token restales `web/`'s wiki screenshots (spec 034, R1). | ui |
| Storage budgets | No change: no new or changed query. | perf |
| Page containers | Rows open as full page, side peek and centre peek through one `PageScreen`; its top bar, comments and save state work in each; a phone's peek fills the screen. | ui |
| Aggregation | No property type is added. The calculation names shared with `server/aggregate.go` keep its spelling and its rounding. | backend |
| Stored data | An optional key inside existing JSON, absent on everything stored: no value to upgrade, so no upgrade step; the fixture test shows older views read the same. | backend |
| Outside names | One new browser key, `nigari-filter-bar` (shown or hidden, per view; R8). Rows, peeks and views keep `web/`'s addresses. | ui |
| Menu icons | Row, property, view, heading and calculation menus are `ui/Menu`; each new function one icon in `web-next/src/editor/menuIcons.tsx`, checked by `check-editor.mjs`. | ui |
| View lock | Both doors already check the lock before saving; a case with a calculation joins the lock test. While locked the menus do not offer it. | backend |
| Cross-origin requests | No change: no new route or socket. | backend |
| Embedded views | `calcs` works on an embed's own views, through `applyViewSpec` and `embedViews.ts`; a case joins `server/testdata/embedviews`. | ui |
| Content actions | Row, property and view lists in `web-next/src/actions/`, every menu built from them; actions of groups 3 and 4 (templates, export, share, history) named there with their reason. | ui |
| File references | No new holder: the files editor writes the same value through the same checked route. | backend |
| Protocol era | The changed tool answers through `mcpCall`; its test sends it in both eras. | mcp |
| Desktop app | No change: it loads what the server serves. | ui |
| Outside writes | No change: no new door writes a body. | backend |
| Second frontend | The screens land in `web-next/` only. Slice 1 serves both; `web/` does not offer a calculation but keeps one on every save (a test holds this). Rule modules moved under R1 keep `web/`'s behaviour. | ui |
| Body shapes | No change: rows' bodies are read by `PageScreen` as before. | backend |

**New concepts**: none for the registry. A calculation is a view setting, and the registry already asks a new view setting about embeds, the lock and the log.

**Parity statement**: Agents set and read a column's calculation with `set_view` and `get_collection`, with the checks of `PUT /api/collections/{id}`. + New in a group and + New group are ways to do what `create_rows` and `update_schema` do.

## Project Structure

```text
specs/035-next-databases/
├── spec.md
├── plan.md
└── tasks.md         # /speckit-tasks
```

No `research.md` (decisions above), no `data-model.md` or `contracts/` (one
optional key, in R3), no `quickstart.md` (the tasks carry the checks).

**Files touched**: decided per slice in `tasks.md`, from the graph at the time.

## Complexity Tracking

None.
