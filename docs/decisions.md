# Decisions

Decisions about how this fork is built and worked on, with the reasoning and the
options turned down. A decision explained only in a chat is lost when the chat is.
Newest first. A decision that changes gets a new entry pointing at the old one;
entries are not edited away.

---

## 2027-01-01 — A version keeps whether a person or an agent wrote it

Issue #1699, spec 037 slice 4. The list over MCP read it from the activity log,
which has no entry for a save from the editor. It took the author's next entry,
so text typed in the morning was listed as their agent's of the afternoon.

- **The code that writes a version records it** (`author_kind`, upgrade step 9).
  A write with an API token counts as an agent's, as in the activity log.
- Versions from before the upgrade are marked as an agent's only where the log
  shows its write within ten seconds. The others read *unknown* over MCP and "by Ann or an
  agent" on the screen, rather than naming a person who may not have typed it.
- **Turned down**: a shorter window on the log. A script's save over REST is not
  logged at all, and an agent at work beside a person falls inside any window.

## 2027-01-01 — Only a page's owner and the workspace admins make it private

Issue #1693. Any member could make a colleague's page private. A private page is
open to its owner and the admins only, so the member lost it on the spot, could
not undo it, and the owner was not told.

- **Those a private page stays open to are those who may make it private**, over
  REST and MCP through one function. The button is not offered to others.
- An agent that moves a page and makes it private in one call is judged by the
  workspace the page goes to, before the move.
- Making a page visible again needed no rule: who cannot see it cannot change it.
- **Turned down**: a warning first. It would leave a button whose only effect, for
  that person, is to lose the page.

## 2026-12-31 — A page may open about 25 ms slower for its head

Spec 037, slice 2 (T008). SC-005 says opening a page does not become measurably
slower, and a missed figure stops the merge.

- **Measured**, medians of three runs, before and after in turns on one machine:
  a document 319 to 340 ms before, 350 to 364 after; a database 297 to 316
  before, 302 to 345 after. One version against itself differs by 2 to 6 ms.
- **Two causes were removed**: the Lucide icons were fetched for a page whose
  icon is a picture, and the pickers loaded beside the text. They load now when
  one is drawn, and when the browser is idle.
- **The rest is accepted by the owner.** It has no single cause: the page draws
  a path, a title field, a row of buttons and tags that it did not have.
  Turned down: looking for more speed before the merge.
- The next slices measure against the figures after this one, not before it.

## 2026-12-30 — A form says what is wrong, and a public link is never replaced unasked

Built for spec 036, slice 9 (T046 to T051), the last kind of view.

- **The page behind a public link is a part of its own.** `main.tsx` looks at the
  address before it asks who somebody is, and loads either the form or the app.
  A visitor makes three kinds of request, all the form's own. The app is
  therefore loaded beside the question who this is, not in one file with it.
- **Copy link asks before it replaces.** The server keeps only a hash of the
  link, so an earlier one cannot be shown again. `web/` made a new one without a
  word, and the old one stopped working for everybody who had it. A link made on
  this screen is known until it is closed, and is copied as it is.
- **Whether it is shared is asked again before sharing.** A colleague may have
  shared it meanwhile, and theirs would end. Not being able to ask is said, and
  not taken for "no".
- **Submit can always be pressed.** Without a title it says so and goes to the
  field; `web/` had a grey button that did not say why. Half a number or half a
  date is refused too: the browser reads it as empty, and the answer would be
  gone without a word.
- **What is typed is kept above the form**, so a failed send, another tab or a
  turned phone loses nothing. Not kept after the page is closed: a visitor's
  device may be shared.
- **One of a list is the device's own list**, on a phone and wide. Turned down:
  the panel used in a table's cell, which searches and makes options, neither of
  which a form offers.
- **A form is not offered in a document**, as in `web/`: its link and its
  answers are the database's.
- **The whole of spec 036, on the wiki's sample instance**: the same rows, order,
  groups and numbers in both frontends. The new calendar also shows the rows of
  the days it borrows from the months beside it, which `web/` leaves grey. With
  5,000 rows a list, a board and a gallery showed their first rows in 296 to
  966 ms (five openings each, a cloud session's machine).

## 2026-12-30 — A chart keeps its library, and every part of it is a button too

Built for spec 036, slice 8 (T041 to T045).

- **Chart.js draws it, as in `web/`**, with the layout, the colours and the
  picture-saving of `web/` imported, not written again: a stored chart shows the
  same groups, values and order in both. It comes only with a view that is a
  chart, in a file of its own.
- **Each part is a button with its name and value**: the legend, one Tab stop,
  the arrow keys going through it. A canvas gives a keyboard and a screen reader
  nothing. A hidden legend shows itself while the focus is in it.
- **"Show as table" stands beside the caption**, for everyone who sees the
  chart. In `web/` it was the last line of the settings, which a reader does not
  have.
- **Which groups show is a step of its own in the settings**, with a search
  field, as elsewhere for properties. Turned down: a switch for each under the
  other settings, a long list with a year of weeks.
- **The rows behind a part follow the part**: another order changes what Other
  holds and the list goes along; a part that is hidden closes its list. Rows of
  one part never stand under another's name while the next are on their way.
- **A long name gives way, its value never does**, in the legend and beside a
  donut; along an axis a name is cut after 24 characters, where `web/` lets its
  beginning run off the picture.
- **Months are written with the whole year** ("Dec 2024"): "Dec 24" is also a
  day.

---

## 2026-12-30 — A timeline's bar is the pointer's, and its name the keyboard's

Built for spec 036, slice 7 (plan R2, R4, R5, R6); closes #822.

- **The Tab stop of a row is its name**, which stays in sight; the bar is the
  same link for the pointer alone. Turned down: the bar as the stop, as it is
  often off the screen, and a stop on each of its ends: three for every row.
  Ctrl or ⌘ with Shift and an arrow moves a bar by a day.
- **The menu has two ways to other dates**: Move to a date keeps a bar's
  length, Change start and end sets each. The second is there only where the
  view has an end date.
- **The bar itself goes along, a whole day at a time**, with its days written
  beside it. No copy under the pointer, as a card has: a bar moves along one
  line, and what matters is where it lands.
- **An end is never dragged past the other**, and typed there it is refused. A
  row that already has its end before its start is one day, on its start.
- **Both dates of a moved bar go in one request**, so its history has one entry
  and a refusal takes back both.
- **The scale is the view's** (R4), chosen with Day, Week and Month. Without one
  it is what suits the rows: up to two weeks by day, up to half a year by week,
  else by month. Who may not change the view changes it until they leave. The
  arrow keys pass a scale by without choosing it, as choosing saves.
- **Today is always on it**, and it opens there.
- **A new row is made on the last line**, whose button stands at a day and goes
  along with the pointer or the arrow keys. Turned down: a + on every empty
  place, which every row would have.
- **A row without a start is listed, not drawn**, also when it has an end. In
  `web/` it was nowhere.
- **A timeline in a document shows every row**, as a calendar does.

Measured on 5,000 rows over ten years, on the machine of a cloud session, two
runs of five openings each: first rows after 172 to 284 ms on a timeline, 121 to
257 ms on a calendar (SC-002 asks 1 second). A bar or row that is dragged keeps every frame
(95th percentile 16.8 ms).

## 2026-12-29 — A calendar moves a row by days, and its time stays

Built for spec 036, slice 6 (plan R2, R5, R6, R9).

- **A date moves by whole days, on UTC's calendar.** The time stored behind it
  is kept as it was written, so the night the clocks change neither loses nor
  doubles a day. The rules are in `web/src/monthDays.ts`, with a check. `web/`'s
  own calendar does not use them: it goes at the switch.
- **What a drag does, the row's menu does too**: Move to a date. By keyboard
  Ctrl or ⌘ with Shift and an arrow, a day or a week; the month follows a row
  that leaves it.
- **A day shows three rows, or two and the number of the rest**, which opens
  them all. Turned down: days that grow with their rows, as in `web/`: one full
  day pushes the rest of the month off the screen.
- **A row without a date, or with one no calendar has** (31 February), is
  counted and listed. In `web/` it was nowhere.
- **A view becomes a calendar only with a date property.** Without one it asks
  to add one first, instead of an empty view that says what is missing.
- **On a phone the days carry marks** and the chosen day's rows stand below, as
  a name does not fit in a seventh of 390 pixels.
- **A calendar in a document shows every row of its month**, as a board does.
- **Changing a date in the table keeps its time too** (#1624): the field shows
  the day only, and saved only that.

## 2026-12-28 — A card on the new board is read, not edited

Built for spec 036, slice 3 (plan R1, R2).

- **Nothing on a card changes in place.** All of it is the link to its row, so a
  select is changed on the row, by a drag or with Move to. `web/` has editors on
  its cards; there a press meant for the card often landed in one.
- **A drop replaces the value**, also in a column of a multi-select or a
  relation: the card leaves the other columns it stood in. That is `web/`'s rule,
  kept so that both write the same while they exist side by side.
- **A status' "No …" column has no +.** The server gives every new row the first
  status, so the card would appear in another column than the one pressed.
- **A board in a document shows every card.** A table there shows its first 25
  rows; on a board that limit would empty the last columns without a word.
- **A new database opens on its board**, its first view. The preselected table
  was there only while the board could not be drawn.
- **5,000 rows, measured** (headless, production build): the first cards in
  0.28 to 0.87 s, a drag at 17 ms a frame and 23 ms at worst, with a column of
  500 and with forty columns.

## 2026-12-28 — A finger holds a card before it drags it

Built for spec 036, slice 2 (plan R5, R10).

- **One gesture for the mouse and a finger** (`web-next/src/ui/tableDrag.ts`). A
  finger drags only where the caller asks for it, after `web/`'s 320 ms; one
  that moves sooner scrolls. Tables do not ask, and stay as they were.
- **The card under the pointer is placed by Base UI**, from a point that moves,
  and a column's width is a table column's `width`. Both are numbers no class
  can hold. Turned down: more exceptions to the rule that nothing sets `style`,
  and tokens of their own, which make `web/`'s wiki pictures stale.
- **It is not tilted as the mockup has it**: an angle is a literal, for which
  there is no token.
- **Between lanes the landing place is a line**, elsewhere an empty card, as in
  `web/`: an empty card pushes the lanes below away from under the pointer.
- **A card in several columns is not moved to one it stands in**, by the pointer
  or by keyboard: it would only lose the column it came from.

## 2026-12-28 — The order of a view's groups is the view's own

Built for spec 036, slice 1 (plan R3, R4).

- **`groupOrder` on the view**, one key for a board's columns and a table's or
  list's groups, so a board that becomes a table keeps it. Turned down: ordering
  the property's options, which changes every view of the database.
- **The server clears it, and a board's hidden columns, when the view is grouped
  by another property**, and does not leave that to the interface: `web/` knows
  neither and sends them back with the new grouping.
  A document's own views never pass that check, because the browser writes
  them, so there both interfaces forget them too (`FORGET_GROUPS`,
  `web/src/rowGroups.ts`).
- **A key whose option is gone stays stored, unread, until the order is set
  again.** Turned down: dropping it at any save, which puts a change of order
  nobody made in the activity log.
- **An agent that passes an option's name is refused; the interface's save drops
  a key that names nothing.** An agent would otherwise hear that it worked.
- **A timeline's scale is one of three names, on the view.** Not in the activity
  log, like a column's width.

## 2026-12-28 — A database in a document is the database's own table

Built for spec 035, slice 9 (plan R6).

- **One table, two places.** The page and the document draw the same thing
  (`useDatabaseTable.tsx`); only where the views are kept differs. Turned down: a
  smaller table for documents, which is what stood there and fell behind.
- **Changing the properties from a document asks first**, once for as long as
  the panel is open: it changes every view of the database, and nothing around
  the table says so. A question that has to be asked anyway (deleting) carries
  the sentence instead of a second question. An option typed as a new value in
  a cell is not asked about, as in `web/`.
- **A new view can start from a copy of one of the database's**, or as an empty
  table. Only tables are offered until the other kinds are drawn. Such views
  have no lock: whoever may write the document may change them.
- **Quiet until used.** The toolbar shows under the pointer, with the focus
  inside and on touch. "Filtered" and "Sorted" stay, so that rows left out are
  not a surprise. The filter bar is closed at first.
- **The text's selection ends when the focus comes into the table.** The browser
  cuts and pastes at the selection, not at the focus: Mod+X on a cell cut the
  text that was still selected. Turned down: refusing cut and paste there, which
  has to foresee every way in.
- **The server does not look for a document's view before it keeps a person's
  own filter for it** (#1563). The text is stored a few seconds after it is
  written, so a new view would be refused. What is kept is the person's own and
  capped, and goes once the document no longer has the view.

## 2026-12-28 — The code graph is asked before an edit, and a hook checks it

**Decision** (owner: "Yes, build that check first"): in a session with a graph, a
code file is not changed before the graph was asked about it in that session
(`.claude/hooks/graph-first.mjs`, #1561). The rule stood in three places and was
not kept: building spec 035's slice 8, a session asked the graph about once in
its busiest hour and opened source files 66 times. The one check there was, a
CodeGraph section in the pull request, can be filled in afterwards.

- **Edit and Write are refused; a shell command's changes are found after it.**
  No pattern foretells what a script writes, and git says exactly what it wrote.
  Until the graph was asked, `git commit` and finishing are refused.
- **What counts as asking:** a query that names the file, or an answer that shows
  it. An answer nobody saw (`>/dev/null`) does not count.
- **It starts over when the conversation is compacted**: the answers are gone.
- **Let through:** machines without a graph, files the index does not know, and
  a new file once the graph was asked anything.
- **Turned down:** checking reads and text searches as well. Reading the source
  after asking is what the rule wants, text search is right for strings, and a
  refusal there would mostly hit work that is in order.
- **What it cannot do:** see whether the answer was used.

## 2026-12-27 — Views, columns and rows are changed where they stand

Built for spec 035, slice 8, from a mockup the owner approved.

- **A view's settings are on its tab.** A second press on the open tab, a right
  click or Shift+F10 opens them; a phone has them under its one view button.
  Turned down: a separate View button in the toolbar, as `web/` has, a fifth
  button beside filter, sort, group and Properties.
- **+ makes a table at once**, with its name open to type, until a second type
  of view can be drawn. Turned down: a menu of layouts with one entry.
- **A row is dragged by its name**, without a handle before it. The handle took
  room beside the checkbox on every row. By keyboard Ctrl/⌘+Shift+↑ and ↓, as
  a block moves in the editor; never by touch, where the row's menu moves it.
- **A sub-item moves among the sub-items of its row only**: its place is the
  order of the relation's values. Turned down: dropping it under another row,
  which would change two rows' values with one drag.
- **Rows that only hang under each other are drawn once**, from the first of
  them. `web/` draws none of a loop's rows, so they seem lost.
- **Move to trash asks nothing and offers Undo.** Turned down: a question
  before something that can be undone. Removing a view does ask: it goes for
  everyone and cannot be brought back.
- **Corrected:** the entry below says boards come in slice 8. They come later,
  with the other layouts; new databases open on their Table view until then.

## 2026-12-27 — Changing a database's properties: one panel, saved as you go

Built for spec 035, slice 7, on `web/`'s rules (`propertyRules.ts`,
`statusRules.ts`). The owner approved the mockup and the second point below.

- **One panel in steps** (all properties, one property, one option) opens from
  the toolbar, a heading, a row's page and the + after the headings. Turned
  down: a dialog per property, as `web/` has, which hides the table it changes.
- **A database made in the new frontend opens on its Table view** until boards
  are built (slice 8). Its first view is still the board, so nothing changes in
  the current frontend. Turned down: making new databases without a board.
- **No Save button.** Each change is saved as it is made. A name, an option, a
  setting and the order show at once and go back when they are refused; adding,
  deleting and changing a type wait for the server.
- **+ New property asks for the type first**, then opens the property with its
  name selected. Its id is one never used before: rows keep a deleted
  property's values, and ids made from "Number" would have shown the old
  figures in the next Number. Turned down: clearing the rows on deletion.
- **Changing a type asks only when values would stop showing** and some row has
  one. The values stay stored, and the question says so. Turned down: always
  asking, which teaches people to press through it.
- **Eight colours, without brown**: a stored brown is drawn as orange, so the
  list would offer one colour twice.
- **Calculate moved into the heading's menu** beside the property's actions;
  the figures at the foot open it directly, as before.

## 2026-12-26 — Groups and totals: what stays put, and what is left out

Built for spec 035, slice 6, on `web/`'s rules (`rowGroups.ts`, `viewCalcs.ts`).

- **A row stays in its groups while its value is being picked** and moves when
  the editor closes. Turned down: moving at once, which takes the open list
  from under the pointer after the first of several values.
- **+ New is not offered in a group of days, months or status groups, nor
  under "No {status}"**: `groupDropPatch` cannot write the first ones (FR-015),
  and the server gives a new row its first status, so a row without one would
  appear elsewhere.
- **+ New group stays while the views are locked**: it adds an option to the
  property, which the lock does not cover, as in a cell's own list.
- **A group is drawn once it comes near the screen, header and all**, and stays
  drawn from then on. Drawing only its rows late was not enough: a formula can
  make a thousand groups, each with a header and a line of figures. Turned
  down: taking a passed group away again, which would need one element around
  the several parts a group has in a table.
- **A figure is worded as its menu names it** ("Minimum 2.5", before "Lowest").
- **The totals of a phone are one button for every column**, which first asks
  which. Where every column is set to none the line goes, and a Calculate
  button stays, or there would be no way back without a computer.

## 2026-12-24 — The filter bar: what a chip is, and what Save for everyone does with an empty one

Built for spec 035, slice 5, over the state spec 013 stores.

- **A quick filter's chip holds one pick**, or one whole group of a status, as
  in `web/`: it is the same stored `quickPicks`, which the current frontend
  reads as one value. Its panel clears the pick; taking the quick filter off
  the view belongs to the view's settings (slice 8). Turned down: several
  picks, which `web/` would show wrongly until the switch. Whoever wants
  several adds a filter with + Filter.
- **Save for everyone turns a chip without a value into a quick filter**, where
  its type may be one and the view has fewer than eight. One that cannot stays
  the person's own, and a message names it. Turned down: storing it on the
  view as a filter that does nothing, and dropping it without a word.
- **A person's own pick is saved with it**, as `web/` does: everyone gets what
  the person sees.
- **The bar shows itself while there is something on it**, until somebody
  hides or shows it with the toolbar's button; that is kept per view in the
  browser (`nigari-filter-bar`), not on the account, so a phone and a desktop
  can differ. Once shown it stays for the visit: removing the last filter does
  not take the bar from under the pointer.
- **While a changed filter loads, the old rows stay.** Turned down: "Loading…"
  at every option ticked, which made the table jump.
- **A condition the bar does not offer is kept as stored** (an agent may set
  one) and can only be removed there.

## 2026-12-24 — A row beside its table: every row a step back, 520 px, one tree at every width

Built for spec 035, slice 4.

- **Each row opened in the panel is its own step in the history.** Back goes
  through the rows and then closes, as the spec's independent test asks;
  closing goes back over all of them at once, so the next Back leaves the
  database. Turned down: `web/`'s way, which replaces the row and forgets
  the one before. The address is the same as in `web/`.
- **The panel is 520 px wide**, the width of a dialog. `web/` takes 38% of the
  window, which no token holds; the mockup drew 500 px. A token of its own
  would change `tokens.css`, and every wiki screenshot is held to that.
- **A click with Ctrl, ⌘, Shift or Alt is the browser's**, so it opens a
  browser tab or window. Turned down: catching it for the app's own tabs.
- **A row's messages are said once, where the change was made.** While a row is
  open in the panel, what is refused or not yet sent there is said there and
  not above the table as well.
- **Neither Base UI's dialog nor `ui/SidePanel` for the panel.** The first
  closes on a press in the text toolbar, which is drawn elsewhere on the page;
  the second takes no focus.
- **The shell draws one tree at every width.** It had one for the drawer and
  one for the sidebar, and a window crossing 900 px drew the open page anew.
- **Adding a property from a row's page is not here yet**: the mockup shows the
  button, and it comes with the property menu.

## 2026-12-23 — The database screen of the new frontend: what is typed is kept, a date by key, one flat table

Built for spec 035, slice 3.

- **What a person typed outlives the screen it was typed on.** A value is
  shown at once and sent; one that did not get through is kept outside the
  screen (`database/unsent.ts`), said as "Not saved", and sent again every
  five seconds and when the connection is back, also after going to another
  page and back. Signing out drops it: it is never sent as somebody else.
  Turned down: keeping it across a reload, which needs a store of its own;
  the browser asks before it closes such a tab instead.
- **What takes a while is added to the value as it is by then.** An upload or
  a new option ends after its cell may be gone, or its value changed
  (`amend`): the value is read again first. Writing the one the cell was
  drawn with brought a removed file back.
- **A date's calendar opens for a mouse or a finger, not for a key.** Chrome's
  calendar takes the keys while it is open: a date typed there is lost and
  Enter saves today. `web/` still opens it both ways.
- **Grouping and sub-items are drawn flat until their slices** (6 and 8). The
  settings stay in the view. Turned down: hiding such views, which would hide
  their rows too.
- **A phone gets stacked rows up to 640 px, whatever points at it.** Wider,
  the table: a tablet has room for it.
- **Rules both frontends need moved to modules without interface**
  (`optionRules.ts`, `statusRules.ts`, `columnOrder.ts`). The one exception is
  whether a filter is finished, which is copied into `database/viewQuery.ts`:
  it lives in `CollectionView.tsx`, and twelve wiki screenshots are held to
  that file. `next-database-parity.mjs` compares the two on ten views.

## 2026-12-23 — Table pieces of the new frontend: blocks that stay, sizes as attributes, no brown

Built for spec 035, slice 2.

- **A row keeps its block.** Above 200 rows a table draws only the blocks of
  rows near the screen (plan R4). Cutting blocks by count alone moved a row to
  another block whenever one was added above it, which draws it anew: the
  focus and any editor open in it were lost. Rows that did not move keep their
  block instead; new and moved rows join one beside them.
- **A column's width and the height of rows left out are HTML attributes**
  (`<col width>`, `<td height>`), a bar's fill is an SVG one. They are data,
  so no token can hold them, and `check-ui.mjs` refuses styles. Turned down:
  another exception in that check.
- **An option stored as brown is drawn orange.** The new design system has
  nine hues and no brown; the stored colour is unchanged. Turned down for now:
  a brown token, which would also make every wiki screenshot stale.

## 2026-12-22 — The look is checked in layers: tokens, components, then screens

The owner asked why an audit measured contrast on 38 screens when the token
build already checks each colour pair, and whether components should be
checked rather than screens. They should. Spec 034's audits bear it out: the
trash that cut off when a page was deleted (#1474) and a field's faint border
(#1270) belong to a component and a token; only the missing landmarks came
from how a screen was put together.

- **Tokens:** contrast, in `build-tokens.mjs`. What it lacks is added there.
- **Components:** the catalogue, now also at 390 px, where nothing may be
  wider than the screen and the search box's touch form is held to 44 px. Its
  first run found #1475.
- **Screens:** one short audit a feature, for what only a whole screen shows.

The catalogue is drawn only when a change can alter it (owner, same day):
`catalog-touched.mjs` reads what each one loads from its imports, and packages
and tokens count, as they change components no file of ours names. Turned
down: only when a component is added (a changed token breaks old ones); a
list of folders in the workflow (web-next's components use some files of
`web/src/`, and such a list goes stale unseen); dropping screen audits (the
landmarks would have been missed).

## 2026-12-22 — axe's two findings on Base UI's popovers are accepted (#1470)

axe reports two things on every menu in `web-next/` that opens as a popover:
Base UI's focus guards are `aria-hidden` yet focusable (`aria-hidden-focus`),
and the popup is mounted at the end of `<body>`, outside any landmark
(`region`). The owner accepted both (2026-12-22). The guards are Floating
UI's standard way of keeping Tab inside the popup: zero-size spans that send
focus straight back in, so a screen reader never rests on them. A popup
outside the landmarks is where a layer above the page goes in every
portal-based library; it is reached by focus, not by landmark navigation.
Turned down: patching Base UI's guards (lost at each upgrade), rendering
popovers inside the landmark they open from (clipped by its overflow), and
hand-written menus instead of Base UI (its focus handling is the hard part).
A later audit that opens a menu will see both: they are known, not new.

---

## 2026-12-15 — The editor on Plate: the stored shape, the conversion and the editor's parts (spec 033)

Spec 033 moved the editor to Plate in `web-next/`, behind `NIGARI_NEXT=1`, on
an instance converted by `nigari convert-blocks`. Its decisions, from
`specs/033-plate-editor/spec.md` (Q1–Q3, the owner's, 2026-12-08) and
`research.md` (R1–R10), with the options turned down:

- **The new shape is marked, not guessed** (R1). A converted body is
  `{"format":"plate","blocks":[…]}`; a BlockNote body stays a JSON array, and
  the server tells them apart by the first byte. Turned down: guessing from
  the blocks (an empty or paragraph-only page looks the same in both), and a
  `pages.format` column (a second place that can disagree with the body, and
  revisions would need one too).
- **One reader for both shapes** (R2). Every server reader goes through
  `readBody`, which gives the blocks the readers already work on; a corpus in
  both shapes holds every reader's output equal. Turned down: teaching each
  reader both shapes (the mapping written seven times), and turning Plate
  back into BlockNote text per read (BlockNote stays the server's model).
- **A converted page is written in its own shape** (Q1, R3). Writers make
  blocks as before and the converter turns them into the new shape; blocks a
  write does not touch are kept byte for byte, so Turn into's kept fields
  survive an agent's edit. Turned down: always writing BlockNote's shape and
  converting in the editor (a page would flip between shapes), and a second
  Markdown-to-Plate writer in Go (two paths that drift).
- **One run converts the whole instance, with a report** (Q2, R4): a command
  on a stopped instance, a transaction per page, the live document reset and
  the generation moved, `block_format = plate` set; run again it converts
  only what is left. The current frontend refuses a converted instance and
  the new one an unconverted one. Revisions are not rewritten; they are read
  through `readBody`. Turned down: converting each page when it is first
  opened (mixed shapes, a report of only the opened pages), an upgrade step
  (it would convert the real instance before the switch, #1214), converting
  in the browser, and converting at start behind `NIGARI_NEXT=1` (a frontend
  setting would rewrite data).
- **Only what was saved is converted** (Q3, R5). The run does not read the
  old live documents; it lists every page that had one. The new version runs
  on its own copy and the real data is migrated once at the switch ("Make it
  easy on yourself"). Turned down: a Yjs reader in Go (turned down
  2026-12-05) and a browser step in the run (against one binary).
- **Collaboration keeps nigari's socket** (R6): the provider moves to
  `web-next/` unchanged and is handed to Plate as a custom provider. Turned
  down: Plate's ready-made providers (a second server, or peer to peer).
- **Turn into keeps every field on the element** (R7) and changes only
  `type`; a field another type reads under another name is mapped in one
  table the editor and the converter share; a Turn into that would lose
  content is not offered. Turned down: hidden fields under a separate key
  (two places for one value).
- **Outside writes: spec 030's applier ported, not redesigned** (R8).
- **A minimal page screen** (R9): a list, then a page with title, icon,
  editor and comments; new `ui/` components follow spec 032, and the
  structural ones went to the owner as mockups first.
- **The editor is a lazy chunk** (R10), under its own cap
  (`nextEditorGzip`), the main chunk under `nextBundleGzip`.

The trial on the owner's data (slice 7, #1396) converted 254 pages and 3,569
blocks with no difference in their Markdown, after one fix: an empty
`content` on a database embed had kept 74 embeds whole.

---

## 2026-12-15 — A nested bullet keeps one shape at every depth in the new editor (#1395)

In web-next a nested list item now moves in with its bullet: the bullet
followed the text one gutter (24 px) a level. Whether the bullet also changes
shape per level, as web/ does (disc, circle, square), was put to the owner.
Decided (owner, 2026-12-15: "No change based on depth"): **one shape, the disc,
at every depth**; the level is shown by the indent alone.

Turned down: the three shapes of web/. web-next's classes name tokens and
take no inline style, and a bullet shape is a CSS keyword, not a dimension or
colour the token build knows, so it would have needed a new kind of token in
`build-tokens.mjs` for a difference the indent already shows.

---

## 2026-12-14 — The new editor's drag, handle and columns: web/'s decisions, made again for Plate (spec 033 T060–T062)

The 2026-12-05 entry said the decisions about BlockNote's dragging, handle
and columns would be made again. Each, by its entry:

- **One decision for the line and the drop** (2026-11-21, `dropTarget.ts`):
  **kept, the same module.** web-next imports web/'s pure `dropTarget.ts`,
  `columnWidths.ts`, `sidewaysDwell.ts` and `dragScroll.ts` as they are
  (`blockDrop.ts` reads the page into its terms; `Columns.tsx` already
  imported the widths). Two readings for this editor's shape: a column's
  blocks are siblings (BlockNote nested them under the first, the "head"),
  and a list is a paragraph with a `listStyleType`, given web/'s list type
  so no layout is made beside one. Turned down: a copy in web-next (two to
  keep in step until web/ goes).
- **A drop commits the line it showed** (2026-11-23, #820): **kept.** Decided
  at the drop only when no dragover came first.
- **The line is nigari's, 2px, the focus colour** (2026-11-20, 2026-11-21):
  **kept**, as `ui/DropLine`, drawn inside the target block's wrapper or a
  `Column`, so it needs no coordinates and no `style`. Changed: a new column's
  line stands at the column's edge; web/ grew an empty grid track in 150 ms
  and drew the line in it (`openingCentre`). The grid tracks are ColumnRow's
  one style, and an opening would animate them for a drop that may not come.
- **The drop is taken over from the editor** (2026-11-21, capture listener):
  **changed** to Plate's own handlers (`BlockHandlePlugin`), which run before
  Slate's and stop them; the grip's dragstart stops Slate putting the
  selected text in the drag. Only the editor a drag started in takes it,
  as in web/. **Dropped:** a copy with Alt or Ctrl (Duplicate does it, and
  the menu says so).
- **Sideways: a new column up to four, two blocks side by side, not under
  480 px, not beside a list item, the left margin reorders** (2026-11-21):
  **kept**, by the same `dropTarget`.
- **A sideways drop waits for a 0.4 s rest** (2026-11-24): **kept**
  (`sidewaysDwell`), with a timer for browsers that repeat dragover slowly.
- **Widths, an emptied column closes, one column unwraps, all or nothing**
  (2026-11-21): **kept.** The emptied columns close first, then the drop
  lands, as web/'s `columnMoves.ts` does: a column moved to its layout's
  other edge keeps 50/50, and a drop next to a layout the drag unwrapped
  lands next to the blocks that took its place. A target that is gone by
  the drop changes nothing.
- **The page scrolls while a block is held at its edge, on a frame loop**
  (2026-11-24): **kept** (`dragScroll`).
- **The handle holds still while the pointer is on it** (2026-11-20,
  `sideMenuHold.ts`) and **BlockNote's plugin views are corrected** (2026-11-23,
  #825/#826): **dropped.** Each block draws its own handle in a wrapper
  (T060); nothing follows the pointer, so there is nothing to hold or correct.
- **Handle size B, muted icons** (2026-11-20): **changed** to `ui/Button`
  size xs, low emphasis: the design system's, measured in T065's audit.
- **The column gap belongs to the width divider** (2026-11-24): **kept.** A
  block in a later column puts its handle one divider further left, and keeps
  it 0.3 s after the pointer leaves, so the pointer crosses the divider to it
  (web/ held BlockNote's side menu for that). Measured: the gap's middle hits
  "Column width"; the grip is reached across it.
- **The block an open menu acts on is tinted; ⌘/ opens it** (2026-11-24):
  **kept** (T060, T061): the accent tint of mockup C3 (`bg-accent-soft`).
  **Dropped:** the thin ring for a block chosen with the keys (#943): it
  was for ProseMirror's node selection, which only the keys made; here the
  keys select text, and the browser draws that selection.
- **The column layouts are a "Column layout" submenu and / entries**
  (2026-11-21): **not in the new editor's menu**: the approved menu (C2)
  has no layout item, and the divider sets widths (T051). A layout preset
  can come back as its own task if it is missed.
- **#810, slow in Safari** (2026-11-20): **not carried**: it was not
  reproduced, and this drag is new code. The browser tests run in Chromium
  only, here too.
- A dragged block is **dimmed in place** while the browser draws its copy
  under the pointer (mockup C4): a new token, `editor.dragged.opacity` (0.4).

---

## 2026-12-14 — Several blocks selected are the text selection, read per block (spec 033 T061)

- **A selection that reaches into more than one block selects every block it
  touches** (`selection.ts`): they are tinted (mockup C3), and the block
  menu, ⌘D, ⌘⇧↑/↓ and a drag by a selected block's grip act on all of them.
  Dragging across, Shift with the arrows and Shift-click make one already,
  and the browser, Slate and the collaboration keep it through remote edits
  and undo. A range that only touches a block's edge does not take it: a
  triple-click ends at the next block's start.
- **Turned down: a second selection of whole blocks** (Notion's model, where
  a text selection turns into a block selection at a block's edge). It needs
  its own arrow and Shift-arrow keys, its own copy, cut and paste, and its own
  repair when a collaborator deletes a selected block, for the same result in
  the menu.

---

## 2026-12-10 — The new editor's block menu: one list, no Colour, four groups (spec 033 T058–T059)

The owner approved the slice 4 mockups ("Ok", the private Design canvas
"Block menu mockup (spec 033 slice 4)", C1–C5 in the plan). The block's
actions are listed once, in `web-next/src/actions/block.ts`, and the menu
for one block and the menu for several are both drawn from it; Copy link
and Comment are marked as for one block alone and leave the second menu.
web/'s block menu had a Colour item; the spec did not carry it, and the
owner left it out (C2). The mockup drew Turn into, Duplicate, Copy link and
Comment as one group: four related actions, which the Content actions rule
(`surfaces.md`: more than 3 earn a submenu) does not allow, so they are two
groups behind a separator. Turned down: a submenu for the four (it would
hide Duplicate, the most used, one level down) and one menu with items
greyed out for several blocks (a person reads a greyed item as "not now",
not "never for several"). The icons come from `web-next/src/editor/menuIcons.tsx`,
one per function; `check-editor.mjs` draws every icon and fails when two
draw the same, as web/'s `check-menu-icons.mjs` does there.

## 2026-12-10 — A second style in web-next: ui/KeyboardBar's `bottom`, the keyboard's height

The new editor's phone toolbar (owner's C3: above the keyboard) was `sticky
bottom-0` under the text (#1357): on a page shorter than the screen it sat
mid-screen, and on iOS Safari a bar at the bottom of the layout viewport is
behind the keyboard, which shrinks only the visual viewport. Holding it
above the keyboard on iOS takes the keyboard's height at runtime, from
`window.visualViewport`; that is a measurement of the device, which no token
or class can hold. The owner allowed a second exception to check-ui's
"no style" rule (2026-12-10): `src/ui/KeyboardBar.tsx` may set `bottom`,
alone, as ColumnRow sets its grid tracks; the self-test proves another
property, or `bottom` in another file, is still refused. Turned down: the
viewport meta's `interactive-widget=resizes-content` and CSS
`env(keyboard-inset-height)` (Chrome only; iOS has neither); a CSS variable
set through a ref (check-ui refuses a variable that is not a token, and it
would get round the check instead of changing it in the open). The room
under the text is a spacer with the bar's own box, so nothing is measured
for it.

## 2026-12-09 — One style in web-next: ui/ColumnRow's grid tracks; the slice-3 blocks' other choices

`web-next/scripts/check-ui.mjs` refused `style` everywhere ("nothing needs
it yet"). A column layout's widths are stored data (`widths: "70,30"`, read
by web/ and the export), and a person can drag to any whole percent from 15
to 85: no token or class can hold every split. The owner allowed one
exception (2026-12-09): `src/ui/ColumnRow.tsx` may set `gridTemplateColumns`,
alone, as an object literal; the check's self-test proves another property,
a spread, or the same property in another file is still refused. Turned
down: CSS multi-column (`columns-2`), which makes equal columns only and
pours one text from column to column, so a block cannot stay where it was
put; widths snapped to a few steps with a class each (loses stored splits);
setting the property through a ref (gets round the check instead of
changing it in the open). A row under 480 px wide stacks its columns, with
no dividers: measured on the row, not the screen.

Other choices in slice 3 of spec 033:

- **Callouts can carry an icon and a colour** (D1, the owner asked for the
  icons and colour options in the symbol picker). The icon is stored in the
  callout's `emoji` field as `lucide:Name[:hue]`, the page icon's spelling;
  the background is `tone`, with `none` for a picked "no colour", since an
  absent tone falls back to the emoji's colour as web/ does. The Markdown
  export turns an icon callout into its tone's alert, never the reference.
- **The link card shows the address and its host** (D2): the server has no
  link-preview route, and adding one would fetch arbitrary addresses from
  the server. YouTube and Vimeo play in an iframe; anything not http(s) is
  never a link.
- **The lucide icon set and the Mermaid loader are web/'s own modules**,
  imported from web-next with the packages deduplicated, so both editors
  show the same icons and draw a diagram alike.
- **A diagram's dark turn-over is two themed tokens**
  (`diagram.screen-invert`, `diagram.screen-turn`), because a filter in a
  class is a literal; the stored picture stays light for print.
- **A page link shows the page's current title**, the stored `label` only as
  the fallback; Plate's node-id normaliser is told to leave inline links
  without a block id.
- **The database embed draws a table view and filters by choices** (D3).
  Its `local` is read and written by web/'s `embedViews.ts`, the module the
  server's shared cases check, rather than a copy. A reader's tab and filter
  stay in the browser and the chip says "only for you"; a writer's are
  written to the block. Rejected for now: web/'s personal layer for a
  writer (spec 013, filters kept as the person's own until saved for
  everyone), because its routes belong to the database screens (step 5,
  #1211); and a full filter builder (dates, text, ranges), for the same
  reason: the panel offers each choice property's options, and a condition
  of another kind is kept and counted, never dropped. Board, calendar and
  the other views say they come with those screens.
- **Three new `ui/` pieces, not one-off markup**: `Tabs` (the views),
  `DataTable` (rows; cells stay on one line and the table scrolls sideways,
  because a phone otherwise stacked a title one word per line) and
  `ChipPopover` (the filter). No font-weight token exists beyond the
  button's, so the table and tabs use none rather than adding one: a token
  change would make every wiki screenshot stale for one weight.

---

## 2026-12-08 — The outside-write planner's time is the median of five warm runs, still under 50 ms

`web/scripts/check-outside-write.mjs` timed one cold run of `planOutsideWrite`
on 3,000 blocks against 50 ms. A cold run times the JIT's warm-up as much as
the planner: on a 4-core container it failed in 2 of 5 runs on `main`
(50.7 and 64.7 ms) with the planner unchanged (#1358), and a red Stop hook
pushes an agent to weaken the check. Now one warm-up run, then the median of
five; measured 15–20 ms. The bar stays at 50 ms (owner). Turned down: a
margin above 50 ms (loosens the check), and a benchmark that only reports
(takes the gate away).

---

## 2026-12-08 — The new editor binds slate-yjs itself; the reverse start refusal stays off; a quote stays a text block

Spec 033 slice 2 (the editor in web-next/). Three choices the plan and the
tasks had made differently.

- **slate-yjs directly, not `@platejs/yjs`** (research R6 named the plugin).
  The plugin imports the Hocuspocus, WebRTC and IndexedDB clients at its top
  level to offer them as providers, so all three would ship in the editor's
  chunk for a socket nigari never opens to them (one binary, one server).
  For a custom provider it does no more than `withYjs`, `withCursors` and
  `withYHistory`, a seed and a connect: `web-next/src/editor/yjs.ts`. The
  cursor hooks of `@slate-yjs/react` are not used either: they read
  slate-react's context, which Plate 53 replaces with its own, and throw.
  `editor/cursors.tsx` is the same decoration on Plate's editor. Turned
  down: the plugin, hoping the bundler drops the providers (not measured:
  what it would keep is a guess, and the code it saves is these few lines),
  and a fork of the plugin.
- **`NIGARI_NEXT=1` on an instance not converted still starts.** T034
  moved the reverse refusal of the entry below to the editor's arrival. It
  is not built: spec 031's test (`web/tests/next-frontend.mjs`) turns the
  setting on and off on one instance with a BlockNote welcome page, and its
  sign-in and shell work on either shape. Instead the page screen refuses:
  a page still in BlockNote's shape shows a sentence naming
  `convert-blocks`, not an editor, so nothing is edited in the wrong shape
  and nothing is saved over it (the server's `body_shape_mismatch` stays
  behind that). Turned down: refusing the start and converting in the test
  first, for the reason the entry below gives (FR-006 could no longer be
  tested); and opening a BlockNote page read-only, which would need the
  conversion in the browser.
- **A quote is a text block in the editor, as it is stored.** Plate 53's
  quote is a container: its normaliser wraps the text in a paragraph, so
  every converted quote (`blockquote` holding text, BlockNote's shape)
  would change when touched, and the server's mapping back to BlockNote
  does not expect a paragraph inside. The editor's quote is a plain
  element with the same `> ` shortcut. Turned down: changing the stored
  shape to Plate's container. Converted instances already hold the text
  form, and a quote with several blocks inside has no BlockNote equivalent
  until the switch (#1214).

## 2026-12-08 — Server writes keep untouched blocks as stored; REST converts; a half-done run blocks every start

Changes three points of the entry below, after `/code-review` of slice 1.

- **A server write converts only what it wrote** (`storeEdited`). The way
  back from the new shape to BlockNote's cannot carry everything the new
  editor writes (a header cell, a column's width, a mention). An agent's
  append round-tripped the whole page and lost those. Now every top-level
  block a writer leaves as it read it keeps its stored elements. Turned
  down: making the mapping complete first. The editor's table and column
  elements are not settled until slice 3, and #1355 holds that.
- **A body in the other shape over REST is converted, not refused, unless
  it is an editor's autosave** (`?materialize=1`). MCP converts an agent's
  body, so refusing a script's was a parity gap. An old editor's autosave is
  still refused. What it typed is kept as one revision, replaced on each
  refusal, because a copy for every refusal would push the page's real history out
  of the 50 kept. That editor stops saving after the first refusal.
- **`convert-blocks` writes `converting` first and `plate` last; while it
  reads `converting`, nigari does not start with either frontend.** The entry
  below wrote the marker last: a run stopped half-way then left converted
  pages on an instance the current frontend started on, and opened as
  empty. Writing `plate` first fixed that but let server writes convert
  pages whose BlockNote live documents stayed behind. Turned down: a scan of
  every page at each start.

## 2026-12-08 — A converted instance refuses the current frontend; the reverse waits for the new editor

Spec 033 (Q2) has a converted instance refuse the current frontend, and its
task T023 also had `NIGARI_NEXT=1` refuse an instance whose pages are not
converted. Slice 1 builds the first refusal only: the current frontend would
open converted pages as empty, and its saves are refused anyway
(`body_shape_mismatch`), so starting it helps nobody. The second waits for
slice 2 (T034), when web-next first has an editor that opens pages. Before
that it would guard against nothing, and it would break spec 031's own test
(`web/tests/next-frontend.mjs`), which sets up an instance, so has a welcome
page in BlockNote's shape, and turns the setting on and off on it. Turned
down: refusing both now and changing that test to run `convert-blocks`
first. The test's third start (the setting off again) would then be refused
by the first refusal, so FR-006 of spec 031 could no longer be tested at all.

`convert-blocks` needs a stopped instance, and there was no lock to check
(`backup` takes none; `upgrade.lock` exists only while steps run). It opens
the database in SQLite's exclusive locking mode without waiting: a running
server's open connection makes its first write fail at once, and while it
runs, a starting server cannot open the file. A pid file was turned down: a
crash leaves it behind, and nigari has none today.

## 2026-12-05 — The new version is built beside the current one, on main, behind a setting

The move to shadcn, Tailwind and Plate (next entry) is months of work, and the
owner wants the current nigari left as it is until the new version is fully
working, and the build carried on the same way as nigari has been built.

So: the new frontend lives in its own folder, `web-next/`, and goes into the
same binary. The server serves it only when a setting is on (e.g.
`NIGARI_NEXT=1`), on a test instance with a copy of the data; the real
instance never turns it on. Server changes only add: the server reads both
document formats, and the routes and MCP tools keep working for the current
frontend. Every step is a spec, tasks, issues on the board and small pull
requests to main, through the gate and the reviews, as now. While both exist,
the gate, CI, the rule files and the checks cover both folders. The frontend
and the server keep sharing the test cases in `server/testdata/`.

The switch is its own small pull request at the end: the setting becomes the
default and documents are converted with a backup. Then the old `web/` is
removed, and `web-next/` is renamed to `web/` in a pull request that holds
only the move and the paths (build, CI, gate, `.claude/` rules and settings,
`AGENTS.md`, Spec Kit templates, two Go tests, `wiki/screenshots.json`,
`.gitignore`), with a search for any `web-next` left over shown in it. Old
specs and `docs/` keep their paths: they describe the past.

Rejected: a long-lived branch (issues close and the board moves only on main,
and the branch drifts from the bug fixes landing there into one large, risky
merge); a separate repository (the specs, checks, CodeGraph, board and
decision log would have to be set up again or drift apart); moving the
current frontend aside to `web-legacy/` now and building in `web/` (the same
rename, done today, on the version that is meant to stay untouched).

Known cost: two frontends to maintain for a while; a bug fixed in one may need
fixing in the other.

---

## 2026-12-05 — nigari moves towards Notion's block model: Plate, shadcn and Tailwind

Owner's decisions after research into Notion's "everything is a block" model
and the technologies that could bring nigari closer to it. The research, with
sources, and a table of the decisions with what each one changes, live in the
owner's nigari, Personal Workspace, page "nigari" → "Block model research" and
"Decisions". Nothing is built yet; each step below starts as a spec with the
owner's go.

What was found. Notion's block has an id, a type, properties, children and a
parent, and the type only decides how it is drawn: "Turn into" changes the type
and keeps every property, so it can be undone (tested in Notion: a ticked to-do
turned into a bullet and back stays ticked). nigari matches this for database
properties already (`changePropertyType` keeps the values) but not for
document blocks: BlockNote 0.51.4 drops a prop the new type does not declare
(the same test comes back unticked, ProseMirror keeps only declared
attributes), and a list cannot become a table or a database. Notion's storage
(a database row per block, 200 billion rows, sharded Postgres) is not the model
to copy; the open-source systems that fit one binary (AppFlowy, AFFiNE,
Docmost, Outline, SiYuan) all keep one CRDT document per page as the truth, a
rebuildable block table as an index, and a path by which an outside write
reaches the live document. nigari has that path since spec 030 (2026-12-04
entry): the open editor applies the change.

The decisions:

- **Outside writes keep reaching the live document through the open editor**
  (spec 030), and its block-diff applier is rebuilt for Plate as part of the
  editor switch. The server still never reads the editor's format. Rejected:
  the server building Yjs updates in Go through a pure-Go Yjs library
  (reearth/ygo or Deln0r/ygo) after a trial. It was first chosen in this
  session on the claim that every outside write still reloaded every editor;
  that claim came from a checkout older than spec 030, and once corrected the
  owner chose spec 030's way (option A), as on 2026-10-27. The Go route would
  be a second way of doing what works, tie the server to Plate's slate-yjs
  layout, and lose a concurrent edit inside a moved or retyped block (Yjs
  moves are delete plus insert). Also rejected for any server-side CRDT work:
  Loro (no editor binding), Automerge and cgo bindings (cgo), yrs through
  wazero or BlockNote in goja (untested glue), a Node sidecar or Hocuspocus
  (a second runtime breaks the one binary).
- **A `blocks` index**, built from each document and always rebuildable, so
  search, backlinks, links and agents can address one block. A new concept for
  `surfaces.md` when it is specified. modernc's SQLite has what it needs
  (`json_tree`, generated columns, FTS5; tested).
- **Conversions across levels** (list or table into a database, block into a
  page, row out to a page), after the editor runs on Plate; a conversion that
  changes a document is an outside write and goes live through the applier.
- **The editor moves from BlockNote to Plate** (platejs, MIT, on Slate). Its
  blocks are plain objects that can keep fields the type does not use, and it
  ships a block menu, block selection and drag and drop. Two requirements move
  into that switch instead of being built on BlockNote: "Turn into" keeps hidden
  data (done when the Notion test passes), and one block menu with Turn into,
  Duplicate and selecting several blocks. Spec 030's applier for outside
  writes is ported with it. Rejected: keeping BlockNote and
  building these on top (the owner preferred Plate's model and experience).
  Known cost: every stored document and its Yjs history is converted (Plate
  stores collaboration through slate-yjs, a different layout); `Editor.tsx`,
  the eight custom blocks and the BlockNote guards are rewritten; the seven Go
  files that read BlockNote JSON learn the new shape; 12 of the decisions in
  this file are about BlockNote's dragging, handle and columns and will be made
  again.
- **The whole interface moves to shadcn and Tailwind** (option C). Base UI
  stays (shadcn's default since July 2026, and spec 001's component layer
  already uses it), and the design tokens stay and feed Tailwind's theme. What
  changes is spec 001's styling rules: utility classes instead of per-component
  CSS on `var(--…)`, and class names computed in JavaScript, which FR-009
  forbids today. A new spec replaces those rules and keeps the owner's rule that
  a component owns its look (no restyling through `className` from where it is
  used). Rejected: B, Tailwind only inside the editor (two styling systems side
  by side); A, Plate's components rebuilt in today's `ui/` (smaller, but the
  owner wants shadcn's catalogue for the whole app).
- **The BlockNote upgrade (0.51.4 to 0.57.0) is parked**: effort spent on an
  editor that is being replaced. Reopened only if the switch stalls and a
  BlockNote bug forces it.

Order: the interface on shadcn and Tailwind, then the editor on Plate (with
the applier), the rest of the screens, then the blocks index, then
conversions.

---

## 2026-12-04 — An outside write reaches open editors as a live change

Spec 030, #26. Before, every write from outside the editor (an agent's
`write_content`, a find-and-replace, a restore, an import, a REST PATCH, an
embedded view's change) reset the live document and closed every open editor;
they reloaded, and a person's caret, selection and undo history went with it.
The owner decided on 2026-10-27: the open editor applies the change, so the
server never learns the editor's document format; every outside write goes
live; with no editor open, nothing changes. The details
(`specs/030-live-outside-edits/research.md`):

- **The editor applies a block diff from "before" to "after".** The server
  sends one open editor the stored body just before and just after the write.
  It matches blocks by id, then by content (a Markdown rewrite gives every
  block a new id), then by position in what is left, and changes only those
  blocks. Rejected: making the live document equal to "after" (erases typing in
  other paragraphs that has not been saved yet); building the Yjs update in Go
  (the owner's no); a headless second editor on a copy (a second schema to keep
  in step, for no gain once the next point holds).
- **The change stays out of undo.** One transaction marked
  `addToHistory: false`, which y-prosemirror's undo manager honours. Rejected:
  a separate Yjs origin (BlockNote offers no way to set one without writing
  ProseMirror steps by hand).
- **Generations: the write still moves `doc_gen`; `live_gen` and `doc_base`
  say what is stale.** An autosave between `doc_base` and `doc_gen` gets the
  new `409 doc_catching_up` and keeps no copy, a reconnect in that range may
  join, and the hello carries `live_gen`. Both numbers are stored (upgrade
  step 8), so a server stopped mid-change resets on the next join instead of
  letting an editor save the old text over the write. Rejected: leaving
  `doc_gen` alone on a live write (an autosave computed before the change
  would pass the guard and overwrite it); keeping the numbers in memory only
  (the restart case needs them).
- **Everything that cannot go live falls back to the reset.** Only readers
  open, no answer in 5 seconds, the applier leaving or reporting a failure,
  a live document not yet stored, a restart mid-change. A source-scan test
  keeps every door going through `outsideWrite`, so no door resets the live
  document by itself again.

Known limit: keystrokes still on their way, in the very paragraph a write
replaces, can be lost within the last fraction of a second; what the applier
had seen goes to the version history.

---

## 2026-12-03 — The Mac build signs ad-hoc and makes its disk images itself

#1174, found by the first release run and three build-only trials. GitHub
retired `macos-14`; its Apple-silicon pool then had no capacity twice
(owner chose B: keep Apple silicon, `macos-15`, over the Intel fallback
`macos-15-intel`, which GitHub is phasing out). When a Mac was free, two faults
showed. electron-builder 25.1.8 read identity `-` as a certificate name and
skipped signing, so spec 029's D3 did not work. Its disk-image step mounts the
image and failed to detach it on every retry. Now electron-builder builds the
app only, `codesign --sign -` signs it ad-hoc when there is no certificate, and
`hdiutil create -srcfolder` makes each `.dmg` without mounting it, retried up
to six times because macOS's malware scanner briefly locks a new image
("Resource busy"; actions/runner-images#7522). Rejected: killing the scanner
(GitHub's runner team advises against it);
upgrading electron-builder in the hope that a later version fixes both (not
shown to; a lockfile change for a guess); building without a signature (the
download would be "damaged" on Apple silicon).

---

## 2026-12-02 — The desktop app is released by hand, unsigned, in the web app's colours

Spec 029 (#323). The release workflow existed but had never run: it waited
for a `desktop-v*` tag, and its signature check would have failed on the only
build it could make, an unsigned one. Its texts promised a signed, notarised
Mac app.

- **Unsigned first** (owner, 1A). Rejected: an Apple Developer account first
  ($99 a year; no warning on opening). The Mac build is **ad-hoc** signed:
  Apple silicon refuses code with no signature, and packaging breaks
  Electron's own. Rejected: no signature (the arm64 app would not start); a
  self-signed certificate (no better for Gatekeeper, one more key to keep).
  The wiki gives the opening steps per macOS version.
- **Started by hand with a version** (owner, 2A). The tag trigger is gone:
  one way in. The version is stamped at build time, not committed, because a
  commit to `main` is a server release. Rejected: a release with every server
  release (2B, ties two version numbers); the owner pushing tags (2C);
  requiring the input to equal `package.json` (a bump would need a PR).
- **No update notice in the app** (owner, 3A). Rejected: telling the user
  about a newer desktop release (3B).
- **Colours copied from the tokens, checked** (`check-desktopbrand.mjs`). The
  connect screen shows before any server is known and cannot load the web
  app's CSS. It used the legacy green `--accent`, while the web app's buttons
  are the raspberry `--color-primary`. Rejected: copying all of `tokens.css`
  (hundreds of lines for eight values); generating the page at build time
  (`npm start` would show stale colours). Owner, option A: release in today's
  colours; when #1152 makes the primary purple, the check fails until the
  desktop copy follows, and that is a new desktop release. Rejected: B, #1152
  first. No trial run before the first release (owner).
- **The About box shows the mark with Electron's message box**, not macOS's
  own About panel, which would differ on Linux.

---

## 2026-12-02 — Claude starts the Umbrel store build after a release

Owner, 2026-12-02: "allow it permanently". The store build had been by hand
since 2026-11-23, and Claude's attempts to start it were stopped by the
session's permission check, so every release ended with the owner tapping
Actions → Umbrel store → Run workflow.

- *Chosen*: an allow rule in `.claude/settings.json` for exactly
  `gh api -X POST repos/neatlittlemacapps/nigari/actions/workflows/umbrel-store.yml/dispatches …`.
  Claude starts it once the Release run is `completed` (rule 52 of the
  handoff: the image must exist). The owner still merges the store's pull
  request, which is what reaches an Umbrel.
- *Turned down*: asking per release (the owner would still be a step in
  every release); starting it from `release.yml` itself (the owner's
  2026-11-23 "only when I ask" stands for releases nobody follows up).

---

## 2026-12-01 — An each-row chart's Other is folded on the server

#277 (owner, "A", after comparing with Notion). A chart of each row drew 50
bars and folded the rest into Other in the browser, so it downloaded every
row first: 761,291 bytes of JSON for the 8,979 rows of the 10k bench world.

- *Chosen*: the aggregate request of an each-row chart names `limit` (50, or
  12 for a donut), `sort` and `hidden`; the server keeps `limit - 1` rows in
  that order and folds the rest into one `__other` group with `folded`, the
  hidden rows apart in `hidden` (`aggregate_eachrow.go`). The same answer at
  limit 50 is 4,274 bytes. Agents get the same three on `query_rows`
  (`limit`, `chart_sort`, `hidden_groups`); without `limit` every row comes
  back, as before. Beside any other grouping the three are ignored, because
  `query_rows`'s row `limit` has always been passed beside `group_by`.
- *Turned down*: B, leaving it (each row is meant for small databases, but
  nothing stops a large one); folding in SQL with a window function (the
  fold is over at most a few thousand groups already read, and one Go function
  serves the SQL and the formula path alike).
- *Consequence*: the chart's table alternative lists the drawn rows and Other
  with its row count, not every row. Notion has no each-row chart and caps a
  chart at 200 groups with no Other.

---

## 2026-12-01 — UI bundle: a filled date is text until clicked; a document's table sizes like its page

Owner, 2026-12-01: "Start with a bundle of ui ones" (#532, #999, #1000, #1001,
#1002, #1007).

- *A filled date is its text until clicked* (#1007): a button showing the
  formatted date, with its urgency colour, that opens the date input with its
  picker; the same as an empty date already did (#269). *Turned down*: dropping
  the phone's 16px rule for date inputs (iOS zooms into a focused control under
  16px, and that rule is why it exists); `maximum-scale=1` in the viewport (it
  takes pinch zoom away on Android, WCAG 1.4.4); a transparent date input laid
  over the text (a desktop keyboard would type into an invisible field). A
  number keeps its always-on input and so its 16px on a phone: not reported,
  noted on the pull request.
- *A database in a document sizes its columns like its own page* (#1000):
  BlockNote's `.ProseMirror table { table-layout: fixed }` and its
  `!important` cell minimum were applying to our table. Overridden for
  `.db-table` only, through BlockNote's own `--default-cell-min-width`.
  *Turned down*: a higher column floor (the columns would still be equal and
  fixed), a "+N" counter for select chips in narrow cells (a measuring
  component for a problem the layout caused).
- *The leading checkbox column is headed by its name* (#1001, the owner's
  "this should actually be the name of the column"), as narrow as the name.
  It stays a property, not a row selection: no "tick all" box. *Turned down*:
  a larger box icon (still reads as select-all).
- *A database block's handle is level with its title* (#999): BlockNote sizes
  the side menu per block type; the database gets the height that centres it
  on the title.
- *Nothing is chosen when a page opens* (#532): until the first key or click,
  a whole-block selection is moved to the first line with text
  (`noSelectionOnLoad.ts`). *Turned down*: an empty paragraph appended after a
  trailing database (it writes to the document on opening).

---

## 2026-11-30 — An agent's trash, restore and new pages are logged as the act

#1142, seen on the owner's instance: an agent's trash and restore both read
`set_trashed`, and a new page read as the tool's reply with its id in it.

- *Chosen*: `agentAuditEntry` (`server/mcp_auditentry.go`) files `set_trashed`
  as `trash_page` or `restore_page` and `create_page`/`create_database` as
  `create_page` on the new page, so the log links it by title. The detail is
  the page's title, as a person's entry carries; the reply's sub-page count
  is dropped, as a person's trash entry has none.
  A person's restore is now logged too (`restore_page`); it never was. The
  trash's "who put it there" still reads the old `set_trashed` entries.
- *Turned down*: wording keyed on the tool name in `UserMenu.tsx` alone. It
  could not tell a trash from a restore without parsing the reply text, and a
  new page would still have no link.
- *Left for later*: other tools that make pages (`import_url`,
  `duplicate_page`, `save_as_template`, `create_rows`) keep the generic entry.

---

## 2026-11-30 — A page waits in the trash until its parent is restored

#1143, found by `/code-review` on #1141. Restoring a page whose parent was
still in the trash cleared its parent link. For a database row that was for
good: the row became a loose top-level page and never showed on the
database's board again once the database came back.

- *Chosen* (owner, "Ok" to B, 2026-11-30): `restoreTree` refuses, for rows and
  sub-pages alike, in the browser (409 `parent_in_trash`, a toast naming the
  parent) and over MCP (an error naming the parent by id only: its title is text a
  person wrote, and an error is no place for it unframed). The page stays
  in the trash with its parent link. Only a parent deleted for good still sends
  the page to the top level. This is Notion's behaviour, read from its restore
  tool.
- *Turned down*: A, keep the parent link and draw the page at the top level
  until the parent comes back. It restores silently into a place the person
  cannot see, and a row would show nowhere: not on the trashed database's
  board, and not as a database row anywhere else.
- *Left as it was*: an agent restoring a page that is not in the trash is still
  told "not in the trash" (Notion succeeds and changes nothing). Asked of the
  owner, not yet answered.

---

## 2026-11-30 — MCP tools carry annotations; read-only is derived from the token gate

#1145, from an mcptest report on the owner's instance (2026-11-29). No tool set
a title or a hint, so clients treated every tool as a possibly destructive,
open-world write.

- *Chosen*: a table in `server/mcp_annotations.go` with each tool's title and,
  for writes, `destructiveHint`/`idempotentHint`. `readOnlyHint` is derived
  from `readTools`, the list that refuses read-only tokens, and a test fails
  when they disagree or a tool has no entry. `destructiveHint` follows the
  spec's meaning ("not only additive"): `false` for the tools that only add
  (create, duplicate, embed, upload, import, note).
  Left out of the hints on purpose: a read tool still refreshes the caller's
  own presence, and a write may fire an admin's webhook.
- *Turned down*: `destructiveHint: true` on every write to satisfy the Claude
  directory's preflight ("readOnlyHint or destructiveHint true" on each tool).
  It would mislabel creating a page as destructive; whether to list nigari in
  a directory is a separate decision. Also turned down: a hand-kept
  `readOnlyHint` beside `readTools` (two lists that drift).

---

## 2026-11-28 — Trash and restore are one function each, for the browser and for agents

#1141. `set_trashed` had its own copies: its restore brought back the page
alone (its sub-pages stayed in the trash), its trash told no webhook and no
open board, and trashing a page already in the trash answered "Moved". The
wiki had documented the restore as a known asymmetry.

- *Chosen*: `trashTree` and `restoreTree` (`server/pages.go`), called by the
  REST handlers and by `mcpSetTrashed`, as `.claude/rules/mcp.md` asks. A page
  already in the trash is refused with 400 / "already in the trash" on both
  doors.
- *Turned down*: copying the batch rule into the MCP path (the drift this
  fixes); keeping the asymmetry documented (an agent undoing its own trash got
  an empty page).

---

## 2026-11-28 — The Claude app's confirmations: no special case for one client

The activity log proved it (#1139): the Claude app declares it can ask, then
answers nigari's question with `cancel` without showing it. So the four
confirmable acts end in "closed without answering" from that app.

- *Chosen* (owner, option A): leave nigari as it is; those four acts are done
  in the browser for now, and the owner reports the app's behaviour to
  Anthropic.
- *Turned down*: treating the Claude app as a client that cannot ask (B). It
  would switch the protection off for the client used most, and leave a
  client-name special case to remember and remove.

---

## 2026-11-28 — A closed confirmation is logged, with what the client sent

#1139, changes the "No and cancel differ" point of the confirmations entry
below. The Claude app declared it could ask, yet never showed nigari's
question: the owner saw only Claude's own "Allow" prompt, and every retry came
back as "closed without answering". With nothing logged, whether the app or
nigari was at fault was a guess. nigari's shapes match the 2026-07-28 spec
(`basic/patterns/mrtr`, `client/elicitation`).

- *Chosen* (owner, option A): a closed question is logged as `mcp.unanswered`,
  not `mcp.declined`, with the tool's name and what came instead: the action,
  or that no answer arrived under `confirm` and which keys did. The client's
  text is cut to 16 letters, digits and `_.-` per word, at most three keys,
  so it fits the 60 characters the activity log shows and cannot fake the
  line's punctuation. The activity log now says the detail of
  `mcp.declined` and `mcp.unanswered` even when the entry names a page; it
  used to show only the page, so the tool was never seen.
- *Turned down*: waiting for the client without a log (still a guess);
  treating cancel as yes (the question would protect nothing).

---

## 2026-11-28 — The agent skill over MCP: one generator, no client declaration

Spec 027, phase E (US4, plan D8).

- **Served to any 2026-07-28 client.** The plan (T030) said "for a client
  that declared `io.modelcontextprotocol/skills`". The extension defines no
  client declaration: a client lists skills after it sees the server declare
  the extension. Gating on a declaration no host sends would hide the skills
  from every client. The legacy era does not get them; the extension is
  written for 2026-07-28.
- **`resources` is declared, and `resources/list` answers an empty list.**
  The extension requires the resources capability (its files are read
  through `resources/read`). Skill files are found through `skills/list`;
  listing them again in `resources/list` would be a second index of the same
  files, and nigari serves no other resource yet (pages as resources is
  phase 6).
- **One generator for the zip and MCP** (`skill.go`). `skillMain` takes
  `overMCP`: the built-in skill names no workspace and points to the
  workspace skills instead. The zip from `GET /api/skill` came out
  byte-identical to before for an account with a workspace, checked by
  comparing both outputs with rules and two workspaces. With no workspace
  in reach, `reference/block.md` now reads "in the workspace you work in"
  instead of an empty id. *Turned down*: static playbook files (plan D8).
- **A workspace skill holds the rules, the readable database templates and
  the block.** The name and template titles travel in the untrusted frame,
  the rules in the frame that says to follow them. The description names the
  workspace by id, not by name: hosts show descriptions to the model outside
  any frame, and a name is whatever a person typed (code review). Skill names
  follow the Agent Skills rules (lowercase, digits, hyphens, 64 at most); the
  start of the workspace id tells apart two workspaces of the account with
  the same name, counted over all of the account's workspaces so two tokens
  never get one name for two workspaces.
- **Five minutes, private.** `ttlMs` 300000 so a rule an admin changes
  reaches agents within minutes (acceptance 5); `cacheScope: "private"`
  because the list depends on the credential (FR-017). The skill methods
  share the MCP rate limit.
- **The how-to leaves the tool descriptions now** (owner, 2026-11-28, "Now",
  after the options A ship as is / B trim now / C two sets of descriptions).
  SC-005 asks for a smaller start: every agent reads every tool description
  at the start of every conversation. The Markdown spelling (page links,
  diagrams, blocks; in `create_page` and `write_content`), the finer points of
  `set_view`, the `import_url` Trello example and the blueprint rationale of
  `workspace` move into `reference/howto.md`, in the MCP skill and in the
  zip. Measured on the tool list: 55,653 bytes before, 52,811 after (2,842
  fewer, 5.1%); descriptions 18,041 to 16,094. Each description still NAMES
  what moved and points to the file: `pageLinkHint`'s own history says a
  feature nobody is told about goes unused, so the pointer keeps it visible
  to an agent that never loads the skill. *Turned down*: A (SC-005 unmet), C
  (two descriptions per tool to keep in step, for clients that mostly cannot
  load skills yet either). More can follow the same way.
- **Upgrade step 7: a partial index for database templates**
  (`idx_pages_db_templates`, on `workspace_id` where `is_template = 1 AND
  template_of != ''`). Every skill request lists each workspace's templates,
  and `pages` had no index on either column, so each request read the whole
  table once per workspace (code review). *Turned down*: caching the skills
  in memory (a second truth to invalidate on every rule and template
  change).

---

## 2026-11-28 — An import is a stored task; a workspace copy is one transaction

Spec 027, phase D (US3, plan D6) and #1133.

- **One stored row per import, read by both eras.** `mcp_tasks` (upgrade
  step 6) replaces the in-memory map of the last 20 jobs. The runner writes
  its progress into the row after each record; `get_import_status` and
  `tasks/get` read it. *Turned down*: keeping the map and persisting beside
  it (two sources for one job, plan D6).
- **The task belongs to the credential itself**: the account, the kind and
  the API token's or OAuth grant's id (`user.TokenID`, new). The plan keyed it
  on the token's workspace list, as the idempotency cache does; the code
  review showed a snapshot of the list fails both ways (a token narrowed
  mid-import lost sight of its own task; two tokens alike in reach could read
  each other's). `get_import_status` checks the same, so another token of the
  same person no longer reads a job (it checked the account only). Another
  credential's task, an expired one and an unknown id all get the same "not
  found" (`-32602`), so an id says nothing about whose it is. An OAuth
  refresh replaces the grant row, so it moves the grant's tasks to the new id.
- **A credential that can no longer write there stops its import.** Before
  each record the runner rebuilds the credential from the row (through
  `apiTokenUser` / `grantUser`, the functions `currentUser` uses) and checks
  it exists, is not read-only, its account is active and `credentialMayEnter`
  the target workspace. Revoking or narrowing a token is how a person stops
  an agent; an import of 20000 records ran on for minutes after it. Measured
  on 2000 records: 1.67–1.71 s with the checks, 1.40–1.70 s without.
  *Turned down*: checking every N records (no measurable saving, and a cancel
  or revoke would land N records late).
- **Cancelling is a write**: a read-only credential gets 403
  `insufficient_scope`, and an agent's cancel is in the activity log
  (`mcp.tasks_cancel`). `tasks/*` share the MCP rate limit.
- **An import's record is framed as untrusted when it carries errors**: they
  quote the source's titles. It went out bare through `get_import_status`
  before (found by the review).
- **Cancel is a status change the runner sees.** `tasks/cancel` sets the
  row to `cancelled` only while it is `working`; the runner's progress write
  is conditional on `working`, so the next record finds it and stops.
  Records already written stay. A cancel of an ended task is acknowledged
  and changes nothing (the extension: a terminal state does not change).
  *Turned down*: an in-memory cancel flag (lost on restart, a second truth).
- **A restart reads as `failed`** with the reason "interrupted by a
  restart", set by the start-up pass. The extension reserves `failed` for a
  JSON-RPC error, so the task carries `error` with code `-32603`. Per-record
  failures are part of a `completed` result, as a tool result would carry
  them.
- **Only `import_url` becomes a task**, and only for a client that declares
  `io.modelcontextprotocol/tasks` on that request; the server decides, as the
  extension says. Its answer is built from mcpCall's own reply, so gates,
  audit and idempotency are unchanged; an idempotent retry returns the same
  task. Other long work (recursive duplicate, bulk rows) stays for later
  (FR-011 says MAY).
- **#1133: everything is read first, then one transaction** writes the
  workspace, its member row, the databases, their schemas and the rules.
  `insertWorkspace` takes the database or the transaction, and
  `mcpCreateWorkspace` uses it too. Reads inside the transaction would wait
  forever on the one writer connection.

---

## 2026-11-28 — Imports and webhooks refuse every address that is not public; trashing takes the whole sub-tree

- **Imports and webhooks (#1129).** The guard now refuses what client
  metadata fetches refuse (`notPublicIP`): beside loopback, private,
  link-local and multicast also the shared carrier range `100.64.0.0/10`,
  the reserved ranges, and IPv4 carried inside IPv6 (NAT64, 6to4), judged by
  the IPv4 address it carries. Owner: "I follow your recommendation".
  `NIGARI_IMPORT_ALLOW_PRIVATE=1` still opens all of it, and the refusal
  names that variable: an import from a Tailscale machine (`100.x.y.z`) now
  needs it, and the sentence says so. *Turned down*: keeping the shared
  carrier range open for Tailscale users (it is where CGNAT neighbours live
  too, and the switch already exists for one's own network).
- **Trashing a page takes its whole sub-tree (#1132, closed).** Owner: "It
  moves the pages to the trash", as Notion does, including sub-pages the
  person cannot see. nigari already did this over REST and MCP; nothing
  changes. *Turned down*: leaving unreadable sub-pages behind, or refusing
  the trash while such pages are in it.

---

## 2026-11-28 — Four acts ask the person first, when the client can ask; the answer counts for one exact call

- **Why.** Trashing a page with its sub-pages, making a page readable by
  link, deleting a view and building a workspace from another one ran at
  once for every agent (spec 027 phase 3, US2, #1034). MCP 2026-07-28 lets a
  server ask the person through the client (elicitation, as an
  `input_required` result), and Claude supports it.
- **Decided:**
  - **Only a client that declares form elicitation is asked**; every other
    client keeps today's behaviour (owner, 2026-11-27, FR-010). So this is a
    safety net for the person, not a security boundary: leaving the
    capability out skips the question, as it always could.
  - **The question comes after every gate**, and after what the act itself
    would refuse (a locked view, the last view, a source the credential may
    not enter), so a person is never asked about something that cannot
    happen. The retry runs every gate again (FR-009).
  - **`requestState` is HMAC-signed with a key made at start and kept in
    memory** (plan D7: there is no instance secret to reuse; a restart only
    means a question is asked again). It binds the credential key the
    idempotency cache uses, the tool, a hash of the arguments in canonical
    form (a client that re-encodes them still matches) and a hash of the
    question. It expires after 10 minutes and is spent once: the revision
    says an HMAC alone does not stop a replay, and a server that needs
    single use must enforce it.
  - **The question is part of what is signed.** If the reach changed in
    between (one more sub-page, a renamed view), the person is asked again
    about what would happen now; if the act no longer needs a question (the
    tree was trashed meanwhile), the yes is refused instead of running a
    no-op on someone's agreement to something else.
  - **Trash asks only for a page with sub-pages still outside the trash.**
    FR-007 says "recursive trash"; a single page is one click to restore, and
    asking for every trash would teach people to press yes. (Claude's
    reading of FR-007.)
  - **No and cancel differ.** A no (decline, or accept with the box left
    unticked) is logged as `mcp.declined` with the tool's name; a closed
    question was no choice, so it is not logged.
- *Turned down*: a question for every trash (see above); a URL-mode
  question (the act is a yes/no, and a client with URL mode only is not
  asked); keeping the state in the database (the plan's in-memory key is
  enough for a 10-minute question, and a stored one would need its own
  housekeeping); honouring a state for a call it was not made for.

---

## 2026-11-28 — OAuth clients may be metadata documents, and fetching one is guarded harder than an import

- **Why.** MCP 2026-07-28 prefers a client named by the https URL of its
  metadata document to Dynamic Client Registration, which it deprecates, and
  asks for `iss` on every authorization response (RFC 9207) and HTTP 403
  `insufficient_scope` for a missing scope (spec 027 phase 2, #1034). nigari
  had registration only, so the consent screen could show nothing but a name
  a stranger typed.
- **Decided:**
  - **The fetch guard has no admin switch here.** Anyone can send a
    `client_id` to `/oauth/authorize` without signing in, so
    `NIGARI_IMPORT_ALLOW_PRIVATE`, which lets the people an admin trusts
    import from the admin's own network, would let strangers reach it too.
    `publicDial` (`server/safe_fetch.go`) refuses every address that is not
    public, always.
  - **5 KB, not the plan's 64 KB.** 5 KB is the draft's recommended limit,
    and a document holds a name and a few addresses. Also 5 seconds, no
    redirect (one URL's identity must not come from another), and a fetch
    limit per address (20 a minute, a burst of 10; an IPv6 /64 counts as one
    address) and overall (120 a minute), so nigari is nobody's fetching
    proxy. From the security review: the host must be plain ASCII (a
    lookalike letter would defeat showing it), no query, port 443 only, and
    the consent screen and approval refuse a document older than a day (a
    link straight to the consent screen skips the re-reading). These fetches
    also refuse the non-public ranges the import guard lets through; the
    import guard itself is #1129.
  - **A return address the browser would run is refused everywhere**
    (#1130, found by the code review, older than this work): `javascript:`,
    `data:` and the like at registration, in a document and on use, and the
    consent screen redirects only to an address the server confirmed for the
    client. Deny used to follow whatever the link said.
  - **Read at authorization only, again after 24 hours.** The token endpoint
    never fetches: a client's site being down must not end connections that
    are already granted. A document that no longer passes stops the next
    authorization. There is no fallback to the stored copy, because the
    draft forbids caching an invalid document.
  - **Unused documents are forgotten after 30 days** (`sweepOAuth`), since
    anyone can make nigari store one.
  - **The browser adds `iss`** to the code and `access_denied` redirects,
    because the consent screen builds them. The server gives it the issuer
    with the request info.
  - **The 403 is for the modern era only**, mapped from `mcpCall`'s own
    read-only refusal (`errReadOnlyToken`). Its `error_description` is a
    fixed sentence, because the tool name in quotes would end the header's
    quoted string.
- **Turned down:** honouring the private-import switch for documents (above);
  following redirects; a fallback to a stale document when the fetch fails;
  fetching at the token endpoint; `private_key_jwt` clients (the draft allows
  them; not built, refused with a sentence); dropping registration, which
  older clients still need.

---

## 2026-11-27 — /mcp serves MCP 2026-07-28 and the legacy era on one endpoint

- **Why.** The 2026-07-28 revision of MCP removed the `initialize`
  handshake: a request names its version and the client's capabilities in
  `_meta` and repeats its routing in headers. nigari answered only the
  legacy flow, so a current client either fell back to it or reached
  `tools/call` by accident, with its headers unchecked and no
  `server/discover` (epic #1034, spec 027).
- **Decided (spec 027, owner's answers on #1034):** one endpoint, the era
  chosen per request by `mcpEra` (`server/mcp_protocol.go`). The version in
  `_meta` means 2026-07-28. `initialize`, or no version, means legacy, which
  is answered byte for byte as before (`TestLegacyMCPAnswersAreUnchanged`).
  Both eras end in `mcpCall`, the one function with the gates. The legacy
  era stays until every client in our test list speaks 2026-07-28, and is
  then removed in a release of its own, with an entry here.
- **Details settled while building phase 1, from the published revision:**
  - A missing routing header is refused like one that disagrees (HTTP 400,
    `-32020`), because the revision requires them.
  - An unknown method is HTTP 404 in the modern era. The legacy era keeps
    its 200.
  - The client's capabilities are read from every request and never
    remembered, as the revision requires.
  - Every modern answer carries `serverInfo` in `_meta` without the icons
    (the SVG is several kilobytes). Only `server/discover` adds them.
  - `server/discover` declares only what is built. The tasks and skills
    extensions are declared by the phases that build them.
- **Turned down:** a second endpoint (`/mcp2`), because every connector
  already set up would need editing by hand; dropping the legacy era now,
  because ChatGPT and other clients we test still send `initialize`; a
  dispatcher per era, the "check on one door only" history constitution III
  exists to stop; an MCP SDK, which would be the first dependency in this
  path for about 150 lines of envelope.

---

## 2026-11-27 — A bug found while working on an epic belongs to that epic

- **Why.** Spec 028 (#980) turned up bugs as it went: #1117 and #1118 in
  PR 1, #1120 in PR 2. Under the 2026-10-30 rule each waited in the general
  queue for its own turn, though it was found in, and understood within, the
  epic's work. The owner asked for #1117 and #1118 to be fixed in PR 1, then
  for #1120 to be fixed at once: "No, fix here. I suggest bugs appearing when
  fixing a specific bug epic should be part of the epic".
- **Decided (owner):** a bug found while working on an epic gets its issue
  at once as a sub-issue of the epic and is fixed within the epic: in the
  pull request that found it or the epic's next one. It counts toward "one
  bug for each feature" (2026-11-26). Bugs found outside an epic keep the
  2026-10-30 rule (own issue, own small pull request, by Priority).
- **Turned down:** keeping every bug in the general queue (the 2026-10-30
  rule alone), which left a bug the epic had just found waiting behind
  unrelated work.

---

## 2026-11-27 — The files check before every row write reads from the read pool

- **Why.** Spec 028's Files & media value is checked on every door that
  writes a row's properties (`checkRowFiles`, `server/filesprop.go`). Done on
  the writer connection, as `.claude/rules/go-server.md` asks of short
  lookups, five agents writing at once slowed down: the property-write burst
  (`BenchmarkStoragePropertyWriteBurst`, 6 runs each, this container) went
  from p95 4.500 ms to 5.944 ms (+32%, p=0.004). With the check switched off
  the difference was gone (4.675 ms, p=0.699), so it was the lookup itself:
  it took a turn on the one writer connection every write queues for. Two
  lookups made into one did not change that.
- **Decided (Claude's call, in PR 1 of spec 028):** that one lookup runs on
  the read pool (`s.rdb`): 4.739 ms, p=0.310 against `main`. It reads the row's
  workspace and, only when the schema mentions the files type, the schema. A
  committed schema read a moment before the write is all the check needs.
  The rule for short lookups stays as it is everywhere else.
- **Turned down:** caching which databases have a Files & media property
  (one more thing to invalidate on every schema change, for a lookup the
  pool already makes cheap); checking only values that look like lists (a
  string written to a files property would then be stored and never shown).

---

## 2026-11-26 — One bug closed for each feature

- **Why.** The owner: "I do see we create more tickets then we solve".
  Measured the same evening: 179 issues opened and 184 closed since 20
  November, which looks even, but both numbers include the task issues each
  spec opens and closes. The backlog itself grows: 68 open, 25 of them bugs,
  39 without a priority. Reviews and audits file bugs (#1029, #1031, #1032 on
  this day alone) faster than features close them.
- **Decided (owner, "b"):** after each feature pull request merges, at least
  one open bug is fixed and closed in its own small pull request before the
  next feature goes on. Pick a small one among the highest priority. This adds
  to "work goes by Priority" (2026-11-03); it does not replace it.
- **Turned down:** A, a bug sprint before the next feature (the feature
  waits a session or two); C, carrying on by Priority alone (unprioritized
  bugs keep piling up).

---

## 2026-11-26 — A table row's Open button stays at the cell's end; the side peek narrows to 38%

- **Why.** Spec 026 (#981) puts a row's Open button, Close for the row in
  the peek, at the end of its name cell. The Name column takes a table's
  spare width, and the side peek lies over the right half of the window, so
  the button sat under the peek. Measured in a three-column table (Name,
  Status, Labels) with a row in the peek: Close ended at 723, 839 and 917px
  where the peek began at 600, 720 and 880px (windows of 1200, 1440 and
  1600px).
- **Decided (owner):** "Keep open at end of the row", and "Make the sidemenu
  less wide": the side peek is `min(720px, 38vw)` instead of
  `min(720px, 50vw)` (Claude's figure; 456, 547 and 608px at those widths, so
  the measured table's Close clears the peek).
- **Turned down:** the button right after the name's text (Claude's first
  recommendation); the Name column no longer taking the spare width (changes
  every table's look); a click on another name swapping the peek while one is
  open (two rules for one click).
- **Still true:** a table with few or narrow columns gives the Name column
  more room, and its button can still lie under the peek; the row menu
  (⌘/, right-click) and the peek's own ✕ reach the same actions.

---

## 2026-11-26 — Mockups only where getting it wrong is a real risk

- **Why.** The owner, after approving the spec 026 mockup (#981): "Building
  the designs beforehand is token intensive. Only do this when the risk of
  getting it wrong (structural changes or new components) are real."
- **Decided:** mockups the owner approves come first for a structural change
  (a new view or panel, a phone form of something, a layout that moves things
  around) or a new design-system component. A change inside an existing
  layout built from existing components goes straight to building, and the
  owner judges it on the pull request's light and dark screenshots at 1280 and
  390 px (the look checklist still applies to every visible change).
- **Replaces** the 2026-11-25 rule's "a new layout gets mockups the owner
  approves" where it was read as every visible change. The look checklist and
  the review before a merge stay as they were.
- **Turned down:** mockups for every visible change (the cost the owner named);
  no mockups at all (the 2026-11-25 grouped-table review showed what a
  structural change costs when it is first seen built).

---

## 2026-11-25 — How things look is checked, not only measured: mockups first, a look checklist on screenshots

- **What went wrong.** The owner, on a table on a phone: "Clearly the
  indentations and the way this looks is sucky". Every check passed: the
  ux-ui-audit measures contrast, tap sizes, focus and names, never whether a
  screen reads well. Spec 024's grouped table went ahead without the owner's
  yes on its mockups, and its group headers lined up with nothing (the name
  at 377 px between the handles at 365 and the first column at 393).
- **Decided (owner, "yes" to A + B):** a new layout gets mockups the owner
  approves before it is built (B), and every visible change is checked
  against a written look checklist on light and dark screenshots at desktop
  and phone width, which go into the pull request (A). The checklist is in
  `.claude/rules/frontend.md`, so every session reads it.
- **Turned down for now:** the design-critique skill on every pull request
  (C): more time per change for a second opinion that is still a model's
  taste; it can be added if A and B do not catch enough.
- **First use:** spec 024 PR 3. The group header's arrow moved into the rows'
  leading slot and its name to where the rows' content starts (one left edge,
  measured to the pixel); the header's line no longer juts out over the
  handle gutter; a group's totals lost their grey band and the grouping
  column's own total.

---

## 2026-11-24 — A dragged block held at the page's edge scrolls the page, on a frame loop (#810, spec 025)

- **The page scrolls itself while a block is held in a 72 px zone at its top
  or bottom**, faster with the square of the depth, from 1 px to 24 px a frame
  (about 1,400 px a second), at full speed over the header above the page.
  The page scrolls inside `.page-body`, where the browser's own drag scrolling
  does nothing (measured: 2 s held at the top, no scroll). Claude's default,
  not asked: a page is far longer than a table, so the row drag's fixed 14 px
  steps in 48 px would take over a minute across a long page and jump at the
  zone's border. Measured: 1,185 px to the top in under 2 s.
- **A frame loop, not a scroll per `dragover`.** A resting pointer gets a
  `dragover` only every 350 ms or so, which would scroll in jerks. The loop
  runs only while the pointer is in a zone and a block drag from this editor
  is on, and stops on drop, drag end and at the end of the page.
- **`scrollParent` is shared** by the block and row drags (`dragScroll.ts`);
  the board and column drags scroll their own inner boxes and keep theirs.
- **The "wrong block" seen while building this is not the scrolling.** A
  first move of 20 px or more after pressing a handle lets BlockNote's side
  menu switch to the block above before the drag starts, on a short page too:
  #984, fixed on its own.

---

## 2026-11-24 — A block chosen with the keys gets a thin ring beside its tint (#943)

- **A 2px ring in the focus colour, only when keys made the choice** (owner,
  2026-11-24: "perhaps a thin ring is acceptable", after #943 measured the
  tint at 1.16:1 against the page, under SC 1.4.11's 3:1 where it is the only
  sign). `inputModality.ts` keeps `data-input="keys" | "pointer"` on the
  page's root from the last pointer press or the last key that moves the
  caret (arrows, Tab, Home/End, Page Up/Down; not typing, not a ⌘/Ctrl chord,
  not a key inside a menu, so a block the mouse chose does not start ringing
  on ⌘C or ↓ in its menu), and `styles.css` draws
  the ring for `ProseMirror-selectednode` under `keys`. This amends the entry
  below ("no ring"): the mouse still gets none. Turned down: `:focus-visible`
  (a ProseMirror node selection is not focus), a stronger tint (it would be
  loud for the mouse too), and a box-shadow under the tint's see-through
  outline (it showed through, twice as thick, seen in the screenshot).

---

## 2026-11-24 — A chosen block is tinted, ⌘/ opens its menu, and the column gap belongs to the resize grip (#818, #820)

- **The selection is nigari's soft tint, shown only when a block is chosen**
  (owner, 2026-11-24: option 4, `--color-primary-subtle`; "There should not
  be a hover ring. The handle appearing is the affordance"). BlockNote's 4px
  blue outline on a selected node is replaced in `styles.css`; the block an
  open menu acts on is tinted by a `<style>` the menu writes (`MenuTint` in
  `slashIcons.tsx`), not by a class on the editor's DOM (that makes
  ProseMirror redraw the node, see ColumnsBlock). Turned down: a focus ring
  on click or keyboard selection (the owner declined it), a tint on hover.
- **⌘/ opens the block menu of the caret's line** (`blockMenuKey.ts`), the
  same chord as a table row's menu. BlockNote has no call for "show the side
  menu for this block"; its side-menu view is asked what it asks on a mouse
  move, with a point on the caret's line, and the handle it draws is clicked.
  Closing that menu gives the caret back. Turned down: a menu of our own
  rendered from the keyboard (a second copy of the block menu to keep in
  step).
- **The gap between columns belongs to the resize grip** (owner,
  2026-11-24: "ok, as long as the divider line … is higher", "Longer"). The
  grip now fills the gap and reaches 8px past the row; the handle of a line in
  a later column moves one gap further left, over the column before, so the
  pointer crosses the grip on its way to it. Over the grip, and on the handle,
  BlockNote's side menu keeps the block it shows (`holdOnHandleAndGrip` in
  `blockNoteGuards.ts`): BlockNote resolved the grip to the columns block and,
  from its right edge, to the last column. The same hold mends a phone bug
  found on the way: the mouse move a tap sends ahead of its click moved the
  menu to the last column, so a tap on a first column's handle opened another
  line's menu. Decided at the point BlockNote looks, not on the event's
  target: the two differ by a fraction of a pixel at the grip's edge.
  Turned down: the handle winning the gap (the owner chose the grip), and
  freezing the menu from `sideMenuHold.ts` on the grip (it decides on the
  event target, which disagreed with BlockNote at the edge, measured).
- **A sideways drop waits for a 0.4 s rest at its edge** (owner, 2026-11-24;
  `sidewaysDwell.ts`). Passing through shows the ordinary line, so a block
  dragged along a column no longer becomes a column. Applies to both
  sideways drops, a new column and a layout beside a block. No timer: the
  browser repeats dragover while the pointer rests. Turned down: a narrower
  edge (the edges are already 16px, and a narrower one is harder to hit on
  purpose).

---

## 2026-11-23 — The Umbrel store is updated only when the owner asks

Owner: "No I mean only build store version when I ask". Since 2026-11-12 every
release opened a store pull request and closed the one before it; with several
releases a day that was a pull request the owner did not want each time.
Replaces "Each release proposes itself to the Umbrel store" (2026-11-12).

- **The store job moved out of `release.yml` into `umbrel-store.yml`,
  started by hand** (`workflow_dispatch`), with an optional version that
  defaults to the latest release. A release no longer touches the store.
- **It still closes older open `nigari-<version>` store pull requests**
  (2026-11-12, "A newer Umbrel store pull request closes the older ones").
- **Without `UMBREL_STORE_TOKEN` the run now fails.** In a release a missing
  store update must not fail the release; here the store update is the whole
  point of the run, so a silent pass would mislead.
- Rejected: a version input on `release.yml`'s own `workflow_dispatch` (a
  manual release run would build and publish a new release too); a store pull
  request only every Nth release (still not when the owner asks).

---

## 2026-11-23 — BlockNote's pointer handling is corrected by swapping two plugin-view methods (#825, #826), and a drop commits the line it showed (#820)

- **#825 and #826 swap one method each on BlockNote's plugin views**
  (`web/src/blockNoteGuards.ts`): the table handles skip a database's table,
  and the side menu asks `editorOwner.ts` which editor is on top under the
  pointer. Both views call these methods through `this.<name>` and remove
  their listeners through the same property, so a swap is used on every call
  and cleaned up with the editor. The views are not exported; they are found
  among ProseMirror's `pluginViews` by the method they carry, and the
  development build warns when one is missing after a BlockNote upgrade
  (`block-guards.mjs` fails then too). Turned down: stopping the events
  before BlockNote sees them (`sideMenuHold.ts` records why: other code
  listens to the same mousemove, and Playwright no longer saw a drag start);
  stopping mousemove and mouseup at the database block (ProseMirror finishes a
  text selection on a mouseup that would then never come); rendering the peek
  before the page in the DOM so it wins BlockNote's tie (it changes the Tab
  order and what a screen reader reads first); a patched copy of BlockNote
  (nothing else is patched, and an upgrade would drop it silently).
- **A drop commits the target the line showed** (`blockDrop.ts`). It used to
  decide again at the drop from boxes read then. While a column opening was
  still closing, the layout sat 19px to the right, so a block dragged up a
  column's edge past a database dropped as a new column while the line showed
  it under the line above (measured). Only a drop with no dragover before it
  is decided at the drop. Turned down: waiting for the opening to settle
  before the drop (a drop cannot wait), and reading the boxes on every
  dragover (SC-003's per-step budget).

---

## 2026-11-23 — Every pull request says what the code graph showed, and a check holds it to that (#926)

- **A `## CodeGraph` section in every pull request, checked by its own
  workflow** (owner, 2026-11-23, "I guess"). #907, #920 and #922 were opened
  by project threads that clone after the session starts, so the SessionStart
  hook never built the graph and nothing said so. The rule existed only as
  instructions (AGENTS.md, `.claude/rules/codegraph.md`, handoff rule 36);
  "Derive, do not remember" asks for a check. Turned down: leaving it to
  instructions and to the coordinator reading each PR (it was missed three
  times), and a step in `ci.yml` (it does not run when only the description is
  edited, so a fixed description stays red until the next push).
- **Placeholder and near-empty sections fail too**: the template's comment, an
  empty section, "n/a", or under 30 characters. A change to docs only passes
  by saying so. The heading may read "CodeGraph" or "Code graph".
- **Bots and outside contributors are not asked**: a bot author, or any author
  GitHub does not mark as owner, member or collaborator (a first contribution
  like #821). They have no session and no graph; a red mark would only tell
  them about our tooling.
- **Not a required check yet.** A red mark shows on the pull request; merging
  is not blocked. Like the catalogue, it is made required in the ruleset after
  it has been right on a few pull requests.
- **The check runs main's copy of the script**, so a pull request cannot
  loosen the check that judges it; only the pull request that adds the script
  runs its own. A pull request with merge conflicts gets no mark at all (GitHub
  cannot build its merge ref), so a missing mark is not a pass.

## 2026-11-23 — A phone list scrolls sideways in one piece (#906)

- **On a phone a list row stays one line and the whole list scrolls
  sideways** (owner, 2026-11-23: "I'd rather not have reflow here"). Until
  then the properties wrapped onto a second line under the title below
  768px. Turned down: each row scrolling on its own (the owner agreed to the
  recommendation against it), because the properties drift apart from row to
  row and a swipe moves one line out of step with the rest.
- **The rows are CSS subgrids of one grid, on a phone only.** That is what
  keeps a property at the same place in every row. Desktop keeps the quiet
  flex row with no column grid. ListView renders the same cells in every
  row for it: an empty tags cell when some row has tags, and one wrapper per
  property, since a compact empty value renders nothing.
- **The title is as wide as the longest one, up to 60vw**, then cut off with
  an ellipsis; tracks are max-content, never squeezed. With `auto` or
  `fit-content` the grid squeezed the title and wrapped "To do" over two
  lines instead of scrolling.
- **The other phone layouts already scroll or are not rows**: the table and
  the board scroll sideways, the gallery is a grid of cards, and the only
  other phone reflow (an agent's skill card in settings) is a form, not a
  list of rows.
## 2026-11-23 — Spec 023: a database in a document fits its content, with no card

- **No card** (owner, 2026-11-23: "Just take the contents and put that on the
  page"). The block lost its border, radius and background, and inside a
  document the views lost the full page's 48px sides and 40px foot, which were
  the indent and the empty band in the owner's screenshot. Selection still
  shows: it is BlockNote's outline on the block, not the card's border.
- **25 rows, then Show more, by 25** (owner, "accept your proposal"), for a
  table, list and gallery. Turned down: no limit (a long database pushes the
  rest of the document out of reach) and a fixed height with scrolling (what
  was asked to go). Steps rather than "Show all": one press on a huge database
  must not draw every row at once. The gallery is included without being
  asked: the same problem, and one rule is easier to predict.
- **A row made from the embed is drawn after the 25** (New, a row's +,
  Duplicate; every one made in the visit), alone, not with every row before
  it: the first version drew all 121 rows of a 120-row table to reach the new
  one (found by `embed-fit.mjs`), and kept only the last one made (code
  review). The cut never splits a tree of sub-items, and a keyboard move steps
  only among the unbroken first rows, so it never jumps over rows not drawn
  yet.
- **A board keeps its capped height** (owner): its columns scroll on their own,
  which needs a height.
- **The row gutter hangs into the page margin** on a desktop, so the grid lines
  up with the text. On a phone the margin is 18px, too narrow for the 52px
  gutter: the table reaches the screen's edge and the grid starts 34px in.
  Turned down: hanging it out anyway (a tapped row's handle was off the
  screen), and dropping the handle in a document on a phone (the owner chose
  a handle on the tapped row for spec 022).

## 2026-11-23 — Spec 022 PR 2: the row's handle, +, menu and keys

- **A drag in a sorted view drops just the person's own sort** (owner,
  2026-11-23). The rows are drawn in their own order the moment the drag
  starts, so the line shows where the row really goes; the bar offers Reset
  and Save for everyone, and the shared sort stays. Turned down: removing the
  view's sort for everyone (one person's drag would change everybody's
  view), and refusing the drag in a sorted view (the commonest table is a
  sorted one).
- **On a phone the handle shows only on the row last tapped** (owner,
  2026-11-23, over the recommendation to show it always). The tap keeps its
  old meaning; hidden buttons take no touches, and the tap that shows them is
  not also a press on one.
- **Only top-level rows drag in a tree.** Sub-items come from a
  self-relation, and their order under a parent is the relation's array, not
  `position`: a drag would change nothing on screen. Their grip opens the
  menu only.
- **A board card's menu is the row's menu.** Drawn from `rowActions.ts`;
  "Open in new tab" moved under Open in › with the peeks. The card keeps Move
  to a column and leaves out Add row below and Edit property, each with its
  reason in `rowActionReasons.ts` (a card edits nothing in place).
- **The drop line is painted on the rows, not through React.** With it in
  state, a 300-row table was drawn again on every gap change: 37 ms of script
  a step in Chromium. Now React hears only the start and the end of a drag:
  0.5 ms script, 0.6 ms layout, 0.3 ms style a step.
- **The menu says "Edited {time}", not "by {name}"** as research R6 planned.
  A person's edit to a property is recorded nowhere with its author, so the
  newest activity entry named whoever commented on or created the row (code
  review). The time is the row's own `updated_at`, which a move leaves alone.
- **A sorted view's rows move only where the sort can go as the person's
  own** (code review). An embed without a place for personal state would
  have dropped the sort for everyone on the first move of a drag; there the
  rows do not move while the view is sorted.
- **`mod+/` and `mod+shift+↑/↓` work on the row holding the focus**, and are
  listed in the shortcut sheet whenever a table is on screen. On a layout
  where `/` needs Shift (German), `mod+/` is not reachable; the handle and the
  right-click still are.

---

## 2026-11-22 — Spec 022 PR 1: a row is placed by its neighbour, one order per database

- **One order per database** (owner, Q1). A row's place is its page's
  `position`, shared by every view without a sort. A view keeping its own
  order, with a "change everywhere" choice, is #870 (owner: later). Room is
  kept for it: both doors already accept a view id and check it against the
  database's views, which is where #870 will decide whose order a move writes.
- **By neighbour, not by number.** `POST /api/pages/{id}/place` and the MCP
  `update_page`/`create_page` take `after` or `before` a sibling's id; the
  server finds the row on the other side and writes the midpoint. Turned down:
  the browser sending a raw `position` (the sidebar's way), because next to a
  filter's hidden rows the browser cannot know the database's neighbours, and
  an agent has no positions at all. Turned down: renumbering every row on each
  move (one write per row). Ties and gaps too small are renumbered 1…n inside
  the same transaction, the rare path.
- **A move is not an edit.** `updated_at` stays, so "last edited" does not
  change because a row was dragged.
- **One activity entry per act.** The REST door logs `reorder_page`; an
  agent's call is logged by `mcpCall` like every tool call. `placePage`
  logging too would have recorded each agent move twice.
- **The + and Duplicate land next to their row.** Create checks the anchor
  before inserting, so a refused anchor leaves no page behind; a duplicated
  database row goes right after its source by both doors.
- **No new index** (constitution VII). 10,000 rows: p95 6.9 ms, inside the
  8 ms write budget, once the neighbour read became two short reads instead
  of reading every sibling (25.5 ms).
- **Ties are broken by the id everywhere.** Two rows with the same position
  and created_at (a copied database) were in the table's order only by chance;
  every query that shows rows now ends on the id, as the move does, so "next
  to" on the server is "next to" on the screen (found by review).
- **Created means created.** If the anchor goes to the trash between the
  check and the placing, the new row stays at the end instead of the request
  failing after the row exists (a retry would make a second one). A page
  placed as it is created or duplicated announces only `page.created`.
- **"Move to" another database** is not part of this (owner, Q2): #869.

---

## 2026-11-21 — Spec 021 PR 2: a block dragged sideways makes a column, up to four

- **Where a sideways drop is offered** (owner, Q1 and Q2). At the left or right
  edge of a column a dragged block opens a new column there. A row of two opens
  one at any edge; a row of three only at the right edge of its last column;
  a row of four takes no more. At the left or right edge of an ordinary
  top-level block the two go side by side in a new two-column layout, as in
  Notion. Not beside a list item (its edge belongs to the bullet), not beside
  a block inside a column, and not with a whole layout dragged.
- **Not under 480px of editor width** (FR-010). The editor keeps columns side
  by side on a phone, so a column there would be a few letters wide; only
  print and the shared page stack them. Turned down: offering it and stacking
  the result, which would show something other than what was drawn.
- **The opening is drawn through the layout's own `<style>`** (R3): an empty
  grid track grows from 0 to the new column's width in 150 ms, and not at all
  under reduced motion. The drop line stands in the empty track.
- **Widths** (owner, Q3, plus two defaults). The largest group of columns
  within 1% of each other shares its room with the new one; the others keep
  theirs (40/30/30 → 40/20/20/20, 50/50 → 33/33/34). With no two alike, all
  shrink in proportion. A column under 15% after either is not drawn that way:
  everything shrinks in proportion, and if one is still under 15%, the columns
  become equal. Whole percents summing to 100, leftover points to the largest
  remainders. A column emptied by a drag closes, and its room goes to its
  neighbours in proportion; a layout left with one column unwraps back into
  plain blocks, so no one-column layout is left behind.
- **Four columns everywhere, not only in the editor** (R5): the shared page,
  the HTML export, Markdown import (a fifth section joins the fourth) and the
  MCP tools read 2 to 4. An older version reads a count of 4 as 2 and wraps the
  extra columns below, losing nothing: that goes in the release notes.
- **A drop is all or nothing** (found by review). The dragged blocks are taken
  out first and the layouts they leave are closed, so a drop that then finds
  no place, such as a column dropped just above its own layout which the drag
  has just unwrapped, lost the blocks. The drop above an unwrapped layout now
  lands above the blocks that replaced it, and any drop that still finds no
  place throws inside BlockNote's `transact`, which then dispatches nothing.
- **The left margin reorders, it does not make columns** (found by review).
  The left edge zone starts at the block's own left edge, because the margin
  left of it is where the drag handle is: a block moved straight down from its
  handle offered "side by side" on every row. The right edge stays open past
  the edge; nothing is dragged from there.
- **More than four is drawn as four** by the server's readers, as the editor
  draws it; they had drawn 2 (found by review).
- **Safari was not tried.** Grid track transitions are supported there from
  18; the browser tests run in Chromium only.

## 2026-11-21 — Spec 021 PR 1: nigari decides where a dragged block lands, and draws the line itself; the column layouts move to the block menu

- **One decision for the line and the drop** (`dropTarget.ts`, spec 021 R1/R2;
  #809, #824). Both come from the boxes of the lines on the page: before the
  first line whose middle is below the pointer, or after the last one; over a
  columns layout, inside the nearest column. A drop on a column's first line
  makes the block that column's new first line instead of a new column.
- **The line is nigari's, not BlockNote's, for a block from the handle.**
  Turned down: handing the decision to BlockNote through `computeDropPosition`
  (the plan's first idea). BlockNote draws its line from a ProseMirror position,
  and the position before a column's first block reads as "after the previous
  column", so the line still showed in the column to the left however right
  the position was. BlockNote's line stays for text dragged inside a line and
  for files.
- **The drop is taken over in a capture listener**, not ProseMirror's
  `handleDrop` prop: ProseMirror asks `handleDrop` only when the pointer is over
  a text position and gives up silently elsewhere (the gap between two
  columns), where the line had shown a spot. The block moves through
  BlockNote's block calls, so its id, comments and children go with it. A copy
  (Alt, or Ctrl off a Mac) and a block from another editor stay ProseMirror's:
  only the editor the drag started in takes it over, because BlockNote hands
  the dragged blocks to every editor on the page (found by review). A layout
  inside a column is one line to the decision, and a layout is never dropped
  into another layout's column; both would make a column by accident (#824).
- **The layout bar goes; the layouts move to the block menu.** The bar took
  a line of its own above every columns block, 23px measured, empty unless
  hovered. The owner asked to "make it overlap … instead of having it take up
  space", so it was first built floating over the block's top right corner.
  Shown, it covered the end of the line above, and a tap there hit a preset
  (found by review). The owner's answer: "Perhaps just remove it and add the
  functions in the options menu for the columns block". So the bar is
  removed, and the five layouts are a "Column layout" submenu of the block
  menu (built like BlockNote's own Colour item, with its own icon). A columns
  block has no handle of its own (BlockNote's side menu picks the column's
  first block), so the item shows in the menu of every block inside a layout
  and changes the nearest layout. The block menu opens only under a pointer
  or a tap, so the layouts are also / menu entries while the caret is in a
  layout: the keyboard reached the bar with Tab (found by review). A tap on a
  phone shows the handle (tested). Turned down: the floating bar; a bar in
  the page's right margin (a phone has none).
---

## 2026-11-21 — The starter page carries the nigari mark; merged branches stay deleted

- **Starter page icon** (#815, owner: "replace the salt icon on the default
  start page"): a new instance's "Welcome to nigari" now has nigari's mark
  (`/logo.svg`, an image icon) instead of the 🧂 emoji from salt.md, and its
  first line no longer ends in 🧂. The admin's test mail lost its 🧂 too.
  Claude's default, stated in the pull request: the mark rather than another
  emoji or no icon, since it is the one image that says nigari. Existing
  instances keep their starter page as it is: it is the person's page now.
  Found by review and fixed with it: a downloaded HTML export pointed the
  icon at `file:///logo.svg` (now the instance's address, as links are);
  the Markdown heading printed `/logo.svg` as text (#828, folded in because
  this change put it on every new instance: only an emoji goes in a
  heading); `logo.svg` joins the files sent with `no-cache`.
- **The favicon itself was already the new mark** in every file since v2.1.18
  (2026-11-09). An instance on an older release, Safari's own icon cache, or
  the Umbrel store's tile icon (in the store repository) can still show the
  old one; findings on #815.
- **Merged branches are not recreated** (owner, 2026-11-21: "Yes"). The
  handoff's rule 9 had each merged branch fast-forwarded back; it only
  refilled the branch list. The steward skill says so.

---

## 2026-11-20 — Dragging blocks, first part (#808, #809 line, #811)

Research in #812 (measured, with the causes). What this part decides:

- **The handle holds still while the pointer is on it** (#808), through
  BlockNote's own `freezeMenu`/`unfreezeMenu`, thrown on a pointermove onto
  the side menu and released on the first move off it (`sideMenuHold.ts`).
  The cause was nigari's own columns block: BlockNote's paid one has a
  hit-test fix ours does not get. Turned down, each tried and measured:
  widening the columns' hover area (BlockNote's right-edge check then
  landed in the next column); swallowing the mousemove (Playwright, and
  any other listener, no longer saw a drag start); holding on
  pointerover/pointerout (a stray pointerover after every drop froze the
  handle again). Bringing back `xl-multi-column` stays rejected.
  After `/code-review`: each editor holds only its own handle (a peek beside
  a document is a second editor, and freezing its menu threw); while the
  block menu is open the hold lets BlockNote own the freeze and picks it up
  again afterwards; a finger is left alone (a touch sends no move to release
  it). The decision is a pure function with `check-sidemenuhold.mjs`.
- **Handle size B** (owner, from a picture of A/B/C): 20×24 buttons, an
  18px icon, in the muted text colour (4.88:1 light, 4.99:1 dark;
  BlockNote's was 1.49:1 light). Tokens `editor.side-menu.*`. The colour
  is set on the two icons only, not through BlockNote's
  `--bn-colors-side-menu`, which also colours the empty-line placeholder,
  the nesting guides and the table handles (found by review).
- **The drop line is the focus colour, 2px** (owner: "All ok" to the
  picture). BlockNote's `#ddeeff` was 1.13:1 on the light page. The colour is
  `var(--color-focus)` passed to BlockNote directly, because a component
  token that aliases a themed role is flattened to its light value by the
  token build.
- **#810 (slow in Safari) stays open.** Per drag step under 2 ms in WebKit
  and Chromium, with or without a database view and with or without the
  `:has()` rules; not reproduced. The owner tries again in Safari with the
  visible line; an unseen line can feel like a stuck drag.
- **The wiki said a sideways drop makes columns.** It never did in nigari
  (that was the paid block); corrected, with #824 and the line/drop mismatch
  named as not right yet.

---

## 2026-11-19 — Spec 020 PR 4: what stays a raw button, and how the check knows

- **Only BlockNote's own controls are marked.** The 8 buttons `blocks.tsx`
  renders inside BlockNote blocks carry `button-ok: <reason>`. The marker
  goes in a comment on the button's line or the line above, and
  `check-tokens.mjs` counts it apart (`markedButtons`, budget 8). A marker
  without a reason fails. A marker in a string, a marker that would also
  excuse the next button, and `token-ok` on a button do not count (found
  by review). Turned down: marking the leftovers inside cards and rows
  (the owner's Q4, "A").
- **The other 80 wait for #763**, listed there by file and line and
  grouped by kind: cards, tree and list rows, result rows, pickers and
  property cells, chips, tabs and bars, controls on an image. Four more
  are invisible to the check because of #805 (`accept="image/*"` read as a
  comment). Fixing that raises the measured count, so it is the owner's
  call on a check.
- **Tooltips go above every layer** (`layer.tooltip` 1000 → 1300): the
  anchored icon picker sits on `top` (1200) and hid its own trash
  button's tooltip.
- **The page's Emoji / Cover / Description** are low, small Buttons in the
  button typeface. Before, they were soft grey chips; Claude's default.

---

## 2026-11-19 — Spec 020 PR 3: Tabs, ToggleGroup, and the role choice's rank colours

- **The role choice keeps its rank colours** (owner, option **1**, after a
  picture of both). The workspace role row (No access / Viewer / Member /
  Admin) fills the chosen role in its level's colour, grey to amber as the
  role reaches further. It is a `ToggleGroup` whose items take `rank`, and
  the colours are spec 019 roles (`color.rank.*` on the stone, blue, green
  and orange palettes, white text checked by the token build). Turned down:
  the one tint for every choice (2), which showed "No access" in raspberry,
  the opposite of what it means; leaving the row hand-built for #763 (3).
- **Tabs and ToggleGroup own their arrow keys** (`data-nav-skip`). nav.ts's
  way in took ArrowRight from the settings tabs and moved focus behind the
  dialog: it does not count a `ui/Dialog` as open. That wider problem is
  #802; the parts opt out with the attribute nav.ts already reads.
- **The library, the template gallery and the icon picker load on demand.**
  The new parts put the main chunk 4.3 KB over its cap; loading three
  screens that open on request brought it 12 KB under. Turned down: raising
  the cap (the owner's call, rule 33).
- **Not moved, with the reason in #763:** a database's view tabs (per-tab
  double-click and right-click, and Add view in the same row: `ui/Tabs`
  would need per-tab events and a trailing slot for one row) and how an
  agent connects (two-line choice cards, not a row of buttons).
- **Beyond the plan's list:** the notes list's All / Untagged (Tabs) and the
  icon picker's Lucide / Material (ToggleGroup) are the same kinds of row and
  moved too. The login switch was on the plan's Tabs list, but it is one
  button: a link-emphasis `Button`.

---

## 2026-11-18 — Spec 020 PR 2: where the class buttons' mapping did not say

Plan R1 maps `btn`, `btn primary`, `btn danger` and `btn dialog-close` onto
the Button's properties. Moving every class-built button turned up cases it
did not cover. Claude's defaults, each one property value to change:

- **A link that looks like a button** (sign-in, the OAuth providers, the
  calendar link, a file download) uses a new `href` on `Button`, which
  renders a real `<a>`. Turned down: Base UI's `render={<a/>}` with
  `nativeButton={false}`, which puts `role="button"` on the link, so a screen
  reader calls a link a button; and leaving the links on the old `.btn`
  rules, which would have kept them alive.
- **A toolbar button that shows something is set** (Filter, Sort, Group) is
  medium in the primary tone. Turned down: `pressed`, which makes it a toggle
  button for a screen reader while it opens a menu.
- **The page's toggles** (comments, structure, favourite, private) are
  `pressed`, with a name that does not change. Turned down: names that flip
  with the state ("Remove from favorites") beside `aria-pressed`, which the
  review found read as two opposite states. Favourite and private lose the
  gold they had borrowed; the filled star and the closed lock still show the
  state. Share opens a panel, so a live link is the primary tone, not pressed.
- **New ▾** stays one shape: two Buttons whose group squares the inner corners
  and draws the hairline. Turned down: a split-button property on `Button`
  for one place.
- **The Connect buttons of mail sign-in** lost their faded look while OAuth is
  not set up: they are ordinary buttons whose click says what to set up first,
  now reachable by keyboard. Turned down: `disabled`, which would swallow the
  click that explains why.
- **A class that hides a Button** (`.menu-btn`, `.topbar-wide-only`,
  `.collapse-btn`) names `.ui-button` too, because `Button.css` loads after
  `styles.css` and its `display` won otherwise (found by review).

---

## 2026-11-17 — Spec 019: the palette step table, as built

Building spec 019 changed its R1 table in three places, each measured
against today's colours (before/after of every colour variable):

- **Step 0 (white, f = +1)** added: cards and the dark pill's hover are pure
  white, which no fraction below 1 gives.
- **Step 100 at +0.91** instead of +0.905: at +0.905 the light sidebar came out
  a hair darker and light muted text fell to 4.48:1 on it (the build's
  contrast check refused it). The measured fraction of today's sidebar is
  +0.907, so +0.91 fits as well.
- **Step 450 (+0.2)** added: every dark chart colour sits at +0.2 from its
  light one. With only 400 and 500 the nearest step moved each by 0.08 in
  lightness (visible); 450 fits all thirteen within 0.001.

Light accent and danger are exactly as before (each is its palette's 500);
every interface colour moved by at most 0.015 in lightness, chart shades by
at most 0.022.

Two choices beyond the plan:

- **The neutral roles keep their names** (`color.surface.*`, `color.text.*`,
  `color.border.*`, `color.hover`, `color.active`, `color.pill.*`): they were
  already named by role, so they were pointed at `stone`/`slate` rather than
  given new names with the old ones as aliases. Accent and danger got new
  role names (`primary`, `destructive`) because those are what spec 020
  builds on; `--accent`, `--danger` and `color.accent.*` are aliases.
- **The chart backgrounds** (only the frame of Save chart as) get four soft
  palettes of their own, `frame-orange`, `frame-blue`, `frame-red` and
  `frame-yellow`, each with today's frame's hue and chroma (0.019–0.04), at
  100 (light) and 850 (dark). The owner chose this (**B**, 2026-11-18) after
  a side-by-side picture: the dark frames match today's within a few units
  per channel. Turned down: **A**, the nearest step of the chart hue
  palettes, which turned the dark frames deep brown, navy and maroon (a
  step keeps its palette's chroma); keeping them as hex (no hex in the role
  tier, FR-003).

A translucent role names its step and an opacity
(`io.github.neatlittlemacapps.nigari.alpha`), because DTCG cannot put an alpha
on an alias. Turned down: writing those colours out again as hex (they would
no longer follow their palette).

---

## 2026-11-17 — Spec 018: a view still named after its layout takes the new name

The UX audit of spec 018 found tabs reading "Table" over a calendar, and a
second "Board" beside the board, because FR-002 kept the name. The owner
chose **A**: a view whose name is still its layout's default takes the new
layout's name; a name somebody chose stays. "Default" is either spelling a
new view gets: the capitalised type set_view gives ("Board") or the
interface's name in the person's language ("Bord" in Dutch). One rule in
switchViewLayout and switchLayout, held by the shared cases.

Turned down: **B**, always keeping the name as FR-002 said (no work, the
misleading tabs stay); renaming always (a chosen name such as "Open tasks"
would be lost).

Also from that audit, left to their own issues: every toast looking like an
error, with dark-mode text at 2.57:1 (#744), and the confirm dialog taking
no focus (#745).

---

## 2026-11-17 — Spec 017's speed target (SC-003) becomes "no noticeable delay"

The owner chose **A**: SC-003 no longer asks for the comment list to stay
within 10% of its time before reactions, but for no delay a person can
notice. Measured on 200 comments (`BenchmarkPageComments`): 0.46 ms before;
after, 0.58 ms with no reactions and 1.8 ms with three on each. The cost is
reading one row per reaction; the network round trip around it takes far
longer.

Turned down:
- **B, a stored per-comment summary of the reactions** (who, with what),
  kept up to date on every react. A plain count would not do: the chips
  need the names and whether you reacted. It would save about 1 ms at the
  price of the same facts stored twice, which can drift apart.
- **C, keeping 10% as written**, a target the code does not meet.
- **Loading reactions after the comments, with a skeleton**: a second round
  trip makes the total longer, and a skeleton shown for a few ms reads as
  flicker. Worth it only for threads of thousands, where loading the list in
  batches would be its own issue.

---

## 2026-11-16 — Spec 017: comment edits and reactions, where the plan left room

Choices made while building spec 017, beyond research R1–R7:

- **A read gate as well as the three the plan named.** `commentForRead`
  (`canRead` and `credentialMayEnter` on the comment's own page) serves
  `history` and the versions route, and the write gate builds on it, so a
  caller who may not read the page gets "comment not found" before any
  question of writing. Turned down: checking read rights in each handler.
- **`comments` actions are writes unless they are `list` or `history`**,
  an unknown action word included. Turned down: listing the writing actions
  (the old way), where a new action left off the list would be open to a
  read-only token.
- **The list stays two queries.** Measured on 200 comments
  (`BenchmarkPageComments`, this container): no reactions 0.46 ms before,
  0.58 ms after; three reactions on each 1.8 ms. Folding the reactions into
  the comment query as a JSON column per comment measured the same with
  reactions and 0.69 ms without, so it was dropped. SC-003's "within 10%"
  is not met with reactions; the absolute cost stays under 2 ms. Whether to
  keep that target is for the owner.
- **An edit over MCP writes one log entry**, `comment.edit`, like the REST
  route, and not also the generic `comments` entry every MCP write gets.
- **Viewers see no Resolved, Edit or Add reaction**, and see reaction chips
  they cannot press. The panel now takes `canWrite`. Before, a Viewer was
  shown Resolved and the action failed silently.
- **REST takes reaction keys only; MCP takes the key or the emoji.** As R2
  planned; the emoji matches with or without its variation selector.

---

## 2026-11-15 — Spec 016 PR 1: how a status is built where the plan left room

Choices made while building the status property, beyond research R1–R11:

- **A new row's To-do default is filled after the door stores the row**
  (`fillStatusDefaults`), not merged into the props before the insert as R4
  planned. The doors merge a template, a view's pin and the caller's values
  in different orders; filling only what is still empty afterwards lets all
  three win without each door having to order the merge the same way.
  Turned down: the planned `withStatusDefaults(schema, props)` before the
  insert (it would have to sit at a different point in each door, and a
  template's value is only known after the copy).
- **A multi-select converted to a status keeps its rows as stored**
  (`["id"]`), with every reader taking the first value. Turned down:
  rewriting the rows to a scalar at conversion. Filters already match an
  array element like a scalar, and the type change stays non-destructive
  (Q23), as every other type change is.
- **An option sent without a group keeps the group it has.** Only a status
  whose options carry no group at all (new, or converted) is guessed and
  gets its empty groups filled. Turned down: guessing every option without a
  group, which would move an agent's renamed "Blocked" back to To-do.
- **Rows without a status sort last in both directions**, like a select's
  empty rows. Turned down: one CASE sorted as a whole, which put them first
  when descending.
- **A conversion refused because rows hold two values has its own code**,
  `status_rows_hold_several`, with the row count. Turned down: sharing
  `invalid_status_options`, whose sentence (groups, names) never mentions the
  rows.

---

## 2026-11-14 — One session at a time; the handoff is a pinned issue edited in place

Two sessions acted as lead at once (a scheduled check-in woke an old one) and
their handoff pull requests collided (#638 against a drafted 23rd file). The
handoff file had also grown to ~140 corrections plus live state (branches,
open pull requests) that GitHub tells better and that went stale.

- **One session works at a time, and the handoff is a pinned GitHub issue
  ([#643](https://github.com/neatlittlemacapps/nigari/issues/643)) edited in
  place**, holding only what GitHub cannot tell: rules, preferences,
  corrections, half-made decisions. Live state is read at session start
  (owner: "A").
- Turned down: **B**, a slimmer handoff file with one session (still a file
  changed through pull requests, so it still collides and goes stale, and
  each handoff is a release); **C**, only one session, keeping the file (the
  file is the part that grew and drifted).
- `docs/handoffs/handoff-nigari.md` is removed (owner: "Remove"); git history
  keeps it. `handoff-saltmd.md` stays as the pre-rename history.
  Rule 31's "the handoff file goes to `main`" no longer applies.

---

## 2026-11-13 — Each kind of content lists its actions once; menus are built from the list

The owner asked whether the code graph keeps track of which actions belong to
which kind of content, to avoid menus growing wild. It does not: it shows
where menus are and which functions they hold, not what belongs in them, and
`check-menu-icons.mjs` only keeps one icon per function. The same content
already offers different actions in different places: a page's ⋯ and its
sidebar row name 12 and 11 functions and share 2 (Move to trash, Export
Markdown); a property has a column-heading menu (move, hide), the Edit
properties dialog (rename, type, delete), and spec 015 was about to add a
third set.

- **One action list per kind of content in `web/src/actions/`**; every menu
  acting on that content is built from it, and a place that leaves an action
  out says why in the list (owner: "B"). Properties first, in spec 015 (the
  row's page and the table's column heading); pages, rows, views and the
  rest in a later spec (#604).
- **Actions are grouped by what they relate to; a group of more than 3
  related actions gets its own submenu**, a group of 3 or fewer stays on the
  first level behind a separator, and a choice among values is a submenu
  (owner: "not all ends up on one big level 1", then "I would not limit to
  7 specifically. I would try to assess the number of related items. If
  those go beyond 3 for example, they might earn their own menu.").
- **Guidelines**: a **Content actions** row in `.specify/memory/surfaces.md`
  (every later plan answers it) and a paragraph under Menus in
  `.claude/rules/frontend.md`; `check-content-actions.mjs` comes with spec
  015's build.
- **Turned down**: a spec for every content type before #582 (A: #582 waits
  on a large refactor of menus that work); only a registry row and a report
  of differences (C: writes the problem down without fixing it); a first
  level of at most 7 entries (Claude's first proposal, replaced by the
  owner: the size of a group decides, not a cap); a submenu for every pair
  of actions (two clicks for common ones).

---

## 2026-11-13 — The Docker and Podman volume is called `nigari-data`

Reverses one line of the 2026-10-29 rename entry below ("The compose and Quadlet
volume keeps the name `salt-data`"). The owner read `-v salt-data:/data` in the
README and asked why the product's own install command still said salt (#577).
An explanation under the command did not stop the question; a new user would
ask the same.

- **`nigari-data` in the README, the wiki, `docker-compose.yml` and
  `deploy/nigari.container`** (owner: option B). The wiki's self-hosting page
  gains "An install that uses `salt-data`": keep the old name in your own
  command, or copy the data across once (stop, copy, check, then remove the old
  volume), with the Compose prefix (`nigari_salt-data`) spelled out, and what
  to do after starting on an empty volume by mistake (remove it before
  copying, so the empty database's files are not mixed with yours).
- **The copy was tried, not assumed** (2026-11-13, image 2.1.28): an account
  made on `salt-data`, the documented stop and `alpine cp -a`, then nigari on
  `nigari-data` signs that account in (200), files still owned by uid 1000.
- **The cost, accepted**: an install that reruns the new compose or Quadlet
  file without reading the note starts on an empty workspace. Its data is
  untouched in `salt-data`. Installs made from the README since v2.0.0 are the
  ones affected; Umbrel and the binary installs use no named volume.
- **Turned down**: keeping `salt-data` (A: the question keeps coming); renaming
  only the typed `docker run` lines and keeping it in the compose and Quadlet
  files (C: "salt" stays in the files people read); compose's `name: salt-data`
  under a new key (turned down in spec 011 too: it still names the old volume);
  having nigari find the old volume itself (a container cannot see other
  volumes).

---

## 2026-11-14 — A personal view edit that the browser fails to send is sent again on the next open (#594)

A filter or sort edit waits 400 ms before it is sent, and when the page leaves
first it is sent with `keepalive`. Measured on `main`: after a reload straight
after an edit the server received no request at all in 7 of 14 reloads (its own
log showed none), so the person's own filter came back as the shared one.

- **The edit is also written to the browser's storage when the page leaves**
  (`nigari-view-outbox`, `viewStateOutbox.ts`) and the next open of that
  database in this browser shows it and sends it again; sending the same state
  twice changes nothing, so the entry does not need to know whether the first
  request arrived. An entry lives one minute: it is for the reload or the link
  that follows the edit, and a person who signs in as someone else on the same
  browser must not hand them a filter.
- Rejected: `navigator.sendBeacon` (POST only, and the state's route is PUT);
  sending every keystroke at once (a request per character of a filter
  value); a longer wait before leaving (the person feels it); fixing it in the
  browser's networking (not ours).
- A regression test makes the loss happen in the page (`personal-view-outbox.mjs`)
  because a request made while the page unloads is not visible to the test
  driver.

---

## 2026-11-12 — A newer Umbrel store pull request closes the older ones

The release job opens one pull request per release on `yokogaki-umbrel`, and
left an older one open "until the owner merges or closes it". All of them
change the same three lines (version, release notes, image pin), so merging
one made every other open one conflict: the store's #3 (2.1.25) could not be
merged after #2 (2.1.24) was.

- **The job closes every other open `nigari-<version>` pull request on the
  store when it opens its own**, with a comment pointing at the new one.
  Their branches are left alone. The newest always carries the latest version,
  so nothing is lost by closing the older ones.
- Rejected: one standing branch rewritten each release (a force-push to a
  branch the owner may be reviewing, and the pull request's history lost);
  rebasing the older ones (the same three lines, so a rebase is a rewrite);
  leaving it to the owner to merge in order (the owner merges from a phone,
  and the next release was already open by then).
- Only branches named `nigari-` and a version are touched, so a pull request
  someone else opens on the store is never closed.

---

## 2026-11-12 — A database in a document: how its views are kept and shown (spec 014 PRs 2 and 3)

The owner's model (2026-11-03) is in `specs/014-embed-own-views/`; these are
the choices made while building it that the spec leaves open.

- **The interface holds the embed's views as the block's `local` string and
  asks `embedViews.ts` for the next one.** One place knows what an old embed
  becomes: opening another tab of an old embed rewrites only its open view,
  and the first change to a view writes the new shape. Rejected: converting
  when a document opens (opening would write to the document and show up in
  its history); a separate `viewSource.ts` as the plan named it (there is no
  second source to hide once the list is one string; `saveViews` in
  `CollectionView.tsx` is the one switch).
- **The views lock is the database's and does not touch an embed.** An
  embed's views are the document's, and the server's `set_view` with
  `embed_id` never calls `checkViewsUnlocked`; the interface follows it, so
  a locked database shows no lock marker in a document. Rejected: letting
  the lock reach embeds (a person who may edit the document could not lay
  out their own page because someone locked a database elsewhere).
- **A new row in an embed's view sends the view's finished filters, not a
  view id.** The server has no such view; the filters travel and it pins
  from them (`pinsForFilters`). Unfinished conditions stay out, as in the
  rows query, or a half-typed one would make the row "not match".
- **The tab strip of an embed scrolls inside itself above phone width, and
  its ＋ stays at its end.** From four views on the toolbar ran past the
  embed and took New with it (found by `ux-ui-audit`, measured 45px outside
  a 788px embed). Rejected: wrapping the toolbar to a second row (it would
  push the text below the embed down every time a view is added).
- **A copy of a database view is named "Copy of {name}"** (owner,
  2026-11-12, asked because a copy kept its name and an embed could show two
  tabs called "Table"). The interface uses the existing "Copy of {name}"
  string; an agent's `copy_of` does the same unless it passes a name. An
  embed made by `embed_database` with a `view_id` keeps the view's own name:
  it is the embed's only view, not a second one beside the original.

---

## 2026-11-12 — Each release proposes itself to the Umbrel store

Owner: "2", choosing automatic over moving the pin by hand. The store pinned
2.1.15 while `main` had released 2.1.21; nothing moved it, and by hand it was
forgotten.

- **A job after the release opens a pull request on `yokogaki-umbrel`** with
  the new version, release-notes link and index digest. The owner merges it,
  so what reaches Umbrels is still the owner's call. Rejected: pushing to the
  store's `main` directly (every daily release would reach every Umbrel
  untested); moving the pin by hand (forgotten, as shown).
- **nigari's own `umbrel/` copy keeps its first pin.** A commit to `main` is a
  release; a release that committed the new pin to `main` would release
  again, forever. Rejected: a `[skip release]` marker (one more rule in the
  release workflow, for a copy nobody installs from).
- **It needs a token the owner makes** (`UMBREL_STORE_TOKEN`, fine-grained,
  that one repository). Without it the job passes and says so: a missing
  store update must not mark a release failed.

---

## 2026-11-12 — One branch per pull request; no work that collides with an open one

Owner: "ok", after asking "why do we keep working on the same branch. Is that
normal?" and after the conflict between #586 and #587.

- **One branch per pull request, named after the work.** Since handoff #14
  every cloud session was handed `claude/handoff-14` and reused it for every
  pull request, resetting it to `main` after each merge. The name said
  nothing, and a new job started while a pull request was open would pile
  onto it. The owner allowed, once for all sessions, a new branch per pull
  request even when a session is handed a fixed one. Rejected: the owner
  starting every session on a fresh branch (more work for the owner, same
  result).
- **The handoff file goes to `main`.** It lived only on the work branch.
- **A suggested task names the open pull request it must wait for**, and
  **before a pull request is offered, sessions and open pull requests are
  checked for the same files.** #586 (BoardView.tsx out of CollectionView.tsx)
  was a task Claude suggested without "start after #587 merges"; another
  session built it, it merged first, and #587's lanes were ported by hand.
  Rejected: a lock file or a label per file (nobody would keep it true);
  forbidding refactors while a feature is open (the refactor was wanted).

Written into `.claude/skills/steward/SKILL.md`.

---

## 2026-11-09 — nigari's own mark and icons, from one folder of artwork (#322)

The owner sent the artwork on 2026-11-06: the mark, a light and a dark tile,
and an animation. Every logo and icon is now drawn from `brand/`.

- **The mark is flattened.** As drawn it coloured the overlap with
  `mix-blend-mode`; a blend mixes with whatever is behind the SVG, and on a
  dark page the front shape turned black (rendered and checked in Chromium;
  the owner's dark tile showed it too). The copies draw three plain shapes in
  the colours the blend gave on white (`#A98AFB`, `#6542E8`, `#391FA2`).
  Owner: "yes". Rejected: a second, dark-mode mark (one flattened mark reads
  on both); `isolation: isolate` around the blend (fixes it in Chromium, but
  leaves every copy depending on a renderer that supports blending; three
  plain shapes depend on nothing).
- **The mark keeps its colours in both themes.** The old mark was one colour
  that took the text colour around it; the new one is drawn in colour, as the
  owner drew it.
- **Home-screen tile: the owner's lilac square**, replacing the white tile.
  Still a plain square: iOS and Android round it themselves.
- **Desktop icon: the same squares on Apple's 824 px grid**, rounded and with
  a shadow, because macOS does not round or shrink an app icon.
- **One script renders every raster** (`build-app-icons.mjs`, now including
  `favicon.ico` and the desktop PNGs); the old `desktop/build/*.svg` sources
  and the unused `desktop/icon-dark.png` are gone.
- **`check-brand.mjs`** finds every inline copy of the mark itself (six: the
  React logo, `logo.svg`, `favicon.svg`, the shared-page header, the desktop
  sign-in pages, the desktop connect screen), compares each with
  `brand/mark.svg`, requires the overlap to be clipped, refuses a blend mode
  and refuses any leftover of the old mark. A first version compared a fixed
  list of four and passed while the desktop pages still drew the old mark
  (found by `/code-review`).
- **The manifest's splash colour is the tile's lilac** (`background_color`),
  so an Android splash shows the icon on its own colour; `theme_color` is the
  light sidebar colour, as in `index.html`, replacing the old green.
- **The animation is kept, not used.** The owner wants it on the empty screen
  later, with a set of situational icons still to come; the Welcome page and
  its 🧂 icon are left alone.
- **The accent colour stays green.** Changing the product's colours to match
  the mark is a separate decision for the owner, not part of #322.

---

## 2026-11-06 — Specs and plans hold decisions, not facts the code graph regenerates

**Decision** (owner: "I just want to avoid creating a huge blob of data to wade
through", then "add the rule"): constitution IV, "Derive from code", now covers
specs and plans (version 1.3.0). They record what the code cannot tell — intent,
requirements, decisions with the options turned down, numbers measured at the
time — and do not copy what the code graph or the code produce on demand: file
lists, caller inventories, symbol counts, pasted query output, code bodies. The
plan's CodeGraph section keeps one line per query with its conclusion. A plan
artifact with nothing of its own (`research.md` without a decision,
`data-model.md` without a new entity, `contracts/` without a new route or tool,
`quickstart.md` repeating the tasks) is not written. The spec template, the plan
template override, the `/speckit-plan` skill and `AGENTS.md` carry the rule.

**Why:** the twelve specs measured 9,575 lines of Markdown on 2026-11-06, 300 to
1,350 per feature. Much of the bulk is inventory the graph rebuilds current every
session; copied into a spec it goes stale the day the code moves and buries the
decisions a reader came for. The graph answers *what the code is*, the spec
*why it is that way*; each should hold only its own half.

**Turned down:** a check that measures spec length or flags pasted listings
(whether a line is a decision or a copied fact is judgement, and a length limit
would cut decisions as readily as noise, so review holds this rule, an exception
to IV's "a rule arrives with its check"); trimming the existing specs 001–012
now (they are the record of why shipped code is as it is, and code comments and
`check-peek.mjs` point into them; a spec is trimmed when it is next touched);
deleting shipped specs (same reason).

---

## 2026-11-05 — Browser requests from another address are refused; `NIGARI_TRUST_PROXY`

Found while auditing nigari for Umbrel (owner's brief, 2026-11-05).

**Decision 1**: every non-GET request carrying a sign-in cookie, and the
live-editing WebSocket, must come from one of nigari's own pages
(`server/crossorigin.go`, Go's `http.CrossOriginProtection`: `Sec-Fetch-Site`,
else `Origin` against `Host`, and then against `X-Forwarded-Host` or the
configured public address, for proxies that rewrite `Host`). Requests with an
agent key, the machine endpoints that carry their own credential
(`/mcp/{token}`, `/oauth/token`, `/oauth/register`, `/oauth/revoke`), the two
anonymous public routes (a shared page's password, a public form), and the
desktop app's code exchange arriving with no Origin or `null` are not judged
by origin.

Browsers send `Sec-Fetch-Site` only over HTTPS and to localhost (found by
`/code-review`), so on a plain-HTTP LAN install, Umbrel's included, the
`Origin` comparison does the work. That is why `X-Forwarded-Host` counts: a
page on another address cannot add that header without a CORS preflight,
which nigari never grants.

**Why:** the session cookie is SameSite=Lax, and "same site" ignores ports and
subdomains. On a home server with several apps (Umbrel serves each on its own
port of one host) or under a shared domain, any other app's page could send
nigari a `text/plain` POST with the cookie attached (no CORS preflight; the
JSON decoder ignores the content type), and could open `/collab/{id}` and read
the page, because the socket took every origin. Measured: before the change, a
`PUT /api/me/prefs` with `Sec-Fetch-Site: same-site` answered 200.

**Turned down:** (a) the WebSocket library's own origin check: it compares
`Origin` with `Host` only, so the socket would not get the
`X-Forwarded-Host` fallback the writes get; (b) a CSRF token in every form and fetch:
far more code for what the browser already says; (c) a list of allowed origins
the admin keeps: nothing to configure is better, and the browser knows the
page's origin exactly; (d) waiting: the hole is real on every multi-app host.

**Decision 2**: `NIGARI_TRUST_PROXY=1` does what the admin checkbox "Run behind
a reverse proxy" does, for installs that always have a proxy in front. The
admin's choice wins both ways; unticking now stores `"0"` so that it can, the
dialog writes the setting only when the checkbox changed (it shows the
variable's value, and saving the mail settings must not freeze it), and the
tunnel switches it on only when nobody has chosen.

**Why:** behind Umbrel's proxy every visitor otherwise arrives with the
proxy's address and shares one login rate limit until somebody ticks a box
they have no reason to know about. **Turned down:** switching proxy headers on
automatically when they are present (they are the caller's own words without
a proxy) and making the variable outrank the admin (the house order is admin,
then environment, then default, as for `NIGARI_TRASH_DAYS`).

---

## 2026-11-04 — Spec 013's lock and personal-state routes are "closed" to agents, not "gap"

**Decision**: in `capabilities.json` the views-lock routes (spec 013 PR 1) and
the personal view state routes (PR 2) are `"agent": "closed"` with a reason,
and `gapBudget` stays 10. This replaces spec 013's plan, which named them gaps
and raised the budget 10 → 11 → 12. The owner's decision (2026-11-03) stands:
agents see the lock through `get_collection` and are refused by it, only a
person locks or unlocks, and agents have no personal view state.

**Why:** the manifest's own legend defines a gap as "a person can do it, an
agent cannot **yet**": something waiting to be built. Both of these are
deliberate and permanent, listed in `not_available_via_mcp` with
session-only routes, which is what "closed" means; `workspaces.rules` is the
precedent. A gap would tell a reader the work is pending.

**Turned down:** (a) as planned, "gap" with the budget raised: it raises a
budget that may only go down, for something that will never close.

---

## 2026-11-04 — Spec 014's task issues go under #371, not straight under #426

**Decision**: spec 014's task issues are sub-issues of #371 (the spec's own
issue, itself under epic #426), replacing "straight under #426" from the
entry below. Owner: "whatever makes it easiest for you".

**Why:** `scripts/tasks-sync.sh` closes a task's issue by matching its ID
(`T001`) among one parent's sub-issues, and reads only the first 100 of
them. #426 already holds spec 012's T001–T040, all ticked, so spec 014's
T001–T036 would be closed the moment they were created; and #426 has 52
sub-issues, so it would soon pass 100.

**Turned down:** straight under #426 with tasks numbered T101–T136 (works,
but #426 reaches 88 sub-issues and the next spec hits the limit); a new
parent issue like #477 (one more issue for what #371 already is).

---

## 2026-11-03 — Embed views live in the document, old embeds are read in both shapes (spec 014 plan)

**Decision**: an embed's views are stored in its `database` block's `local`
prop, in a new shape (`{v: 2, viewId, views: [...]}`). An embed written
before spec 014 is read as a copy of every database view it could switch
to, with its own filters on top, and written in the new shape on its first
change. No upgrade step rewrites documents. Agents reach embed views through
`get_collection`, `set_view` and `delete_view` with an `embed_id`, not new
tools. New rows in an embed view pin from the filters the browser sends.
Spec 014's task issues go straight under epic #426, with no parent of their
own (owner, "Straight under").

**Why:** the server never reads the editor's live document (Yjs);
`pages.content` is the browser's delayed copy. An upgrade step would have to
reset the live state of every document with an embed and lose edits not yet
saved. Storing views in the document carries them through history,
duplicate, transfer and backup with no new code. One tool with an argument
keeps the tool list small (`.claude/rules/mcp.md`). Full reasoning:
`specs/014-embed-own-views/research.md` R1–R13.

**Turned down:** a server table of embed views (copy, restore and cleanup
rules of its own); an upgrade step (data loss risk); converting on open
(writes a document nobody changed); four new MCP tools; reading the
document on the server for the browser's new rows (lags the live
document).

---

## 2026-11-03 — An embedded database owns its views (spec 014, #371)

**Decision** (owner, with Notion screenshots): a database embedded in a
document has views of its own, kept with the embed: it starts with one
table view, and **New view** offers the view types plus the database's own
views to copy. Changing an embed's view never changes the database's views.
Settings in an embed acts on the embed's views without asking; editing the
database's properties from there is allowed to whoever may edit the
database, and anything that changes the original (deleting a property or an
option, changing a type) asks first, saying it changes every view. This is
spec 014 (#371, under epic #426). Spec 012 ships Settings on a database's
own page only, and spec 013 stays as planned.

**Why:** the owner's model of a linked database. Spec 012's research R10
had left Settings out of embeds for a reason that did not hold (it cited
"#22", an upstream issue number); the owner's own #270 asked for them.
Building Settings into embeds before embeds own their views would let a
rename in a document rename the view everywhere.

**Turned down:** Settings in embeds on the database's shared views now;
showing all view settings except rename, move and remove (option B2, which
the owner's model makes unnecessary); #371 inside spec 012 (doubles it) or
spec 013 (already planned at 45 tasks).

Also found while working this out: deleting a property asks no confirmation
today (#524).

---

## 2026-11-03 — Spec 013: Status is its own spec; personal view changes live on the account; agents neither lock nor keep personal views

**Decision** (owner, at `/speckit-specify` for spec 013):

1. The Status property (#18) leaves spec 013 and becomes spec 014. This
   changes the 2026-11-02 split ("1 A"): 013 is now #279, #281, #19, #178.
2. A person's own change to a view's filter or sort (#279), and their quick
   filter picks (#19), are kept **on their account**, like the language and
   time settings in `server/prefs.go`, so they follow the person to every
   device.
3. The activity log records **meaningful** view changes only: created,
   deleted, renamed, shared filters, sort, grouping, sub-group, quick
   filters, lock and unlock. Not widths, column order or hidden columns.
4. Agents can see the views lock and are refused by it, but **cannot lock
   or unlock**.
5. Agents get **no personal view state**: an agent's view change is always
   "Save for everyone", as today.

**Why:**

1. Status is a new property type. The code graph showed it reaching filters,
   new rows in a filtered view (`viewpins.go`), charts, forms, CSV import,
   the public table and rollups: a feature of its own, which would have held
   back the four view changes.
2. The owner's choice: a filter kept only in the browser would differ
   between phone and laptop, the complaint `prefs.go` was written for.
3. Widths and order change with every drag (spec 012); logging them would
   bury the changes people look for.
4. The lock is meant partly to stop agents changing views by accident; an
   agent that can unlock defeats it.
5. Agents see a database through queries with their own filters, not
   through a screen. Points 4 and 5 are deliberate parity gaps, named in the
   manifest when built.

**Turned down:** Status in 013 (one long spec, nothing shipping for longer);
personal changes only in the browser; every view save in the log; agents
locking and unlocking; personal view state for agents.

---

## 2026-11-03 — A read-only token may call named POST routes that only read

**Decision:** the read-only check in `auth` (`server/users.go`) lets a
read-scoped token through on the routes listed in `readOnlyPOSTRoutes`,
matched by the mux's pattern. Today one: `POST /api/collections/{id}/aggregate`.
A test checks every listed pattern is a registered route.

**Why:** spec 004 decided a read-scoped credential may aggregate, and MCP
`query_rows` let it, while REST refused every POST: one token, two answers
(#473). Aggregate takes its filters and grouping in a body, which is why it
is a POST.

**Turned down:** making aggregate a GET (its body would move into a long
query string, and the browser's chart code would change for a gate rule);
a wrapper per route at registration (a second way to express the same gate,
for one route); exempting POST by handler name (not available to middleware).

---

## 2026-11-03 — Work goes by Priority; only a breaking bug jumps the queue

**Decision** (owner: "Things I give P1 have priority. Only if it is a bug And
it has breaking does the bug become priority as well. Otherwise a bug remains
just a bug and whatever priority I give it will be that."): the order of work
is the board's Priority field. A bug labelled `bug` **and** `breaking` gets P1
from the board sync; any other bug has the priority the owner gives it. This
replaces "Bugs go before features" (2026-10-30), under which every open bug
went before the next feature. The board sync now asks for both labels, not
`breaking` alone (2026-11-02 entry).

**Why:** the owner sets the order. A small non-breaking bug no longer stops a
P1 feature, and "breaking" on something that is not a bug does not raise it.

**Turned down:** keeping every bug first (the owner's correction); P1 for
`breaking` alone (a feature labelled breaking would be raised).

---

## 2026-11-02 — A breaking bug is P1, set by the board sync from a `breaking` label

**Decision** (owner: "If there is a breaking bug it is p1"; option A, "Yes"):
a bug that breaks nigari gets Priority **P1 - High** on the board. The rule
runs one way: P1 is not only for bugs. Whoever files a breaking bug labels it
`bug` and `breaking`; `scripts/board-sync.sh` then sets the board's Priority
to P1 while the issue is open, when the label is added or the issue has no
Priority yet (so the owner can still lower it by hand afterwards), and the label mirror turns that into
`priority:1`. "Breaking" means data is lost, nigari does not start, or a
core task (editing, saving, signing in) cannot be done.

**Why:** an agent in a cloud session can set labels but cannot reach the
board's fields, and the owner asked that the Action, not an agent, keeps the
board ("The GitHub action should tackle this, not you"). A label is also
visible on the issue itself.

**Turned down:** the agent labels `breaking` and the owner sets P1 by hand
(option B: a step to remember every time); P1 reserved for breaking bugs
only (not what the owner meant); the agent setting `priority:1` itself (the
next sync overwrites labels from the board).

---

## 2026-11-02 — The database views epic is two specs; column order is per view; anyone who can edit may lock

**Decision** (owner: "1 A, 2 A, 3 A", for epic #426):

1. Two specs instead of one. **012** covers how a view looks and handles:
   #131 text size, #132 dragging columns, #133 the board drop marker, #280
   the fold-away toolbar, #270 the Settings panel. **013** covers what a view
   stores: #18 Status, #19 quick filters and sub-groups, #279 personal
   filters, #281 lock, #178 the activity log.
2. Dragging a column header changes the order **in that view only**, stored
   on the view beside its column widths. The Properties dialog still sets the
   order a view starts from.
3. **Anyone who can edit a database** may lock and unlock its views (#281,
   spec 013).

**Why:**

1. 012 is mostly interface and can ship first; 013 changes the server and
   the agent tools. One spec for all ten would be one long plan with nothing
   shipping for a long time.
2. Widths are already per view (`colWidths`), so two views of one database
   can be laid out for different jobs. An order that moved every view would
   undo that.
3. The lock guards against accidents, not against people: whoever may edit
   the views may also lift the lock.

**Turned down:** one spec for the whole epic; a column drag that changes the
property order everywhere; locking reserved for workspace owners and admins
(a permission of its own, with its own gates and tests, for a guard rail).

---

## 2026-11-02 — The board's Priority field is copied onto priority:N labels by the board sync

**Decision** (owner: "can't you find a job or something that mirrors project priority to a field
tag?", then "The GitHub action should tackle this, not you"): the owner sets priority in the
board's Priority field (`P1 - High`, `P2 - Medium`, `P3 - Low`). `scripts/board-sync.sh`, which
already reads every board item with `BOARD_TOKEN`, writes it onto the issue as `priority:1`,
`priority:2` or `priority:3` and removes any other `priority:*` label. The board is the source;
a `priority:N` label set by hand is overwritten on the next sync. An issue with no Priority on
the board keeps its labels; a value without a number is left alone with a warning. Each run's
log also prints every issue's Priority.

**Why:** an agent in a cloud session cannot read a board's fields: its GitHub tools have no
Projects access and `BOARD_TOKEN` exists only inside Actions. A label is what the issue page,
the issue list and those tools all show. A user's board sends no event when a field changes, so
the label follows on the nightly run (03:17 UTC) or on Actions → Board sync → Run workflow.

**Turned down:** reading the priority from the run log only (agents would have to dig through
logs, people would see nothing on the issue); a screenshot of the board each time (stale as
soon as a priority changes); the agent running the sync itself (owner: the Action does it).

---

## 2026-11-02 — The release with spec 010's database menus is v2.1.0

**Decision** (owner: "Yes"): `server.Version` moves from 2.0.0 to 2.1.0 in the pull request
that finishes spec 010 (#422), so the release workflow starts the 2.1 line at v2.1.0
instead of continuing with v2.0.16.

**Why:** spec 010 changes how every menu behaves, for every person: arrow keys and
type-to-jump everywhere, a right-click opening the same menu, bottom sheets on a phone,
and a modal menu that takes the next outside click. A patch number would understate that.

**Turned down:** v2.0.16 (the automatic next number; it would say nothing changed for
users); v3.0.0 (nothing is removed or incompatible: the same data, routes and tools).

---

## 2026-11-02 — Spec 010 rebuilds the menus on Base UI, not only their icons

**Decision** (owner: "B"): spec 010 also does the menus part of spec 001's next batch.
Every menu except the editor library's two becomes `ui/Menu` (Base UI `Menu`, with
a right-click opening the same menu at the pointer), so every menu gets arrow keys,
type-to-jump, Escape and focus return in one place. `AnchoredMenu` and `menuStyleFor` are
removed. `anchoredMenu.ts` and its check stay: on a phone the toolbar menus remain bottom
sheets, and `ColumnsControl` still uses the module (found by CodeGraph, research R13). Two pull
requests: the sidebar, page and account menus first, then the database menus.
`specs/010-menu-icons/research.md` R10–R12.

**Why:** with icons only, every menu would be rewritten twice, once for the icons and
again when the menus move to Base UI. Doing both at once costs more testing now, but
less work overall, and the keyboard gain reaches every menu at the same time.

**Turned down:** icons only (option A: smaller, but leaves the menus without arrow
keys and means a second rewrite); rebuilding the editor's `/` and block menus too
(they are BlockNote's, already work from the keyboard, and would need its internals
forked).

---

## 2026-11-02 — Menu icons: one pairing, our icons on the editor's items, view types are values

**Decision** (spec 010 plan; the verb-alone rule is the owner's "A", 2026-10-29): every
menu item is drawn by `ui/MenuItem`, which takes its icon from one module,
`web/src/menuIcons.ts`, by function name. The editor library's `/` and block menu items
get their icons from the same module, keyed by BlockNote's own item keys. The view types
in the add-view menu, and the workspace, template and column lists inside menus, are
values (`ui/MenuValues` with a reason), not functions. `check-menu-icons.mjs` enforces it.
The full pairing and the collisions it resolves are in
`specs/010-menu-icons/data-model.md` and `research.md` R5.

**Why:** with the icon looked up by function, one function cannot show two icons, and
the check only has to compare one list. BlockNote draws `react-icons`, a second icon set,
so "the same icon" means nothing across the two sets. Owning the icon for each library
key makes a collision impossible, and a library upgrade that adds an item fails the build
until someone picks its icon. The view types keep the icon their tab shows, which is the
one a person learns.

**Turned down:** keeping icons inline and checking by label (labels differ for one
function, "Export Markdown" / "Markdown (.md)", so the check would need its own pairing:
two lists); a full `Menu` component that also places the menu (bigger than asked;
`AnchoredMenu` works); comparing the library's icons with ours (different icon sets);
leaving the library's items out (the owner said they count); counting view types as
functions (eight type icons in the pairing, colliding with the `/` menu's table and
chart blocks, which are different things).

---

## 2026-11-02 — Every session uses CodeGraph, from the spec on

**Decision** (owner: "You should use codegraph also whilst speccing"; "Ensure any new
session always uses codegraph"): the graph is the first step wherever the code has to be
understood, specifying and planning included. Five places carry it, so no single one has
to be remembered: `AGENTS.md` (read by every agent), `.claude/rules/codegraph.md`, the
session-start message of `.claude/hooks/codegraph.sh`, the Spec Kit skills
(`speckit-specify`, `speckit-plan`, `speckit-tasks`), and the plan template's new
**CodeGraph** section, which `check-surfaces.mjs` requires in every plan dated
2026-11-03 or later.

**Why:** spec 010's plan was written from text search while the graph sat unused, and
one graph query then found what it had missed (spec 001's planned menu batch, the
raw-button budget the change must lower). An instruction in one rules file had not been
enough; a check makes the plan show its queries.

**Turned down:** turning the per-message prompt hook back on (see 2026-11-01: it pasted
unrelated code into every turn); a check on specs as well (a spec describes behaviour,
and its Context section is prose; the plan is where an inventory lives); a check on
commits (nothing in a commit shows whether the graph was asked).

---

## 2026-11-01 — CodeGraph's per-message prompt hook is off

**Decision** (owner: "yes"): the `codegraph prompt-hook` entry that `codegraph install`
adds to `~/.claude/settings.json` (UserPromptSubmit) is taken out again by
`.claude/hooks/codegraph.sh` on every session start. The MCP server, its permission and
`.claude/rules/codegraph.md` stay.

**Why:** the hook matches the words of every message against symbol names and pastes
the source it finds. A question about how the graph had helped, with the word "graph" in
it, brought in the app's `GraphView` and the server's graph tool: unrelated code read on
every turn. The graph is worth its cost when a task asks a structural question, and the
rule already says to query it then.

**Turned down:** keeping it (noise and tokens on every chat line); a flag on the
installer (there is none in 1.6.2: `codegraph help install`).

---

## 2026-11-01 — Cloud sessions get a code graph (CodeGraph)

**Decision** (owner's request): agents in Claude Code cloud sessions work with
[CodeGraph](https://github.com/colbymchenry/codegraph) 1.6.2, a local graph of the code's
symbols and calls in SQLite, served to Claude over MCP. A SessionStart hook,
`.claude/hooks/codegraph.sh`, installs the pinned npm package when it is missing, wires
Claude Code with the package's own `codegraph install --target=claude --location=global`,
and builds the index (`codegraph init`) or catches it up with the checkout (`codegraph
sync`, `codegraph index --force` if that fails). `.claude/rules/codegraph.md` tells
agents to use it before and after a change. Anonymous telemetry is switched off.

**Why:** the history of this repository is surfaces missed on one side of a change (a
check on the REST path and not the MCP one). A grep finds a word; the graph finds the
callers, the rendered components and the route behind a handler, and the blast radius
of a change, in one call. Measured here: 382 files, 6,964 nodes, 22,574 edges; built in
10 s on a machine with nothing installed, 1 s when the index is already current.

**How it stays current:** nothing of it is committed and nothing is assumed to survive.
Each session start compares the index with the checkout (`codegraph status`) and syncs
only what changed. While the MCP server runs it watches the files and syncs edits
within its 2-second debounce (tested: a new file was in the graph and gone again
without a command). The index lives in `.codegraph/`, ignored through
`.git/info/exclude` because `.gitignore` is a protected file.

**Turned down:** committing the index (25 MB, machine-specific, stale on the next
commit); the install line from `raw.githubusercontent.com` (the sessions' network
policy blocks GitHub; npm is the package's documented alternative); a repository
`.mcp.json` (the installer's global entry is the documented route, and it keeps the
repository free of tool configuration a person's own machine would also pick up); the
instructions in `CLAUDE.md` (gitignored here on purpose; rules in `.claude/rules/` are
shared); an external store or service for the graph.

**Limits:** on a machine where the hook runs for the first time, Claude Code may start
its MCP servers before the hook has written the entry; the `codegraph` CLI works at
once, the MCP tool from the next start. The environment's setup script, which runs
before Claude Code starts, closes that gap: `npm install -g @colbymchenry/codegraph@1.6.2
&& codegraph install --target=claude --location=global --yes`. The hook runs only in
cloud sessions.

---

## 2026-10-30 — Bugs go before features

**Decision** (owner, option A of two): an open `bug` issue goes before starting the next
feature or spec, and a bug found while working is filed at once and fixed in its own small
pull request. Written into `AGENTS.md` § How work flows.

**Why:** the owner reported a chart that replays its animation once per row (#368) while
#317, #318, #319 and #320 had been waiting since 2026-10-29 behind specs 008 and 011. A
bug the owner sees every day costs more trust than a feature that starts a week later,
and a bug fixed while its cause is fresh is cheaper than one fixed after the code moved on.

**Turned down:** B, bugs first only when visible in daily use: it puts the judgement of
"visible" on the agent, and every bug filed so far was found by using the app.

---

## 2026-10-30 — The interface speaks Dutch, and Dutch is required like German

**Decision** (owner, #324): nigari ships a Dutch catalogue, `web/src/locales/nl.json`,
for every string the interface uses. The owner works in Belgium and reads it ("include
Dutch in your translation related actions from now on").

- **Required, not reported.** `check-i18n.mjs` now fails on a Dutch gap as it does on a
  German one. `.claude/rules/i18n.md` had said Dutch becomes required once complete; it
  arrived complete, so it is required from its first commit. Spanish stays reported:
  nobody here reads it, and a gap shows the English.
- **Informal address** (*je/jij*), matching the German *du*; buttons are infinitives
  ("Opslaan"), as Dutch software writes them. Neutral Dutch that reads in Belgium and the
  Netherlands rather than Flemish or Hollands specifically; dates and numbers already
  follow the browser's region (`nl-BE` or `nl-NL`) through `format.ts`.
- **Written by a helper, reviewed by Claude, not yet by a native speaker.** The owner
  is the first native reader; corrections go straight into `nl.json`. No
  `nl.machine.json` (the list `translate.mjs` keeps of unread lines): every line would be
  on it, so it would say nothing a sentence here does not, and `check-i18n.mjs` reads
  every `*.json` in the folder as a catalogue and would print a "behind" note for it on
  every run. `translate.mjs --list` therefore shows Dutch as fully read; this entry is
  the record that it is not.
- **Plural forms only where `plural()` asks.** The helpers' first pass, like
  `translate.mjs`, made `{one, other}` objects of every key holding `{n}`. Three of those
  keys are read by `t()`, which shows the English for an object, so "{n} skipped" stayed
  English in Spanish since it was contributed. `check-i18n.mjs` now fails on that shape in
  any catalogue.
- **Glossary**, so later strings use the same words: workspace *werkruimte*, page
  *pagina*, database *database*, collection *verzameling*, property *eigenschap*, view
  *weergave*, board *bord*, chart *grafiek*, template *sjabloon*, comment *opmerking*,
  trash *prullenbak*, member/guest/owner/admin *lid/gast/eigenaar/beheerder*, sign in/out
  *aanmelden/afmelden*, peek *snelweergave*, sidebar *zijbalk*, rename *naam wijzigen*.

**Turned down:** reporting Dutch like Spanish until later (the rule already set "complete"
as the moment, and a reported language drifts); a formal *u* (the German is informal, and
the two would read as two products); a Flemish variant `nl-BE` catalogue (one catalogue per
language, region only for formatting, see `i18n.ts`).

---

## 2026-10-29 — The fork becomes nigari, internals included, with no transition

**Decision** (owner, spec 011): the fork takes its own name, **nigari**, everywhere,
internals included ("C. Rename everything, internals too"). The old names stop with the
first nigari release ("Q1 immediately"), which is **v2.0.0** ("Q2 B"). Data still moves
once: `salt.db` becomes `nigari.db`, and browser preferences move to their new keys.

**Decided with the plan** (`specs/011-rename-nigari/plan.md`, research R1–R15):
- **A `SALT_*` variable without its `NIGARI_*` name refuses the start** with one sentence
  naming both. Ignoring it would start an empty workspace that looks like lost data.
- **The database file is renamed without a copy** (owner: "No copy"). The rename changes
  no byte; a WAL checkpoint first makes the file complete. With both files present the
  start is refused.
- **Desktop app id `io.github.neatlittlemacapps.nigari`** (owner: "yes"): a reverse domain
  the owner controls; `md.salt` was never the fork's.
- **The release rule gains one case**: a version line with no tag releases its base as is,
  so `2.0.0` ships as v2.0.0, not v2.0.1. Amends the 2026-10-29 release entry below.
- **The repository is renamed just before the merge**: the image name follows the
  repository, so renaming after would publish v2.0.0 under the old image name.
- **The compose and Quadlet volume keeps the name `salt-data`**: a renamed volume is a new,
  empty one.

**Turned down**: keeping the name (A); renaming the product only (B); a transition period
reading old names; a copy of the database before the rename; a goose step for the rename
(a step runs inside the file and cannot rename it).

---

## 2026-10-29 — Third-party notices list what the released binaries link, not the module graph

**Decision** (owner chose B, while adding goose for spec 008): `scripts/licenses.mjs`
lists the Go modules `go list -deps` reports for the main package, merged over every
`build <os> <arch>` target in `.github/workflows/release.yml`. Before, it listed
`go list -m all`, the whole module graph.

**Why**: goose v3.29.0 added 79 modules to the graph and only 5 to the binary; the rest
are its drivers for other databases. The old script would have added about 10,000 lines
of notices for code salt.md does not ship. It already listed 17 modules that never
shipped (the SQLite driver's code generator, test tools): 33 listed, 16 linked. The
notice has to travel with what ships (the script's own header), and that is what the
linker sees. The targets are read from the release workflow so a new platform cannot be
forgotten here.

**Turned down**:
- A. Keep `go list -m all`: no script change, but notices about ten times longer and
  mostly about code that is not in any download.
- One fixed platform: the linked set differs (go-isatty on darwin and windows only,
  google/uuid not on windows).

A module that only a test imports (goose until `server/upgrade.go` uses it) is not
listed; it is once the binary links it, the next time the script runs.

---

## 2026-10-29 — The fork releases every push to main, on its own 1.6 line

*Amended by "The fork becomes nigari" above: a version line with no tag yet
releases `server.Version` itself, so the first nigari release is v2.0.0.*

**Decision** (owner's issue #265, with the version rule left to us): every push to `main`
publishes a GitHub Release of this fork and its container image. Each gets the next patch
number on the line named by `server.Version`'s major.minor (1.6 today: v1.6.9, v1.6.10, …).
`install.sh`, the admin's update notice, the Docker image and the docs point at the fork.

**Why this rule**:
- The update check only treats plain `x.y.z` as a release (`server/update.go`), so
  build-metadata versions like `1.6.8+42` would make every instance silent about updates.
- Every fork release must sort above the upstream tags the fork carries (v1.1.2–v1.1.4),
  and the 1.6 line already does.
- If an upstream merge moves `server.Version` to a new major.minor, the fork follows that
  line from its patch + 1.

`make build` stamps the same version into the frontend and the server, from
`git describe`. Before, a local build was "dev" in the browser and "1.6.8" on the server.

**Turned down**:
- `server.Version` plus the run number: rejected by the update check, as above.
- Pushing a tag from one workflow for `release.yml` to react to: tags pushed with
  `GITHUB_TOKEN` start no other workflow, so the release job creates the tag and calls the
  image build itself.
- Marking these releases as prereleases: `/releases/latest` skips them.

---

## 2026-10-29 — Safe upgrades run on a migration library: goose

**Decision** (owner, shown the research's options for #263 with B recommended: "No, go with
c"): the numbered upgrade steps of spec 008 run on a migration library rather than a runner
written by hand. Of the two libraries the research measured, **pressly/goose v3** is used.
Research: `specs/008-safe-upgrades/research.md`.

**Why goose and not golang-migrate**: salt.md stores views, property schemas and row
values as JSON inside columns, and reshaping those needs steps written in Go. goose runs Go
functions as steps (and SQL files), each in a transaction. golang-migrate runs SQL files
only. Both build with `CGO_ENABLED=0` on salt.md's SQLite driver (measured).

**What it costs** (measured in the research, against a minimal program on the same driver):
+83 modules in the build graph and +1.16 MB of binary for goose (golang-migrate: +192
modules, +0.12 MB). Principle I asks a new dependency to state its reason: this entry is it.

**What changes from the research's recommendation**: the step number lives in goose's own
version table, not in `PRAGMA user_version`. The pre-upgrade copy, the refusal to open a
database newer than the binary, `salt restore` reporting the version, the fixture databases
and the check stay as recommended; goose provides none of them, so they are written here.

**Turned down**: option B, the same steps on a runner of our own (the research's
recommendation; the owner preferred a known library); golang-migrate (SQL steps only);
down migrations (going back is restoring the copy taken before the upgrade); Litestream
(an external process and service).

---

## 2026-10-28 — Mechanical tasks go to Sonnet helpers; judgement stays on Opus

**Decision** (owner: "can you hand off to sonnet if you think it is useful?" — yes, and
"capture that behaviour for other sessions"): a Claude Code session may hand a task to a
Sonnet subagent where that saves time or cost without risking quality. The rule is in
`.claude/rules/claude-code.md`, which every Claude Code session loads.

**Why**: nothing in the repository is tied to a model — the instructions, Spec Kit and the
gate behave the same on any — so the choice is about judgement. Translations, wiki text after
an existing page, screenshot retakes and test runs follow a pattern and the gate catches
slips; specs, plans, surfaces, new server logic, new primitives and gates do not.

**Turned down**: whole sessions on Sonnet for feature work (the thinking steps are where a
miss is not caught by a check); Haiku (too weak for this repository's rules).

---

## 2026-10-28 — Agents author their own commits in this fork

**Decision** (owner, asked whether to keep the owner as author or switch to Claude:
"Claude"): commits made by an agent carry the agent as author, not `neatlittlemacapps`.
`AGENTS.md` § Commits says so. Replaces the earlier rule (owner as author, agent in a
`Co-Authored-By:` trailer).

**Why**: the owner works on this fork, not upstream ("I don't care about pushing it back
to them"), and the fork's CI skips the CLA check, so the reason for the old rule — upstream's
CLA bot cannot match an agent's address to a signature — no longer applies to everyday
work. The session's own git identity is already the agent, so the history tells apart what a
person and what an agent wrote.

**Turned down**: keeping the owner as author (the history hides which work was the agent's,
and every session has to override git's configured identity).

**Still true**: anything offered to upstream is re-committed with the owner as author first.

---

## 2026-10-28 — Spec 004 grows a chart builder, modelled on Notion's

**Decision** (owner: "spec it and start the build", after a 20-screenshot walk-through of
Notion's chart flow): charts get five kinds (bar, horizontal bar, line, donut, number), five
`/` menu entries that put a chart into a document through the existing database block, one
settings panel (kind, data, sort, groups, palette, style), a tooltip, and Save chart as PNG.
Spec 004 US5, FR-018 to FR-029; research R13 to R17.

**How, and why that way**:
- A chart in a document is the database block showing a chart view (`local.viewId`, #26),
  not a new block: one way to put a database into a page, and agents already have
  `embed_database` (it gains `view_id`).
- Every setting is stored on the view, not the block, so one chart looks the same wherever
  it is embedded and an agent styles it with `set_view`.
- The settings panel is offered inside a document's database block too, for charts only:
  an exception to #22, because a chart inserted from the `/` menu has to be finished where
  it was inserted.
- Single-colour palettes have three shades per hue, not Notion's five: the lighter ones
  fail the 3:1 contrast rule (FR-015). Labels tell repeated shades apart.
- A new `ui/Popover` primitive carries the panel; the layer had none.

**Left out, with the reason** (spec FR-017): a second grouping, reference lines and axis
range (with stacked bars, later); Download SVG (Chart.js draws on a canvas); creating a new
database or importing a CSV from the picker; "Save for everyone"/"Reset" on filters, the
folding toolbar and "Lock views" (they change every view type: separate backlog items);
"Hide negative values", "Load limit", "Show data source title".

---

## 2026-10-28 — Spec 004: charts are drawn with Chart.js

**Decision** (owner): Chart.js 4.5.1, loaded only with a chart view. Supersedes "hand-drawn
SVG" in the spec 004 plan entry below.

**Why**: a mature library, with room for more chart types later (area, scatter, stacked).
The project rule is "a new dependency needs a stated reason", not "none": the "no new
dependency" in spec 004 was Claude's default, copied from issue #20, which Claude wrote.

**What it costs, and how it is met**: 60,694 B gzip (measured), kept out of the main
bundle in a lazy chunk; a canvas gives keyboard and screen readers nothing, so the chart
gets focusable group buttons, a summary and a table beside it (research R8); Chart.js's
options are built from the design tokens at draw time and rebuilt on a theme switch.

**Rejected**: hand-drawn SVG (Claude's recommendation), uPlot (no donut), Recharts and
ECharts (112 and 179 KB).

---

## 2026-10-28 — Spec 004 plan: charts aggregate on the server, drawn by hand

**Decision**:
- **One function, the rows query's WHERE.** `aggregateRows` groups in one SQL query over
  the WHERE extracted from the rows query, so a chart's numbers are the filtered table's.
  Formulas and rollups, which exist only in Go, take a measured second path.
- **Agents through `query_rows`** (`group_by`, `aggregate`), not a new tool.
- **Hand-drawn SVG**, lazy-loaded, colours as 12 chart tokens with a 3:1 contrast check.
- **At most 12 groups drawn**, the rest as "Other"; dates up to 400 periods.
- **A group's rows** are the ordinary rows query with one more filter, shown as a list
  that follows the view's Open pages in.
- **New registry row "Aggregation".**

**Why**: SC-002 (the chart equals the table) only holds when both read one WHERE; a
browser-side count is stopped by the 5-second limit exactly where charts matter; a chart
library adds 23–179 KB gzip for three shapes (measured, research R8), and the canvas
ones give a keyboard or screen reader nothing to hold.

**Rejected**: counting in the browser; a separate aggregate SQL builder; a new MCP tool;
a chart library; canvas (no focus or screen reader).

---

## 2026-10-28 — Upstream #85 (full width as its own column): not taken

**Decision**: the fork keeps full width as the page prop `_fullWidth`. Upstream
saltmd/salt.md#85 moves it to a column of its own; we do not follow.

**Why**:
- **Nothing to gain.** Upstream moves it out of the props so it cannot mix with database
  properties. Here only documents use it, and documents have no database properties.
- **Already open to agents.** `update_page full_width` sets it and `get_page` reports it,
  with tests (`mcp_appearance_test.go`, `page_width_test.go`).
- **It already travels.** Duplicate, templates, import/export, workspace blueprints and
  history copy props, so the setting goes with the page without any code knowing about
  it; that was the reason for the prop in the first place (`server/public.go`).
- **The cost would be real:** a schema column, a migration of existing values, every
  copy path taught the new column, the wiki and the tool changed, for no visible change.

**Rejected**: following upstream for its own sake (owner, 2026-10-27: implement the
maintainers' changes only when they make sense for us).

---

## 2026-10-27 — Spec 007: the centre peek is a panel of its own, not a Dialog

**Decision**: the centre peek is drawn by a new `ui/CenterPanel` (option A): modal, with
its own focus trap and Escape, sharing that behaviour with `ui/SidePanel`. It does not
join `useExclusiveModal`.

**Why**: the page inside a peek opens dialogs of its own (version history, share), and
the coordinator closes every other modal when one opens, so with `ui/Dialog` each of
them would have closed the peek. A separate panel keeps the app-wide one-modal rule
(#134) as it is.

**Rejected**:
- B: `ui/Dialog` and letting coordinated modals stack: changes that rule for every
  dialog in the app.
- C: no centre peek: story 4 of the spec undelivered.

---

## 2026-10-27 — Spec 007: a view chooses how its pages open

**Decision**:
- **A setting of each view**, `openIn` in the view's JSON: full page (missing, the
  default), side peek, centre peek. Agents set it with `set_view` `open_in` and read
  it from `get_collection`; one server function validates it for both doors.
- **A view's peek beats the account's "Open rows in new tab".** The account setting
  keeps deciding for views on full page; ⌘/Ctrl always opens a new tab.
- **The address carries the peeked row** (`?peek=`), so reload, copied links and
  Back behave as people expect.
- **The peek is the ordinary page editor** inside a new non-modal `ui/SidePanel`.
- **Side peek first; centre peek in a follow-up pull request**, behind a flag so no
  door stores a value nothing honours.
- **New registry row "Page containers"**: later page-level features must work in
  every container a page renders in.

**Why**:
- **Per view, not per account** (owner, 2026-10-27): a board for daily work and a
  table for bulk edits want different behaviour.
- **The peek beats the account preference** because someone chose it for this view
  on purpose; leaving the preference in charge of full-page views changes nothing
  for existing views.
- **The ordinary editor** keeps every page feature in the peek without a copy that
  drifts.

**Rejected**:
- The upstream maintainer's account-level side panel for saltmd/salt.md#92.
- A modal side panel (the view behind would be inert), and shrinking the view to
  make room (moves the columns and loses the scroll position).
- Peek state inside the collection view (lost on reload; two embedded views could
  each open one).

---

## 2026-10-27 — Spec 005: a new row takes what its view's filters pin down

**Decision**:
- **Only an armed "is" with exactly one value pins a value**, written in the
  property's stored form: a select option id, a number as a number, a box as
  true/false, a relative day as the date it means, lists for multiselect,
  relations and several people. Two filters naming different answers for one
  property pin nothing.
- **The server works the values out**, in `server/viewpins.go`, for every door:
  `POST /api/pages` and the template route (`viewId`), MCP `create_page` and
  `create_rows` (`view_id`).
- **Precedence: template, then view, then explicit values.**
- **"Does the row show?"** is answered with the rows query's own filter SQL.
  The interface shows a toast with an **Open** action when it doesn't.
- **Only the view's AND list counts.** Views store no OR groups.

**Why**:
- **One answer only.** A range or a set has no value to pick without guessing,
  and a guess stored as data stays.
- **The server.** A second copy of the filter rules in the browser would drift
  from the agent path, as the number and checkbox filters did (#95).
- **The view beats the template.** It is the one the person is looking at when
  they press **New**.
- **The same SQL.** The notice can never disagree with what the view then shows.
- **Measured cost:** +0.45 ms per create on the 1k-row seeded database.

**Rejected**: picking a value from a range or a set; pins computed in the
browser; a dialog instead of a toast; naming the view in the agent's answer
(its name is a person's text and would need `wrapUntrusted`).

## 2026-10-27 — Owner's answers: auto-merge, search, outside edits, column order, board drops

**Decision** (the owner, 2026-10-27):
- **Auto-merge on** for pull requests the agent opens. They merge once the
  required checks pass.
- **Search (#78): left as it is.** CI p95 is 122.8 ms and nobody has
  complained in real use. If search ever feels slow, the next step is
  `workspace_id` in `chunks_fts` (option b).
- **Outside writes into an open page (#26):** the open editor applies the
  change, not the server. This covers every outside write (edits, rewrites,
  agent writes). With no editor open, today's path stays.
- **Column order (#132): per view**, stored like column widths.
- **Board drops (#133): no manual order inside a column.** The view's sort
  decides, and the drop marker shows only the target column.
- **Peek views (upstream #92):** side peek first. Centre peek follows in its
  own pull request.

**Why**:
- **Auto-merge.** The owner works from a phone and merged within minutes
  anyway. The required checks are the gate either way.
- **Search.** Option a ranks fewer hits and option b changes the index. Neither
  is worth it without a measured problem.
- **Outside writes.** The editor already knows the document format, and the
  server would have to learn it to apply Yjs updates itself. One path for all
  outside writes means one behaviour to test.
- **Column order.** Widths are already per view, and each view serves its own
  job.
- **Board drops.** A manual order is a feature of its own: a stored position,
  conflicts with sort, and MCP parity. It can come later.
- **Peek.** Smaller pull requests are easier to test and review.

**Rejected**: #78 options a and b for now; a server-side Yjs apply for #26; a
column order shared by every view; a manual card order in board columns.

## 2026-10-27 — Design system batch 1: what the first screen decided

**Decision**: the first screen built from `web/src/ui/` is the instance
settings dialog, Webhooks tab included. That brings in:
- **`Checkbox` joins batch 1**, because the tab's events are checkboxes.
- **Removing a webhook stays one click.** No `AlertDialog` in front of it.
- **`Dialog` has no close button of its own.** Mounted means open; the footer's
  Cancel or Close is wrapped in `DialogClose`. A `returnFocus` ref covers a
  dialog opened from a menu item that disappears.
- **The catalogue lives in `web/catalog/`**, outside `src/`.
- **Today's dialog values (radius 16px, title 24px, layer 100) are component
  tokens.** They are not moved onto the scales yet.
- **The catalogue's screenshots are compared with the base branch, drawn on
  the same CI runner, and a difference is a warning.** No baselines are
  committed (spec FR-013 amended).

**Why**:
- **The screen.** The spec named "the webhook dialog" for US1. In the code it is
  a tab of the settings dialog, and three checkboxes are its only controls
  besides a text field and buttons.
- **Remove.** A confirmation would change behaviour, and this feature encodes
  the look and the behaviour rather than redesigning them.
- **No X.** Today's dialogs close through their footer, so an X would change
  every migrated screen.
- **The catalogue.** It is dev tooling: the translation check and the literal
  ratchet scan `src/` and should not count its demo labels.
- **Today's values.** The spec's edge case says old and new must look the same
  while the migration runs, so the old values stay until every dialog has moved.
- **What it fixed.** The migrated dialog fixed two bugs the old markup had: Tab
  walked out of it into the page, and closing it left focus on nothing.
- **The screenshots.** Committed baselines differed from CI's runner by about a
  thousand pixels per section with nothing changed: the runner draws text
  differently from any other machine. A reference drawn on the same runner
  differs only where something changed.

**Rejected**:
- **`Select` or `Switch` for the events** (the screen does not use them; they
  are built and proven in the catalogue instead).
- **A visually hidden close button** (an invisible focus stop for keyboard
  users).
- **Moving the dialog onto the type and radius scales now** (old and new
  dialogs would differ side by side).
- **The catalogue in `web/src/catalog/` with an exemption for each check.**
- **A looser pixel tolerance** (it cannot tell another machine's text from a
  real change).
- **Baselines committed by a CI bot** (its commits carry no CLA signature
  upstream).

## 2026-10-27 — Design tokens: light muted text darkened for AA, and the bundle baseline corrected

**Decision**: the token build checks every text colour against the surfaces it
sits on, in both themes, and fails below WCAG AA (spec 001, FR-004). Light
muted text (`--muted`) moves from `#7e7d78` to `#6f6e6a`: the same grey,
darkened just enough to reach 4.5:1 on the sidebar, the darkest light surface
(4.89:1 on the document). Nothing else in the look changes; light-mode muted
text in the wiki screenshots is the one visible difference. The radius scale is
built as `radius.scale.*` (`--radius-scale-sm`), because `--radius-sm` and
`--radius-lg` already name today's 7px and 14px. The bundle cap is 590,146 B
gzip: the main chunk on `main` (528,706 B) plus 60 KB.

**Why**: the first build measured `#7e7d78` at 3.95:1 on the document and
3.64:1 on the sidebar. It is used for hints and labels at body size, where AA
asks 4.5:1. Dark muted text already passes (4.78:1 or more). The plan's bundle
baseline, 790,888 B, was never reproduced: the raw size matched to the byte,
the gzip size did not, so it was a measuring mistake, and a cap on it would
have allowed 320 KB of growth instead of 60.

**Rejected**: declaring muted text "large or UI" (3:1) to pass. It is not;
the check would then guard nothing for the colour that needs it most. Keeping
`#7e7d78` with an exception and an issue (it ships a known AA failure behind a
green check). Renaming the legacy `--radius`, `--radius-sm` and `--radius-lg` (15 uses in
`theme.css` and the public pages' styles in `server/`; they move onto the
scale batch by batch).

## 2026-10-26 — A read-only pool beside the one writer connection

**Decision**: long analytical reads (a database's rows, rollups,
backrelations, grouped counts) run on `s.rdb`, a read-only pool of four
connections opened with `mode=ro`. Every write, every read inside a
transaction and the short permission lookups stay on `s.db`, the single writer
connection. Reads on the pool still stop after 5 s. Spec 002 research P5
changes from "measured, not built" to built; #82.

**Why**: measured, not assumed. Five agents' writes waited ~2.7 s at p95 behind
back-to-back 100k-row reads on the shared connection; the write budget is
8 ms. On the read pool the same writes take ~5 ms. WAL lets readers and the
writer run at once, and a read on the pool sees every committed write, so
saving and reloading still shows the save. `database/sql` does not serve
waiters in order, so a busy reader could keep winning the one connection; a
separate pool removes the contest.

**Rejected**: a read pool for every read (it would split the cursor rule
across all code for little gain; the short lookups are fast). A pool without
`mode=ro` (a stray write would take a second writer's lock instead of
failing). Waiting until charts (#20) land (they are the heaviest reads, and
the writes would already be suffering).

## 2026-10-26 — Storage budgets record today's speed; targets stay with issues

**Decision**: the latency budgets in spec 002 research P3 are the CI runner's
measured p95 × 1.5, as SC-002 says. That holds even where the measurement is
worse than the spec's guess: full-text search at 20k pages gets 301 ms (guess
50 ms) and `query_rows` at 10k rows gets 113 ms (guess 50 ms). The 50 ms targets
stay with #78 and #79, and a fix lowers its budget in the same PR.

**Why**: the registry's Storage budgets row holds every new or changed
hot-path query to its budget. A budget set below what the code does today would
fail every feature that touches search, however well that feature behaves, and
teach everyone to ignore budgets. Set from a measurement, it catches the next
slowdown. Making search fast is a separate piece of work, tracked in the issues.

**Rejected**: keeping 50 ms as the budget (every search-touching plan would
miss it, with nothing that plan could do about it). Measuring after the driver bump #80 (that would tie
this PR to #80; the bump only adds headroom, so the budgets are conservative).

## 2026-10-26 — Test branches in GitHub Codespaces

**Decision**: a dev container (`.devcontainer/`) builds the branch a codespace
is opened on and runs it on port 8420 with the wiki's invented content. The
owner tests from a phone browser, including pull requests before they merge.

**Why**: the owner works mostly from a phone and asked for a remote way to try
what has been built. A codespace needs nothing installed, keeps its address
private to the owner's GitHub account, and costs nothing within the monthly
allowance.

**Rejected**: a permanent hosted demo (a server to pay for and keep safe, and
a public address for an unreleased build). An `:edge` image to run locally:
useful, but not remote; it can follow later.

## 2026-10-26 — The board derives its columns; nobody moves cards

**Decision**: `board-sync.yml` sets every issue's Status from GitHub's own state: closed,
an open PR that closes it, the `in-progress` and `spec` labels, and whether it is a
feature's task. A task ticked in `tasks.md` on `main` closes its issue. A nightly run
catches anything no event reports.

**Why**: spec 003 merged with its twenty task issues still open, and no card had moved.
A feature PR's `Closes #13` does not close sub-issues, and moving cards was a step people
and agents had to remember. A cloud agent cannot reach the board at all, but it can set a
label.

**Rejected**: moving cards by hand, or by the agent (no board access from cloud
sessions). GitHub's built-in project workflows alone: they cover "closed → Done" and
"PR merged → Done", but not In review, In progress or a feature's progress through its
tasks.

## 2026-10-26 — The list of surfaces is a registry that grows with new concepts

**Context**: the owner's standing instruction is that every feature request is
thought through against every aspect of the code. When a request introduces a new
concept, such as the design system, that concept joins the list every later feature
is checked against.

**Decision**: `.specify/memory/surfaces.md` is the one list of surfaces, each with what
a feature checks and the date it was added. Every plan's Surfaces table has a row per
entry, and `check-surfaces.mjs` (in `npm run check` and the gate) fails a plan that
skips one or leaves it empty. A feature that introduces a concept adds it to the
registry in the same pull request. The first two added this way are the design
system (spec 001) and storage budgets (spec 002), along with the manifest, which had
been a loose line in each plan. Constitution VI now points at the registry (v1.1.0).

**Rejected**: keeping the list in the plan template only. A surface added later reached
the next plan only if its writer remembered, which is the failure the constitution
exists to prevent. Also rejected: asking older plans to answer surfaces that did not
exist when they were written, because a plan records what was considered at the time.

## 2026-10-25 — Find-and-replace edits reload open editors; live delivery comes later

**Context**: spec 003 (#13), FR-008. An agent's edit has to reach people who have the
page open.

**Decision**: option C. This feature reloads open editors, as every outside write does
today (unsaved keystrokes go into the page history, `docgen.go`). Delivering the edit
live into running sessions is follow-up #26.

**Rejected**: A, live delivery now. The server only relays Yjs updates (`collab.go`); it
would have to build and send them itself, which is a feature of its own. B alone. It
leaves the interruption in place with no plan to remove it.

## 2026-10-25 — Spec Kit for specs, a GitHub Projects board for tracking

**Decision**: features go through Spec Kit (github/spec-kit, pinned 1.2.3). `tasks.md`
is the source of truth. Issues on the board mirror it and are created by
`/speckit-github-taskstoissues`.

**Why**: the owner chose it. Specs keep the reasoning; the board keeps the status.

## 2026-10-25 — `AGENTS.md` is the shared instruction file; `CLAUDE.md` stays local

**Decision**: project instructions live in `AGENTS.md` and `.claude/rules/`. `CLAUDE.md`
remains gitignored.

**Why**: `.gitignore` excludes `CLAUDE.md` on purpose, because a committed one once
carried deployment details into the public repository.

**Rejected**: committing `CLAUDE.md`.

## 2026-10-25 — Agent parity is enforced by a manifest, a check and a property test

**Decision**: `capabilities.json` names every route and MCP tool. `check-parity.mjs`
(in `npm run check`) fails on anything the manifest does not know.
`parity_property_test.go` checks that REST and MCP give the same access verdicts. Gaps
are counted in `gapBudget`, which may only go down.

**Why**: checks used to be added on one door and found missing on the other.

**Rejected**: a generic code knowledge graph. Grep and a language server are enough at
about 70k lines, and the manifest is the graph that matters. In the Codebase-Memory
paper a graph used about 10× fewer tokens but answered correctly 83% of the time,
against 92% without one.

## 2026-10-25 — Shared capability code goes in `server/cap_*.go`

**Decision**: functions that REST and MCP both call live in `server/cap_*.go`.

**Why**: `server/ops.go` already exists (operational hardening), so `ops_*.go` would
mislead.

## 2026-10-25 — Workspace membership: no MCP tool; an admin's read-write token may manage members (#1, option B)

**Decision**: there is no MCP tool for membership. A workspace admin's read-write REST
token may manage members, as `wiki/workspaces.md` already documents. The README and
`whoami` say so. In `capabilities.json`, `workspaces.membership` is `tokenReachable`
with `"accepted": true`.

**Why**: what the wiki documented and what the code did disagreed. The owner chose to
keep the documented behaviour.

**Rejected**: A, closing the routes to tokens.

## 2026-10-25 — Keep SQLite (spec 002)

**Decision**: stay on SQLite (`modernc.org/sqlite`). Upgrade the driver and measure with
benchmarks.

**Rejected**: DuckDB. It needs cgo, which breaks `CGO_ENABLED=0` release builds. It
downloads extensions at runtime. Its optimistic concurrency produces conflicts when two
writers touch the same row.

## 2026-10-25 — Design system: DTCG tokens and a Base UI component layer (spec 001)

**Decision**: W3C/DTCG 2025.10 tokens, plus a component layer in `web/src/ui/` built on
Base UI (headless). BlockNote keeps `@blocknote/mantine` for now.

**Rejected**: Mantine as the app's component library. It is styled, and those styles
would be overridden everywhere. shadcn/ui, because it requires Tailwind.

## 2026-10-25 — Feature branches folded into the working branch

**Decision**: the four `feat/*` branches (full width, column presets, picker
descriptions, database templates) were merged into `parity-manifest`.

**Why**: the owner asked for the functionality to be in one place.

## 2026-10-25 — No agent teams yet

**Decision**: one agent at a time on this codebase for now.

**Why**: agent teams are experimental. Parallel agents would collide in the hotspot
files (`server/server.go`, `web/src/styles.css`) until those are split.
