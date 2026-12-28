# Feature Specification: The other database views in the new frontend

**Feature Branch**: `claude/upbeat-franklin-wudqdp`

**Created**: 2026-12-28

**Status**: Clarified, planned

**Input**: "The other database views in the new frontend (web-next), starting with the board: step 5, third group of the block-model epic #1215" (#1211)

## Context

A database has eight kinds of view. The new frontend draws one, the table
(spec 035); on the seven others it says that the view comes in a later version,
and keeps its settings. So a new database, whose first view is a board, opens
there on its Table view.

What the code graph showed:

- One screen draws a database on its page and in a document
  (`useDatabaseTable`), and asks "is it a table?" in the places that load rows,
  filter and offer settings. The other views belong behind that same screen, so
  each of them also works in a document.
- The rules of the current views are mostly apart from their looks and can be
  shared: what a card shows, a board's lanes and drops, a card's picture, how a
  chart is laid out, what changing a layout keeps. The calendar and the timeline
  have no such rules of their own: they stand inside the current screen.
- The view actions the new frontend leaves out are listed with their reason
  (`VIEW_LEFT_OUT`): layout, card image, timeline dates, sub-group. This spec
  empties that list.
- The public form (`/form/<token>`) is a page of its own, for visitors without
  an account. The new frontend does not have it.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Working on a board (Priority: P1)

A person opens a board, sees the cards in their columns, drags one to another
column, adds one, and opens one.

**Why this priority**: it is the first view of every new database, and the most
used after the table.

**Independent Test**: make a database, land on its board, add a card in a
column, move it by dragging and by keyboard, and find its new value in the table.

**Acceptance Scenarios**:

1. **Given** a board grouped by a select, multi-select, status or relation,
   **Then** it has a column for each value, plus "No …" for rows without one,
   each with its count, and no row is missing.
2. **Given** a card, **When** it is dragged, **Then** its place in the column
   under the pointer is shown, which is where the sort or the database's order
   puts it, and letting go there gives it that column's value.
3. **Given** the keyboard, **Then** a person moves between cards, opens one,
   and moves one to another column.
4. **Given** a column, **When** + New is pressed, **Then** the card appears there,
   with the values the filters pin down and its name ready to type.
5. **Given** a card, **Then** it shows its properties as the current board
   chooses and orders them, a long value ends in "…" within the card, and
   what does not fit is counted and opens in place.
6. **Given** a sub-group, **Then** the board has lanes that fold for this person
   only, and a drop in another lane sets both values in one change.
7. **Given** a person who may only read, **Then** nothing can be dragged or added.
8. **Given** a column's heading, **When** it is dragged, or moved in the Group
   panel's list, **Then** everyone sees the columns in that order. With the views
   locked, neither is offered.

---

### User Story 2 - Choosing how a view is drawn (Priority: P1)

A person adds a view of any kind, or changes the kind of the one they are on.

**Why this priority**: without it a view in the new frontend can only be a table.

**Independent Test**: turn a grouped table into a board and back, and find its
grouping, filters and sort as they were.

**Acceptance Scenarios**:

1. **Given** Add view, **Then** the kinds that can be drawn are offered, a form
   not in a document, and the new view opens with working first settings.
2. **Given** a view, **When** its layout is changed, **Then** it keeps and loses
   the same settings as in the current frontend, and through an agent.
3. **Given** a database without a date, **When** a calendar or timeline is
   asked for, **Then** the person is offered to add a date property first.
4. **Given** locked views, **Then** neither is offered.

---

### User Story 3 - A list and a gallery (Priority: P2)

A person reads rows as quiet lines, or as cards with a picture.

**Independent Test**: open the same rows as list and gallery, tick a row's box
in the list and set a status on a gallery card.

**Acceptance Scenarios**:

1. **Given** a list, **Then** each row is its name, its tags and the first three
   shown properties, led by the first shown checkbox, and it groups as today.
2. **Given** a gallery, **Then** each card takes its picture from where the view
   says (Card image), and the choice can be changed.

---

### User Story 4 - Rows by date (Priority: P2)

A person sees rows on a month's days, or as bars over time.

**Independent Test**: open a calendar and a timeline of the same rows, change
the date each one uses, and open a row from both by keyboard.

**Acceptance Scenarios**:

1. **Given** a calendar, **Then** rows stand on their day, weeks start where the
   person's settings say, and previous, next and Today work.
2. **Given** a day with more rows than fit, **Then** the rest are counted and
   can be opened.
3. **Given** a timeline, **Then** each dated row is a bar from its start to its
   end date, today is marked, and names stay in sight when it scrolls.
4. **Given** rows without a date, **Then** the view says how many are left out,
   and lists them. (Today they are missing without a word.)
5. **Given** a row on a calendar, **When** it is dragged to another day, or moved
   there by keyboard or from its menu, **Then** its date is that day, and a
   refused change goes back with the reason.
6. **Given** a day, **When** + is pressed, **Then** a row is made on it, with the
   values the filters pin down and its name ready to type.
7. **Given** a bar with a start and an end, **When** it is dragged, **Then** both
   move by the same number of days in one change; **when** one end is dragged,
   only that one moves.
8. **Given** a timeline of a few days, **Then** it fills the width, and choosing
   Day, Week or Month redraws it around the same date.

---

### User Story 5 - A chart (Priority: P2)

A person reads counts and sums as a picture, opens the rows behind one part, and
changes how the chart is drawn.

**Independent Test**: make a chart, change its kind, grouping and value, open a
bar's rows by keyboard, and save it as a picture.

**Acceptance Scenarios**:

1. **Given** any stored chart, **Then** it shows the same groups, values and
   order as in the current frontend.
2. **Given** Chart settings, **Then** every setting of today is there, and the
   chart follows each change.
3. **Given** a bar, slice, point or its button, **When** it is chosen, **Then**
   the rows behind it are listed.
4. **Given** a screen reader or the keyboard, **Then** every group's name and
   value can be reached without the picture.

---

### User Story 6 - A form (Priority: P2)

A person sets up a form and shares it; a visitor without an account fills it in.

**Independent Test**: share a form, fill it in signed out on a phone, and find
the row in the database.

**Acceptance Scenarios**:

1. **Given** a form view, **Then** its heading and description are edited in
   place, and its fields are the shown properties that can be filled in.
2. **Given** Share publicly, **Then** a link is made; before Copy link replaces
   it with a new one, the person is told that the old one stops working.
3. **Given** a visitor with the link, **Then** they see the form and nothing
   else of the workspace, can add files where it asks for them, and read a
   thank you after sending.
4. **Given** a link that was revoked, **Then** the visitor is told so.
5. **Given** sending fails, **Then** everything typed is still there.

### Edge Cases

- A view whose property was deleted or changed type says what is missing, and
  offers to choose or add one to a person who may.
- A card in several columns (multi-select, relation) is on the board more than
  once; dragging one gives the row that column's value only, as today.
- A value whose option was deleted stands under "No …".
- A board of 5,000 cards, a column of 500, forty columns.
- A row changes elsewhere while it is dragged; a drop the server refuses goes
  back and says why.
- Many rows on one day; an end date before the start; a timeline over ten years.
- A chart with nothing to group by, and more groups than are drawn.
- A view of any kind in a document with little width.

## Requirements *(mandatory)*

### Functional Requirements

**Every view**

- **FR-001**: The seven views MUST be drawn on the database's page and, the form
  excepted, in a document, from the settings as they are stored.
- **FR-002**: The filter bar, sort, personal state, property visibility, Open
  rows in, quick filters, the lock and live changes MUST work on them as on a
  table, wherever the current frontend offers them.
- **FR-003**: A row MUST have the same menu in every view, with Move to a column
  on a board, and open the way the view says.
- **FR-004**: Every view MUST work in light and dark, by keyboard, by touch at
  390 px with targets of at least 44 × 44 px, and in German, Spanish and Dutch.
- **FR-005**: No rows, and rows but none matching, MUST each say so with what to
  do next.
- **FR-006**: In a document, a list and a gallery MUST show 25 rows with Show
  more, as a table does.

**Board**

- **FR-007**: Columns, lanes, counts, cards and drops MUST follow today's rules
  (`wiki/views.md`), by pointer, touch and keyboard. The board MUST scroll while
  a card is held near an edge, also to a lane out of sight.
- **FR-008**: A new database MUST open on its board, as in the current frontend.
- **FR-009**: On a phone the columns MUST stand side by side to swipe through,
  as today, each narrow enough that the next one shows at the edge. A card is
  dragged after a hold, so that a swipe keeps scrolling.
- **FR-009a**: A person who may change the views MUST be able to put a board's
  columns in an order of the view's own (#1179): by dragging a column by its
  heading, by keyboard, and in a list of all groups in the Group panel, which
  also shows and hides each. It is one order, the same in both places, kept for
  everyone, and an agent can read and set it. A new option stands after the
  ordered ones, and "No …" stays last. A table or list grouped by the same
  property follows its view's order too. Dates keep the order of time.
- **FR-009b**: Hidden columns MUST be counted at the end of the board, with a way
  to show them, so that no card is missing without a word.

**The others**

- **FR-010**: Any view MUST be addable and changeable into any other kind, with
  the same outcome as in the current frontend and through an agent.
- **FR-011**: The list, gallery, calendar, timeline, chart and form MUST offer
  every setting they have today.
- **FR-012**: On a calendar and a timeline a person who may change the rows MUST
  be able to move a row to another date and to add one on a day, by pointer,
  keyboard and touch. A bar moved keeps its length, and a bar's ends can be
  dragged apart where the view has an end date. A time stored with the date is
  kept. An end MUST NOT land before its start.
- **FR-012a**: A timeline MUST fill the width it has, however short its range,
  and offer day, week and month as its scale (#822). Without a choice the scale
  suits the range. The choice is the view's, for everyone who opens it; who may
  not change the view changes it for the moment only. An agent can set it.
- **FR-013**: The public form MUST be part of the new frontend, load without the
  rest of it, and show nothing but the form.

**Open wishes and limits**

- **FR-014**: Of the owner's open wishes, #1179 (FR-009a) and #822 (FR-012a) are
  built here. A chart's second grouping (#282) is not.
- **FR-015**: Cards, columns, day cells, bars and form fields MUST be components
  of the new design system before a screen uses them. The cut-off chip of #1178
  is not carried over.
- **FR-016**: Not in this spec: a card order of one's own within a column
  (#870), filters joined by "or" (#1534), templates, import, export and sharing
  of pages (group 4), and agents sharing a form (#6).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: On the wiki's sample instance, every stored view shows the same
  rows, in the same groups, order and numbers, in both frontends. The one
  exception: a table with hidden groups that was turned into a board hides them
  there too, and says so (FR-009b).
- **SC-002**: A board, list and gallery of 5,000 rows show their first rows
  within 1 second of opening, and a dragged card follows the pointer without a
  visible lag.
- **SC-003**: Every action in the stories can be done by keyboard alone, and at
  390 px by touch.
- **SC-004**: No view is left that says it comes in a later version.
- **SC-005**: Opening a document or a table loads nothing of the other views, and
  the first load stays within its size limit.
- **SC-006**: Nobody using the current frontend notices a change, and an agent's
  existing calls answer as before.

## Assumptions

- "As today" means as `wiki/views.md`, `wiki/collections.md` and `wiki/forms.md`
  describe.
- Order: board with layouts, list and gallery, calendar and timeline, chart,
  form. Each is a pull request or two, usable on the test instance. Until a
  kind is drawn it is not offered, and its views keep today's sentence.
- The server gains two view settings, the order of the groups and the timeline's
  scale, and hides columns on a board too. Agents read and set all three. The
  current frontend keeps them when it saves a view, and does not draw them.
- The board, the calendar and the timeline on a phone are new layouts, so the
  owner sees a mockup before they are built.
- The wiki waits for the switch (#1214); this spec adds its lines to #1215.

## Clarifications

### Session 2026-12-28

- Q1: The board on a phone? → B, columns side by side to swipe through, as today.
  Turned down: A, one column at a time with the column names on top.
- Q2: Calendar and timeline? → B, a row can also be dragged to another date and
  added on a day. Turned down: A, only showing rows, as today.
- Q3: The open wishes? → B, a board's own column order (#1179) and the timeline
  that fills the width with day, week and month (#822). Turned down: A, none; C,
  also a chart's second grouping (#282), which needs the server to group by two
  properties at once.
