# Feature Specification: The new frontend's shell and navigation

**Feature Branch**: `claude/next-shell-1211`

**Created**: 2026-12-16

**Status**: Draft

**Issues**: #1409, group 1 of #1211 (step 5 of #1215)

**Input**: Group 1 of #1211, agreed by the owner on 2026-12-16: the shell and
navigation of the new frontend in `web-next/`, rebuilt from its design
system beside the current `web/` frontend: the sidebar with the page tree and
the workspace switcher, search, the trash, the user menu, the phone layout,
and the addresses that open them. The other four groups (databases core,
other views, page extras, settings and admin) are later specs.

## Context

From the code graph (`codegraph explore` on `Sidebar`, `SearchModal`,
`TrashSection`, `UserMenu`, `TabBar` and the new frontend's `App` and
`router`; 2026-12-16) and the source:

- **The new frontend has no navigation yet.** It has the sign-in, a flat
  list of documents at `/` (`PageList`, spec 033, a stopgap "until the
  screens come") and a page screen at `/p/<id>` whose top bar leads back to
  that list. Databases are left out of the list because nothing in
  `web-next/` can open one.
- **The current shell** is one large sidebar (`Sidebar.tsx`, about 1,600
  lines, rendered once by `App`). It holds the workspace switcher and the
  workspace's own actions (rename, picture, delete, import, open to new
  accounts, ownerless workspaces), Search, New page, Favourites, Shared,
  Templates, Documents and Collections as two trees (or one, `treeMode.ts`),
  drag to move pages, a page menu per row (`SidebarMenus.tsx`: add inside,
  favourite, duplicate, export Markdown, move to workspace or top level,
  save as template, trash, open in new tab), the trash (`TrashSection`:
  search, preview, restore, delete forever) and the user menu (`UserMenu`:
  profile, password, 2FA, API tokens, language and time, activity log,
  instance and user administration, sign out).
- **Around it**, `App` holds Obsidian-style document tabs on the desktop
  (`TabBar`, kept in the browser between visits, Ctrl+Alt+←/→), a Notes
  mode (a note list as a middle column), the search box on Ctrl+K
  (`SearchModal`: recently opened, then results), and on a phone the sidebar
  as a drawer that closes when a page is picked. The sidebar follows changes
  made elsewhere (another tab, a person, an agent) through the live event
  stream (`/api/events`).
- **The server already has everything this needs**: pages, favourites,
  search, trash, workspaces and the event stream are existing routes that
  `web/` uses. No server change is expected; agents are not affected (they
  have no shell).
- **The new design system** (`web-next/src/ui/`) has `Menu`, `SidePanel`
  (a side panel, or a sheet on a phone), `Tabs`, `Floating`, `IconPicker`,
  `Button`, `Field` and the 44 px "finger" size for phones. It has no tree,
  no drawer and no search dialog yet; those become components of their own
  (owner, 2026-11-26: reusable pieces are built in the design system first).
- **Overlap.** No open pull request (2026-12-16). Spec 033's plan left the
  side and centre peek to "step 5"; they belong to group 2 (rows) and are not
  in this spec.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Finding and opening pages from a sidebar (Priority: P1)

A person signed in to the new frontend sees a sidebar beside the page: their
current workspace, Favourites, and the workspace's pages as a tree, with the
page they are on marked. Picking a page opens it; a page with children can
be expanded and collapsed, and stays so between visits.

**Why this priority**: without it the new frontend can only reach pages
through a flat list; every later screen needs a place to be reached from.

**Independent Test**: sign in to a test instance with nested pages, open a
page three levels deep from the tree, reload, and find the same branches
still open and the page marked.

**Acceptance Scenarios**:

1. **Given** a workspace with nested pages, **When** the person expands a
   page and picks a child, **Then** the child opens and is marked in the tree.
2. **Given** a page opened from a link or the address bar, **When** the
   screen loads, **Then** the tree shows that page marked, its parents
   expanded.
3. **Given** two tabs on the same workspace, **When** a page is created,
   renamed, moved or trashed in one (or by another person or an agent),
   **Then** the other tab's tree shows it without a reload.
4. **Given** a database in the tree, **When** the person picks it, **Then**
   a screen says that databases open in a later version of the new frontend
   (until group 2) instead of an error or a blank page.
5. **Given** a keyboard only, **When** the person moves through the tree,
   **Then** arrow keys move between rows, Right and Left expand and
   collapse, Enter opens, and focus is always visible.

---

### User Story 2 - Making and arranging pages (Priority: P1)

From the sidebar a person makes a new page, a page inside another, renames,
duplicates, favourites, moves (by dragging, or to the top level) and trashes
pages, as they can in the current frontend.

**Why this priority**: a sidebar that can only open pages leaves the
person going back to the old frontend for everyday work.

**Independent Test**: make a page, a child inside it, rename the child,
drag it to the top level, favourite it, duplicate it, trash the copy; check
the tree after each step and after a reload.

**Acceptance Scenarios**:

1. **Given** the sidebar, **When** the person chooses New page, **Then** an
   untitled page is made in the current workspace and opens with the caret in
   its title.
2. **Given** a row's menu (its ⋯ or a right-click), **When** the person
   chooses an action, **Then** it is done and the tree shows it; a refused
   action (no right to write) says why and changes nothing.
3. **Given** a page dragged onto, above or below another row, **When** it is
   dropped, **Then** it moves there; a drop that would put a page inside its
   own child is refused.
4. **Given** a page only readable to the person, **When** they open its
   menu, **Then** actions that change it are not offered.

---

### User Story 3 - Searching (Priority: P1)

Ctrl+K (⌘K on a Mac), or Search in the sidebar, opens a search box. Empty, it
lists recently opened pages; typing shows matching pages across the person's
workspaces; Enter or a click opens one.

**Why this priority**: search is the quickest way to a page and the current
frontend's most used shortcut.

**Independent Test**: open the box with the shortcut, type part of a page's
text, pick the result with the arrow keys and Enter, and land on the page.

**Acceptance Scenarios**:

1. **Given** the box is empty, **When** it opens, **Then** recently opened
   pages are listed.
2. **Given** typed text, **When** results arrive, **Then** each shows its
   title, icon and workspace; no result says "No results".
3. **Given** the box is open, **When** Escape is pressed, **Then** it closes
   and focus returns where it was.

---

### User Story 4 - Switching workspaces (Priority: P2)

A person in more than one workspace switches between them from the top of
the sidebar; the tree, Favourites and New page then belong to the chosen
workspace, and the choice is kept between visits.

**Why this priority**: most instances have one or two workspaces; needed,
but after the tree itself.

**Independent Test**: with two workspaces, switch, see the other tree, open
a page, reload, still in the second workspace.

**Acceptance Scenarios**:

1. **Given** two workspaces, **When** the person switches, **Then** the tree
   shows the chosen workspace's pages and the open page is not left showing
   the other workspace's content.
2. **Given** a link to a page in another workspace, **When** it opens,
   **Then** the sidebar switches to that page's workspace.

---

### User Story 5 - The trash (Priority: P2)

The sidebar's Trash lists the workspace's trashed pages, with who trashed
them and when. A person can search it, restore a page or delete it forever
(after confirming).

**Why this priority**: trashing without a way back is not safe to offer;
it comes with User Story 2's Move to trash.

**Independent Test**: trash a page, find it in the trash by search, restore
it to its old place; trash it again and delete it forever.

**Acceptance Scenarios**:

1. **Given** a restored page, **When** it returns, **Then** it is in its old
   place in the tree (or at the top level if its parent is gone).
2. **Given** Delete forever, **When** the person confirms, **Then** the page
   is gone from the trash; without confirming, nothing happens.

---

### User Story 6 - The user menu (Priority: P2)

At the foot of the sidebar the person's name and picture open a menu with
the theme (light, dark, system), the language, Notes mode, and Sign out. Everything else
the current user menu holds (profile, password, 2FA, API tokens, activity
log, administration) is group 5.

**Independent Test**: switch to dark from the menu, reload, still dark; sign
out and land on the sign-in.

**Acceptance Scenarios**:

1. **Given** a theme or language chosen here, **When** the person later
   opens the current frontend, **Then** it shows the same choice (the setting
   is shared).

---

### User Story 7 - On a phone (Priority: P1)

On a phone the sidebar is hidden behind a button in the page's top bar and
slides in over the page; picking a page closes it. Every control is at least
44 × 44 px.

**Why this priority**: the new frontend is tested on phones from the start
(spec 033's phone bar); a sidebar that only works on a desktop would be
built twice.

**Independent Test**: at 390 px wide, open the sidebar, expand a page, open
its child, find the sidebar closed and the child shown.

**Acceptance Scenarios**:

1. **Given** the sidebar open on a phone, **When** the person taps outside
   it, presses Escape or picks a page, **Then** it closes and focus returns
   to the button.
2. **Given** a wide screen, **When** the person collapses the sidebar,
   **Then** the page uses the width and a button brings the sidebar back;
   the choice is kept.

---

### User Story 8 - Document tabs on the desktop (Priority: P2)

On a wide screen, each page the person opens stays as a tab above the page,
as in the current frontend. Picking a tab shows that page; its close button
or a middle-click closes it; Ctrl+Alt+← and → move between tabs; the tabs
are there again after a reload.

**Why this priority**: the owner's way of working in the current frontend
(Q1); after the tree and search, which reach the pages in the first place.

**Independent Test**: open three pages, close the middle one, move between
the other two with the keys, reload, and find the same two tabs, the same
one active; go back and find the earlier set of tabs.

**Acceptance Scenarios**:

1. **Given** a page opened from the tree or search, **When** it is not yet a
   tab, **Then** it becomes the active tab; when it already is one, that tab
   becomes active.
2. **Given** the active tab closed, **When** others remain, **Then** the
   neighbour opens; when none remain, the home screen.
3. **Given** a phone, **Then** there is no tab bar: one page at a time.

---

### User Story 9 - Notes mode (Priority: P3)

A person who turns on Notes mode in the user menu gets a list of notes as a
middle column between the sidebar and the page, filtered by a tag picked in
the sidebar, as in the current frontend; on a phone the list is in the
drawer. It is off by default.

**Why this priority**: an opt-in way of working (Q1), used by fewer people
than the tree.

**Independent Test**: turn Notes mode on, pick a tag, open a note from the
list, reload, still on; turn it off and the column is gone.

**Acceptance Scenarios**:

1. **Given** Notes mode turned on in the current frontend, **When** the
   person opens the new one in the same browser, **Then** it is on there too
   (one stored setting, as with the theme).
2. **Given** a tag picked, **When** the person chooses Clear filter, **Then**
   every note is listed again.

---

### Edge Cases

- A workspace with no pages shows "No pages yet" and New page.
- A page the person can no longer read (unshared while open) leaves the
  tree; its screen says it cannot be opened.
- The live event stream drops: the tree catches up when it reconnects,
  without a reload.
- A tree of a few thousand pages: only expanded branches are drawn, so
  opening the sidebar stays quick.
- A deep tree on a phone: indent stops growing past a set depth so titles
  stay readable.
- A page whose title is empty shows "Untitled".
- On a phone, dragging is not offered (the current frontend has no touch
  drag either); a page moves there through its menu.
- An address that is neither `/` nor a page (a typo): the home screen,
  not a blank app.
- Signing out in another tab: the next action returns to the sign-in.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The new frontend MUST show a sidebar beside every signed-in
  screen with: the workspace switcher, Search, New page, Favourites, the
  page tree, Trash, and the user menu.
- **FR-002**: The tree MUST show the current workspace's pages that the
  person may read, nested as stored, in the stored order, with each page's
  icon and title, and a mark on a page that is shared; databases appear in
  it as in the current frontend.
- **FR-003**: Which branches are expanded, whether the sidebar is collapsed,
  and the chosen workspace MUST be kept between visits on that browser.
- **FR-004**: The tree, Favourites and Trash MUST follow changes made
  elsewhere (other tabs, other people, agents) without a reload.
- **FR-005**: From the sidebar a person MUST be able to: make a page (at the
  top level or inside another), rename, duplicate, add to or remove from
  Favourites, move (by dragging, or to the top level), trash, and open in a
  new browser tab. Actions MUST be refused by the server's existing checks,
  and the sidebar MUST say why when one is refused.
- **FR-006**: Actions that change a page MUST NOT be offered on a page the
  person may only read.
- **FR-007**: Ctrl+K / ⌘K and Search MUST open a search box with recently
  opened pages when empty and results across the person's workspaces when
  typed; keyboard alone MUST be enough to pick one.
- **FR-008**: The trash MUST list the workspace's trashed pages with who and
  when, be searchable, restore a page, and delete one forever after a
  confirmation.
- **FR-009**: The user menu MUST offer theme, language, Notes mode and Sign out; theme
  and language MUST be the same settings the current frontend uses.
- **FR-010**: Picking a database, or any screen not yet in the new frontend,
  MUST show a screen that says so, not an error or a blank page.
- **FR-011**: On a phone the sidebar MUST open over the page from a button in
  the top bar and close on picking a page, Escape or a tap outside; its
  controls MUST be at least 44 × 44 px.
- **FR-012**: `/` MUST open the last page the person had open, or a home
  screen when there is none; `/p/<id>` keeps opening a page as now, so links
  work in both frontends. The flat page list of spec 033 is replaced.
- **FR-013**: Every part MUST work in light and dark, by keyboard, and with
  every string in German, Spanish and Dutch.
- **FR-014**: The tree, the drawer and the search box MUST be design-system
  components in `web-next/src/ui/`, with catalogue entries, before the
  sidebar uses them.
- **FR-016**: The sidebar MUST follow the workspace's tree setting: Documents
  and Collections as two sections, or one tree; a database filed under a
  document MUST appear in exactly one place in either.
- **FR-017**: On the desktop, opened pages MUST be kept as document tabs above
  the page, in order, between visits: a new tab from the page menu, a
  middle-click or the close button closes one, Ctrl+Alt+←/→ moves between
  them, and back and forward restore the tabs as they were.
- **FR-018**: Notes mode, when the person turns it on in the user menu, MUST
  show a list of notes as a middle column on the desktop, filtered by a tag
  picked in the sidebar, and inside the drawer on a phone; it is off by
  default, and the choice is kept between visits.
- **FR-015**: Not in this spec, and named so they are not lost: the
  workspace's own actions (rename, picture, delete, import, members, open to
  new accounts, ownerless workspaces, the tree setting)
  and every user-menu item besides theme, language, Notes mode and Sign out
  (group 5); templates, export Markdown and move to workspace
  (group 4); side and centre peek (group 2).

### Key Entities

- **Tree state**: per browser, which pages are expanded, whether the sidebar
  is collapsed, and the chosen workspace.
- **Open tabs**: per browser, the ordered list of open pages and the active
  one.
- **Recently opened**: per browser, the pages opened last, for the empty
  search box and for `/`.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A person reaches any page in a workspace of 1,000 pages from
  the new frontend in at most two actions (search, or the tree to a
  remembered branch).
- **SC-002**: A change made in another tab shows in the tree within 2
  seconds.
- **SC-003**: The sidebar of a 5,000-page workspace is drawn within 300 ms of
  the page data arriving (measured on the test instance).
- **SC-004**: Every everyday action of User Stories 1–6, 8 and 9 can be done by
  keyboard alone and at 390 px wide by touch.
- **SC-005**: The new frontend's main chunk stays within its existing bundle
  budget.
- **SC-006**: Nobody using the current frontend notices a change: no server
  route, MCP tool or `web/` screen changes behaviour.

## Clarifications

### Session 2026-12-16

- Q1: Document tabs and Notes mode: carry over, or leave them out? → Both
  are carried over (option C): document tabs on the desktop (User Story 8)
  and Notes mode (User Story 9), with the behaviour they have today. Turned
  down: A, leave both out (browser tabs through "Open in new tab"; the
  owner wants the current frontend's way of working kept); B, tabs only.
- Q2: One tree, or Documents and Collections apart? → Both, following the
  workspace's existing tree setting (option C): split into Documents and
  Collections, or one tree, as the current frontend shows that workspace.
  The rule that a database under a document is shown in exactly one place
  (`treeMode.ts`, got wrong twice) holds in both. Changing the setting stays
  where it is today, with the workspace's settings (group 5). Turned down:
  A, one tree only, as in Notion; B, two trees only.

## Assumptions

- The phone layout is a structural change, so a mockup (desktop and phone,
  light and dark) is shown to the owner before building, as the project's
  rule on mockups says.
- No server change: every action uses an existing route that `web/` already
  calls, with the same checks; so no MCP or manifest change either.
- The wiki is deferred to the switch (#1214); this spec adds its lines to
  the epic's "Wiki to write at the switch".
- Favourites and Shared follow the current frontend's data.
- The open tabs and Notes mode use the same stored settings as the current
  frontend in that browser, as the theme does, so switching frontends keeps
  them.
- Theme and language already have stored settings the current frontend
  writes (the theme in the browser, which spec 032 already reads; the
  language in the person's preferences); the plan confirms both.
