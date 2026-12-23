# Feature Specification: Databases core in the new frontend

**Feature Branch**: `claude/next-databases-1211`

**Created**: 2026-12-22

**Status**: Draft

**Issues**: group 2 of #1211 (step 5 of #1215)

**Input**: Group 2 of #1211, in the owner's grouping of 2026-12-16: "Databases
core: table view, properties, row page, schema editor, filter/sort/group", in
the new frontend (`web-next/`), beside the current one. The other views
(board, gallery, list, calendar, timeline, chart, form) are group 3; page
extras group 4; settings and admin group 5.

## Context

From the code graph (`codegraph explore` on `CollectionView`, `TableView`,
`PropertyValue`, `RowProperties`, `PropertyFields`, `SchemaEditor`,
`ViewSettingsMenu`, `usePersonalViews` and the new frontend's `Embed` and
`PageScreen`; 2026-12-22), the source, and the wiki's `collections.md`,
`views.md` and `properties.md`, which describe today's behaviour in full:

- **The new frontend cannot open a database.** Its address and its row in the
  tree lead to a screen that says it comes later (`NotYet`). A row's page
  opens, but shows only its text, not its properties.
- **A document already shows a small, read-only table**: spec 033's embed has
  the view tabs, up to 50 rows, plain-text cells and a filter on choice
  properties only. It has no editing, no sort control and no way to a peek.
- **The current database screen is one component** (`CollectionView`, over
  3,200 lines) drawing the page and the embed, with every view type and its
  menus. One cell component (`PropertyValue`) is shared by the table, the
  cards, the lists and the row page, and one set of type settings
  (`PropertyFields`) by the schema dialog and the panel beside a property.
  That sharing is worth keeping; the size is not.
- **The rules around it are already apart from the screen**: how a personal
  filter merges with a shared one, grouping, where a dragged row lands, column
  order, an embed's own views, what a layout change fills in. They are plain
  functions with checks of their own, some held to the same cases as the
  server's. The plan decides which `web-next/` reuses; writing a second copy
  would let the two frontends disagree about the same data.
- **The server has the routes this needs.** `web/` uses them today, with
  agents' tools beside them. Only a chosen calculation per column has nowhere
  to be stored yet.
- **The table is slow when large.** #994 measured 30 seconds to draw 5,000
  rows again after grouping is turned off. Every row is loaded and drawn.
- **Open wishes on the same screens**: #998 (the table on a phone), #996,
  #1004, #1005 (more on groups and totals), #1466 (sub-items replace the
  checklist). See Clarifications.
- **Overlap.** The one open pull request (#1477) touches only `web/`.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Opening a database and working in its table (Priority: P1)

A person picks a database in the sidebar and sees its table: its views as
tabs, a column per property, a row per page. They change values where they
stand, add rows, rename them, and see what others change as it happens.

**Why this priority**: nothing else in this group has a place without it.

**Independent Test**: open a database with a property of every type, change
one value of each editable type, add and rename a row, reload, and find every
change; open the same database in the current frontend and find them there.

**Acceptance Scenarios**:

1. **Given** a database in the tree or a link to it, **When** it is opened,
   **Then** its table shows the view last open there, with the name first and
   the view's properties in the view's order.
2. **Given** a cell of an editable type, **When** the person edits it, **Then**
   the value is saved without a separate step, and Escape leaves the old one.
3. **Given** a computed property (rollup, formula, backrelation, last
   activity), **Then** its cell shows the value and is not editable.
4. **Given** a view filtered to one value, **When** New is pressed, **Then**
   the row gets that value; when the row still does not match the view, a
   notice says so and opens it.
5. **Given** the same database open twice, **When** a person or an agent
   changes a row, a property or a view, **Then** the other shows it without a
   reload, and a cell being typed in keeps what is typed.
6. **Given** a keyboard only, **When** the person moves through the table,
   **Then** the arrow keys move between cells, Enter edits, Escape leaves, and
   focus is always visible.
7. **Given** a person who may only read, **Then** no control that changes
   anything is offered, and a click on a name opens the row.

---

### User Story 2 - A row as a page, and beside the table (Priority: P1)

A person opens a row as a page and finds its properties between the title and
the text, editable there. Where the view says so, the row opens in a side peek
or a centre peek instead, and the table stays.

**Why this priority**: a row is a page; without its properties the page the
new frontend shows today is half of it.

**Independent Test**: open a row from a view set to Side peek, change a
property and the text, open another row in the same panel, press Back twice
and stand on the table alone.

**Acceptance Scenarios**:

1. **Given** a row's page, **Then** every property of the database is listed
   with the same editors as the table, except those set to be hidden, which
   fold into "N more properties".
2. **Given** a view set to Side peek or Center peek, **When** a row is opened,
   **Then** it opens so, with title, properties, text and comments, and an
   address that opens the same again.
3. **Given** a peek, **When** the person presses Escape, Back or its close
   button, **Then** it closes and focus returns to the row it came from.
4. **Given** a phone, **Then** a peek fills the screen.

---

### User Story 3 - Narrowing and ordering what is shown (Priority: P1)

A person filters, sorts and groups a table. Filter and sort are theirs alone
until they choose Save for everyone.

**Why this priority**: a table of more than a screenful is not usable without
it, and shared views already depend on it.

**Independent Test**: as two people on one view, filter as the first, see the
second's view unchanged, save for everyone, and see it change for the second.

**Acceptance Scenarios**:

1. **Given** any filter the current frontend can make, for every type and
   every condition, **When** the view opens in the new one, **Then** it shows
   the same rows and the filter can be edited.
2. **Given** a view with a filter, a sort or a quick filter, **Then** one bar
   under the view tabs shows them: the sort first, a chip for each filter that
   says what it does ("Status is not Done"), and + Filter.
3. **Given** a chip, **When** it is pressed, **Then** its condition and values
   are changed there, the rows follow at once, and Remove takes it away.
3a. **Given** + Filter, **When** a property is picked, **Then** its chip stands
   in the bar with its values open; with no value yet it narrows nothing.
3b. **Given** a person's own change, **Then** the bar ends with Reset, and Save
   for everyone for those who may; both go when nothing is changed.
4. **Given** a table grouped by any property that can group, **Then** each
   group has its header, count and totals, folds for that person only, and can
   be hidden for everyone.
5. **Given** a row dragged into another group, **Then** it takes that group's
   value; where the value cannot be written, no drop is offered.
6. **Given** a group, **When** + New in its header is pressed, **Then** the row
   appears in that group with its name ready to type.
7. **Given** a table grouped by Status, **When** + New group adds "Waiting",
   **Then** the empty group shows, and the option is there in every view.
8. **Given** a column's foot, **When** Average is chosen, **Then** the table and
   each group show it, for everyone, and other views do not change.

---

### User Story 4 - Changing the database itself (Priority: P1)

A person who may change the database adds, renames, changes, duplicates,
reorders and deletes properties: from a column heading, from a row's page, or
all together in one place.

**Why this priority**: a new database is empty of properties; without this the
person goes back to the current frontend to begin.

**Independent Test**: make a new database from the sidebar, add one property
of each type with its settings, reorder and delete one, and use them in a row.

**Acceptance Scenarios**:

1. **Given** New database in the sidebar, **Then** it is made in the current
   workspace, opens, and its name is ready to type.
2. **Given** any property type, **Then** all its settings are here: options
   with colours, a status's groups, number display, a relation's database, a
   rollup's source and condition, a formula, who may be picked.
3. **Given** a change that loses values (deleting a property, some changes of
   type), **Then** it asks first and names the property and the database.
4. **Given** a property a locked view uses, **When** it is deleted, **Then**
   it is refused, saying which view, and nothing typed is lost.
5. **Given** a database inside a document, **When** a property is changed from
   there, **Then** it asks first, because the database changes everywhere.

---

### User Story 5 - Setting up views (Priority: P2)

A person adds, renames, reorders and removes views, chooses which properties a
view shows, how its rows open, its quick filters and sub-items, moves and
resizes columns, and locks the views.

**Why this priority**: needed to keep views, after using them.

**Independent Test**: add a table view, hide two properties, move and resize a
column, lock the views, and find as another person that none of it can be
changed.

**Acceptance Scenarios**:

1. **Given** a view of a type that comes with group 3, **When** its tab is
   picked, **Then** a sentence says so, the other tabs keep working, and the
   view's settings are left as stored.
2. **Given** a table's columns, **When** one is dragged, moved from its menu
   or resized, **Then** this view keeps it and other views do not change.
3. **Given** locked views, **Then** nothing that changes a view is offered,
   the lock says who set it and when, and filter and sort still work for the
   person alone.

---

### User Story 6 - Arranging rows (Priority: P2)

A person drags a row to another place, adds one beside it, and reaches its
actions from one menu: open, open in, add below, edit property, comment,
favourite, copy link, duplicate, move to trash.

**Independent Test**: drag a row in a sorted view, see the sort step aside for
this person only, duplicate the row by keyboard, and trash the copy.

**Acceptance Scenarios**:

1. **Given** a sorted view, **When** a row is dragged, **Then** the sort is
   taken away for that person only and Reset brings it back.
2. **Given** the keyboard, **Then** every action is reachable without a
   pointer, moving a row included.
3. **Given** a table with sub-items, **Then** rows nest, fold for that person,
   and a relation that loops does not loop the table.

---

### User Story 7 - A database inside a document (Priority: P2)

The table in a document works as on its own page: edit cells, add rows, filter,
sort, open rows. Its views stay the document's own.

**Why this priority**: spec 033 left a read-only stand-in; the same table
should serve both places.

**Independent Test**: in a document, edit a cell and add a row past the first
25; find both on the database's page and its views unchanged.

**Acceptance Scenarios**:

1. **Given** an embed, **When** its view is changed, **Then** only this
   document's view changes.
2. **Given** more than 25 rows, **Then** 25 are shown with Show more, and a row
   added here is shown even past them.
3. **Given** the caret in the text around it, **Then** keys typed in the table
   never change the document, and keys typed in the text never change the table.

---

### User Story 8 - On a phone (Priority: P1)

At 390 px a person opens a database, reads its rows, changes a value, filters,
and opens a row, with every control at least 44 × 44 px.

**Why this priority**: the new frontend is built for the phone from the start;
the table is the hardest screen to add it to later.

**Independent Test**: at 390 px by touch alone, find a row by a filter, change
its status and open its page.

**Acceptance Scenarios**:

1. **Given** a phone, **Then** the views are one button that lists them, and
   the menus open as sheets from the bottom.
2. **Given** a table, **Then** it reads top to bottom: each row is its name
   with the view's properties stacked under it, as label and value, and
   nothing scrolls sideways (#998).
3. **Given** a table with sub-items, **Then** a sub-item is not indented and
   still shows which row it belongs to.
4. **Given** a row on a phone, **Then** its values are edited in place, and its
   menu, the leading checkbox, groups and totals are all reachable.

### Edge Cases

- A database with no properties, no rows, or rows but none matching: three
  different sentences, each with what to do next.
- A row the person may not see is not counted, listed or named by a relation.
- A cell edit refused by the server (no right, a value that went invalid):
  the old value comes back and the reason is said.
- Two people edit the same cell: the later save stands, as today.
- A property deleted while its filter, sort or editor is open elsewhere.
- A filter the new frontend cannot show in its editor is kept as stored,
  never dropped by saving another one.
- A very long value in a cell, a hundred options in a list, forty columns.
- A row opened while a filter then hides it: the peek stays.
- The connection drops during an edit: it says "Not saved" and keeps the text.

## Requirements *(mandatory)*

### Functional Requirements

**The table**

- **FR-001**: A database MUST open in the new frontend at the same address as
  in the current one, from the tree, search, tabs and links.
- **FR-002**: The table MUST show every property type and let a person with
  the right to write edit every stored type in place, with the same values
  stored as the current frontend stores.
- **FR-003**: The checklist property MUST be carried over whole: adding one to a
  database, its items in cells and on the row's page, ticking them, and its
  progress. Replacing it with sub-items stays #1466's.
- **FR-004**: The table MUST have a totals line, and one per group when
  grouped. Each column's calculation is chosen per view, from its foot cell or
  its heading's menu (#1004): none, count, filled, empty, percent filled; sum,
  average, minimum, maximum for numbers; earliest and latest for dates. A
  column nobody has chosen for shows what it shows today, so no existing table
  changes by itself; where every column is set to none, no line is drawn.
- **FR-004a**: An agent MUST be able to read and set the same choice on a view,
  with the same checks, the views lock included. The current frontend does not
  offer it, but MUST NOT drop it when it saves a view.
- **FR-005**: The first shown checkbox MUST lead the row, before the name.
- **FR-006**: Changes made elsewhere to rows, properties, views and the lock
  MUST show without a reload and without disturbing an edit under way.

**Rows**

- **FR-007**: A row's page MUST list its properties between title and text,
  editable, following each property's page visibility.
- **FR-008**: Rows MUST open as the view says: full page, side peek or centre
  peek, with working Back, reload and copied links; Ctrl/⌘-click opens a tab.
- **FR-009**: A new row MUST take the values the view's filters pin down.
- **FR-010**: Rows MUST be movable by dragging and by keyboard, and have one
  menu with the actions of User Story 6, the same on every way of opening it.

**Views**

- **FR-011**: Filters MUST cover every condition the current frontend offers
  for each type; filter and sort MUST be personal until saved for everyone.
- **FR-011a**: Filters, sort and quick filters MUST stand in one filter bar, as
  in Notion (owner, 2026-12-23), in place of a filter panel, a row of quick
  filters and a bar for personal changes. The toolbar's filter button shows or
  hides it for that person; hidden, the button says how many filters are on. A
  chip without a value is a quick filter: Save for everyone keeps it as one
  where its type allows. On a phone the bar scrolls sideways and a chip opens a
  sheet.
- **FR-012**: Quick filters, grouping (with its order, periods, hidden and
  empty groups, folding) and sub-items MUST work as today, on the same stored
  settings.
- **FR-013**: Views MUST be addable, renamable, movable, removable and
  lockable. Only layouts the new frontend can draw are offered for a new view
  or a changed one.
- **FR-014**: A view the new frontend cannot draw yet MUST keep its settings
  untouched and say that it comes later.
- **FR-015**: Each group's header MUST offer + New, making a row with that
  group's value and the values the filters pin down (#996, its second part);
  it is not offered where the value cannot be written, as for a drop.
- **FR-015a**: A table grouped by a select, multi-select or status MUST end
  with + New group, which adds an option to that property and shows its group
  at once, though empty (#1005). It changes the database, so it is offered
  only to a person who may change it, and asks first from inside a document.
  A new status option asks which of the three groups it belongs to.

**The database**

- **FR-016**: Properties MUST be manageable from a column heading, a row's page
  and one place listing them all; the actions are one list, shown everywhere,
  and every setting of every type is included.
- **FR-017**: A person MUST be able to make a database from the sidebar, at the
  top level or inside a page.
- **FR-018**: Refusals MUST come from the server's existing checks and be said
  in words; what a person may not do MUST NOT be offered.

**Everywhere**

- **FR-019**: A database in a document MUST use the same table, with the
  document's own views and Show more after 25 rows.
- **FR-020**: Every part MUST work in light and dark, by keyboard, at 390 px by
  touch, and with every string in German, Spanish and Dutch.
- **FR-021**: The table, the cell editors, the option chip, the peek and the
  filter editor MUST be design-system components in `web-next/src/ui/` with
  catalogue entries before a screen uses them; a chip looks the same wherever
  it stands (#1180, #1032 and #1178 are not to be carried over).
- **FR-022**: Not in this spec: every other view type, including forms (group
  3); row templates, Markdown and CSV import and export, sharing, history
  (group 4); the workspace's own settings (group 5); a view's own row order
  (#870); filters joined by "or" or in groups on a view (Notion's advanced
  filter; neither frontend can store one); moving a row to another database (#869); a second level of grouping.

### Key Entities

- **Column calculations**: new, part of a view: which calculation each column
  of a table shows. Absent for a column means today's default.

Nothing else is new. The database's properties and views, a person's own view state,
and an embed's own views are read and written in the shapes they have, so both
frontends work on the same data at the same time.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: On the wiki's sample instance and a database with every property
  type, the new table shows the same rows, order, groups and totals as the
  current one for every table view, before a calculation is chosen.
- **SC-002**: A database of 5,000 rows shows its first rows within 1 second of
  opening, and turning grouping on or off draws within 1 second (30 seconds
  today, #994), measured on the test instance.
- **SC-003**: Typing in a cell of that database never lags visibly: each key
  shows within 100 ms.
- **SC-004**: A change made in another window shows within 2 seconds.
- **SC-005**: Every action in User Stories 1 to 7 can be done by keyboard
  alone, and every one that a phone offers at 390 px by touch.
- **SC-006**: The first load of the new frontend stays within its bundle
  budget: opening a document does not fetch the database screens.
- **SC-007**: Nobody using the current frontend notices a change, and an
  agent's existing calls answer as before.

## Clarifications

### Session 2026-12-22

- Q1: The table on a phone? → B, #998 is built here: properties stacked under
  the name, sub-items not indented. Turned down: A, sideways scrolling as
  today, which would build the phone table twice.
- Q2: The checklist property? → A, carried over whole. Turned down: B, keep
  existing ones without offering new ones; C, leave it out. #1466 stays open
  and decides its future.
- Q3: The open table wishes? → C, all three: + New in a group (#996's second
  part), a calculation per column (#1004) and + New group (#1005). Turned
  down: A, none; B, + New in a group only. A second level of grouping (#996's
  first part) was not asked and stays out.

### Session 2026-12-23

- The owner, on the mockup: "I want a filter bar like notion." → FR-011a. Its
  sources: #19 and #279 (what Notion's bar does), Notion's
  [views page](https://www.notion.com/help/views-filters-and-sorts) (the
  toolbar, Save for everyone) and its
  [views guide](https://developers.notion.com/guides/data-apis/working-with-views.md)
  (quick filters in the bar, + Filter, a chip without a value). Turned down:
  the first mockup's panel listing every condition.
- The owner approved the mockup ("Ok"): D1, a phone's row shows its properties
  two side by side (4A; turned down: one on each line). D2, a sub-item says
  "Part of …" above its name. D3, a property without a value is left out of a
  phone's row and set from its ⋯ menu or page. D4, a total is chosen at the
  column's foot, the same for every group and the table. D5, an added group
  shows while empty to who added it, until they leave. D6, the filter bar.

## Assumptions

- "As today" means as `wiki/collections.md`, `wiki/views.md` and
  `wiki/properties.md` describe; those pages are the reference for behaviour
  this spec does not repeat.
- The one server change expected is the calculation per column (FR-004): stored
  with the view, checked on save, and carried to the agents' tools and
  `wiki/mcp-tools.md` in the same pull request. It only adds.
- The three wishes are built in the new frontend only; the current one keeps
  today's behaviour until the switch.
- Calculations count the rows the view's filters leave, as today's totals do.
- The table on a phone, the peek and the filter editor are new components or
  structural layouts, so a mockup is shown to the owner before building.
- The work is several pull requests, each usable on the test instance.
- The wiki waits for the switch (#1214); this spec adds its lines to #1215.
