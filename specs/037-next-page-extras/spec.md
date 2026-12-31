# Feature Specification: Page extras in the new frontend

**Feature Branch**: `claude/sleepy-knuth-cnjl82`

**Created**: 2026-12-31

**Status**: Clarified

**Input**: "Page extras in the new frontend (web-next), group 4 of #1211 under epic #1215: page history, sharing, icons, templates, import, files"

## Context

The new frontend opens a page, edits its text and comments on it. Almost
everything else a page has in the current frontend is missing.

What the code graph and the code showed:

- **A page has no head.** Its title stands in the top bar and cannot be changed
  there, only from the sidebar. Icon, cover, description and tags are neither
  shown nor editable on the page. No earlier spec names this, and "icons" in this
  group is one part of it.
- **A page has no menu of its own.** The sidebar's page menu and a row's menu
  list what they leave out for this group: save as template, export, share,
  history, files below a page. A row never stands in the sidebar, so its page
  needs a menu of its own to offer any of these.
- **The server side exists** for every item here. Agents already have history,
  sharing, templates and files; importing files is browser-only (#8, its own
  issue).
- **Versions can be older than the conversion.** They keep the old editor's
  shape. Restoring converts them; showing one has to as well.
- Comments are done (spec 033) and are not part of this.
- Three screens belong to no group yet: the structure panel, the raw trail at a
  page's foot, and the Library with its graph. The first two are built here (Q2).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - A page has a head and a menu (Priority: P1)

A person names a page where they read it, gives it an icon, a cover, a
description and tags, and finds everything else a page can do behind one button.

**Why this priority**: every other story starts from that menu, and naming a
page is part of writing one.

**Independent Test**: make a page, type its title, press Enter and go on in the
text; add an icon, cover, description and tag; reload and find them in both
frontends.

**Acceptance Scenarios**:

1. **Given** a page a person may edit, **When** they type in its title, **Then**
   the sidebar and tabs follow, and Enter goes to the text.
2. **Given** a page without icon, cover or description, **Then** the row under
   its title offers what is missing, as today, by touch and keyboard too.
3. **Given** a cover, **Then** it is a colour gradient or an uploaded picture,
   and can be changed and removed.
4. **Given** the tag field, **When** something is typed, **Then** the
   workspace's tags that match are offered, with near-duplicates pointed out.
5. **Given** a person who may only read, **Then** they see what is there and no
   field or button to change it.
6. **Given** the page's top bar and menu, **Then** they hold what today's hold,
   in the same places: the path to the page, structure, favourite, private and
   sharing in the bar; description, comments, history, import, full width, export,
   print and Move to trash in the menu.

---

### User Story 2 - Looking back and restoring (Priority: P1)

A person finds an earlier version of a page, sees it, and puts it back.

**Why this priority**: it is what undoes an agent's or a colleague's mistake.

**Independent Test**: change a page twice, open its history, look at the oldest
version, restore it, then restore the state from before.

**Acceptance Scenarios**:

1. **Given** Version history, **Then** the versions are listed newest first, each
   with its time and author.
2. **Given** the history, **Then** it fills the window: the versions on one
   side, grouped by day, and the chosen one beside them, read-only and drawn as
   the page itself. The arrow keys and previous and next go through them.
3. **Given** a version, **When** Restore is chosen, **Then** the question names
   its time and says that the present text is kept as a version first; everyone
   with the page open sees the restored text.
4. **Given** a person who may only read, **Then** they can look and not restore.

---

### User Story 3 - Sharing a page (Priority: P1)

A person gives somebody without an account a link to read one page, and ends it.

**Independent Test**: share a page with a password and an expiry, open it signed
out on a phone, stop sharing, and find the link dead.

**Acceptance Scenarios**:

1. **Given** a page, **When** a link is made, **Then** it is shown to copy, with
   the chosen expiry and password.
2. **Given** a page that is shared already, **Then** the panel says so and that
   the address cannot be shown again; a new link is made only after the person
   is told that the old one stops working.
3. **Given** a shared page, **Then** the sidebar and the page's top bar mark it.
4. **Given** a page, **When** it is made private, **Then** only its owner and the
   workspace's admins see it, and the page shows that it is private.
5. **Given** a visitor with the link, **Then** every kind of block written in the
   new editor is readable, and nothing else of the workspace is reachable.

---

### User Story 4 - Starting from a template (Priority: P2)

A person saves a page as a template and starts new pages from it; a database's
New button offers its own templates.

**Independent Test**: save a page as a template, look at it in the gallery, make
a page from it; save a row as a template of its database and make a row from it.

**Acceptance Scenarios**:

1. **Given** a page or a database, **When** Save as template is chosen, **Then**
   a copy becomes the template and the page stays as it was.
2. **Given** a workspace with templates, **Then** the sidebar lists them, and the
   gallery finds one by name, description or tag, shows what is in it, and makes
   a page from it, which opens.
3. **Given** a template, **Then** it can be edited, turned back into a page, or
   moved to the trash with a way to undo that.
4. **Given** a database's New button, **Then** its templates and an empty row are
   offered, and each template can be edited, duplicated and trashed there. The
   new row gets what the view's filters ask for.
5. **Given** a database's template is open, **Then** the page says whose template
   it is and leads back.

---

### User Story 5 - In and out (Priority: P2)

A person brings in Markdown, a ZIP or a Notion export, and takes a page out.

**Independent Test**: import a Notion export and find its pages in the sidebar; download the page as Markdown and as a web page, and print it.

**Acceptance Scenarios**:

1. **Given** a page's menu, **When** a file is imported, **Then** what it brings
   stands where it does today, and the person is told how many pages were made
   and how many entries were skipped.
2. **Given** an import that takes long or fails, **Then** the person sees that it
   runs, or why it stopped.
3. **Given** a page, **Then** it can be downloaded as Markdown or a web page and
   printed, also by who may only read, and also from a phone.

---

### User Story 6 - Files (Priority: P2)

A person looks at a PDF without downloading it, and finds a file again without
knowing its page.

**Independent Test**: open a PDF from a page, from a row's files property and
from the list; filter the list to one type and go to a file's page.

**Acceptance Scenarios**:

1. **Given** a PDF stored in nigari, **When** it is opened, **Then** it shows
   over the page, with Download and Close; any other file opens or downloads as
   today.
2. **Given** Files below a page, **Then** the files of it and its sub-pages are
   listed with size, date and page, filtered by name, page and type, with their
   number and total size.

---

### User Story 7 - Where a page stands and how it came to be (Priority: P3)

A person sees what lies around a page, and reads the notes made while it was
written.

**Independent Test**: open the structure panel on a page with sub-pages, a file
and a link to it; follow each; add a note to the raw trail.

**Acceptance Scenarios**:

1. **Given** the structure panel, **Then** it lists the pages above, the
   sub-pages, the files here and below, and the pages that link here that the
   person may read; it stays open from page to page. On a phone it is a sheet.
2. **Given** a page with a trail, **Then** its notes stand at the foot with time
   and author, and one can be added but none changed.

### Edge Cases

- A version stored by the old editor; a version with an embedded database, which
  no version holds; a page with no versions; one removed while it is looked at.
- A title changed by somebody else while it is being typed.
- A refused or failed save of a title, icon, cover or tag.
- A cover or icon file that is too large; a picture that no longer exists.
- A template trashed or changed while the gallery shows it; a template database
  with thousands of rows.
- An import by a person with no workspace to write in; a ZIP over the limits.
- Several thousand files in the list; a file on no page.
- A page in a side peek: its head, menu and panels in little width.
- A browser that cannot copy to the clipboard.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-000**: Everything here MUST be built as it is in the current frontend:
  the same things in the same places, with the same words and rules. History is
  the one exception (FR-006). Where a component of the new frontend already
  does something another way, that one is used.

**The page**

- **FR-001**: A page, a row's page and a database MUST have a head with title,
  icon, cover, description and tags, changed in place, following the rules of
  `wiki/pages.md`. A failed change MUST be said and not lost.
- **FR-002**: Everything a page can do MUST be listed once, and offered from the
  page's own menu, the sidebar's and a row's as far as it applies there. After
  this spec nothing is left out "for group 4".
- **FR-003**: A document MUST offer full width, as a setting of the page, and be
  shown that way.
- **FR-004**: A page MUST be movable to another workspace the person may write
  in, after being told what changes for who can see it.

**History**

- **FR-005**: Every version MUST be openable, those from before the conversion
  too, and restoring MUST be undoable.
- **FR-006**: History MUST be a full screen that shows a version as the page
  drew it before it is restored (the core of #819). On a phone the list and the
  version are two steps. Where a version has an embedded database, it MUST say
  that a version does not hold the database's content.
- **FR-006a**: Not here, and left open on #819: what changed between two versions,
  marking a version to keep, restoring a part of one.

**Sharing**

- **FR-007**: Link, expiry, password, new link and stop MUST follow the rules of
  `wiki/sharing.md`. A live link MUST NOT be replaced without asking.
- **FR-008**: The public page itself stays as it is; it MUST show pages written
  in the new editor in full.

**Templates**

- **FR-009**: Save as template, the sidebar's Templates, the gallery and a
  database's own templates MUST follow `wiki/templates.md`.
- **FR-010**: Trashing a template MUST offer Undo, as elsewhere in the new
  frontend.

**Import, export and files**

- **FR-011**: Import MUST follow `wiki/import-export.md`, where it lands included.
- **FR-012**: Export and print MUST give the same files as today.
- **FR-013**: The PDF viewer and the list of files below a page MUST follow
  `wiki/files.md`. The list for a whole workspace opens from the workspace's
  settings (group 5) and uses the same screen.

**All**

- **FR-014**: Every part MUST work in light and dark, by keyboard, by touch at
  390 px with targets of at least 44 × 44 px, and in German, Spanish and Dutch.
- **FR-015**: A new piece of interface MUST be a component of the design system
  before a screen uses it. The icon picker that exists is used for pages too.
- **FR-016**: Nothing of this may load before it is opened, the head excepted.
- **FR-017**: The structure panel MUST show the pages above and below a page, its
  files and what links to it, and share its place with the comments: opening one
  closes the other. The links MUST also stand at the page's foot while the panel
  is closed.
- **FR-017a**: The raw trail MUST stand at the foot of a page and a row's page,
  and take a new note from who may write (`wiki/comments-and-notes.md`).
- **FR-018**: Not in this spec: the Library with its graph (a small spec of its
  own); ready-made workspaces, whole-workspace import and
  export, the calendar feed, the workspace's picture (group 5); agents importing
  files (#8); a default template for a database; keyboard hints of the comments
  (#741).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: On the wiki's sample instance, every page shows the same title,
  icon, cover, description and tags in both frontends, and a change made in one
  shows in the other.
- **SC-002**: Every entry of today's page menu and template menus is in the new
  frontend or named in FR-018.
- **SC-003**: A person gets back the text of ten minutes ago in at most four
  actions from the page.
- **SC-004**: Every action in the stories can be done by keyboard alone, and at
  390 px by touch.
- **SC-005**: The first load stays within its size limit, and opening a page
  does not become measurably slower.
- **SC-006**: Nobody using the current frontend notices a change, and an agent's
  existing calls answer as before.

## Assumptions

- "As today" means as the wiki describes.
- Order: the head and menu, history, sharing, templates, import and export,
  files, the structure panel and trail. Each is a pull request or two.
- Only history is a new layout, so only history has a mockup.
- Moving a page to another workspace is in: spec 034 put it in this group, a
  later code comment in group 5. It is a page's action, so it belongs here.
- History keeps its limits: at most one version every two minutes, the newest
  50. Changing them touches the current version and is not asked here.
- Sharing changes nothing about permissions, but its pull request gets a
  security review.
- The wiki waits for the switch (#1214); this spec adds its lines to #1215.

## Clarifications

### Session 2026-12-31

- Q1: What does history show before a restore? → B, a full screen with the
  versions and the page as it was (#819's core). Turned down: A, today's list
  with Restore, which restores unseen; C, B plus what changed and marked
  versions, more work that can come later.
- Q2: The three screens no group has? → A, the structure panel and the raw trail
  here, the Library with its graph in a small spec of its own. Turned down: B,
  all three here; C, none here.
- Q3, asked with a mockup of six choices for the page's head, menu and panels →
  not a question: the owner expects it built as it was before. This became
  FR-000, and an import's place and the gallery's entrance, which the draft had
  changed, went back to today's.
