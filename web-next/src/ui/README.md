# web-next/src/ui — the components of the new interface

Spec 032 (`specs/032-next-design-system/`). Copied from shadcn's Base UI
style and changed so each component owns its look. Behaviour comes from
[Base UI](https://base-ui.com) 1.9.0: focus, keyboard, ARIA. The look comes
from the design tokens (`web/tokens/` → `web/src/tokens.css` for the values,
`web-next/src/theme.css` for the Tailwind names), through Tailwind classes.

**Rules for every component**
- **It owns its look.** No `className` and no `style` from where it is used:
  both are left out of its props, so TypeScript refuses them (owner,
  2026-12-04). A different look is a new prop value here (`emphasis`, `tone`,
  `size`), never a class passed in.
- **Classes name tokens.** Only names `theme.css` gives (`bg-primary`,
  `h-control-height`, `gap-300`) or a token variable (`opacity-(--x)`). No
  arbitrary values (`bg-[#fff]`), no Tailwind palette or default scale
  (`text-red-500`, `p-4`), no palette steps (spec 019).
- **No `dark:`.** `tokens.css` switches every colour role for dark; a class
  with a dark value of its own would be a second one.
- **State is a `data-*` attribute** from Base UI (`data-disabled`), read by a
  variant (`data-disabled:opacity-(--button-disabled-opacity)`).
- **Variants with `cva`**, as shadcn writes them, so a later copy from its
  registry reads the same. No `cn()`, `tailwind-merge` or `clsx`: with nothing
  passed in, there is nothing to merge.
- **No English text of its own.** Every string arrives through props, already
  translated with `t()` by the caller.
- **Raw controls live here.** `<button>`, `<input>`, `<select>`,
  `<textarea>` and `role="dialog"` appear only in this folder; screens use
  the components.
- **Every component is shown and described:** a section in the catalogue
  (`web-next/catalog/main.tsx`) with every state, and an entry below.

**What enforces them.** `web-next/scripts/check-ui.mjs`, in `npm run check`
(so in the gate and CI). It hands every class to Tailwind itself and refuses
one it makes nothing of, one with an arbitrary value or `dark:`, one naming a
variable that is not a token, and one whose CSS holds a literal. From the
syntax tree it refuses `style` anywhere, `className` on a component, and raw
controls or a hand-made dialog outside this folder. It also refuses a
component missing from the catalogue or from this file. `--self-test` proves
each rule refuses what it should.

**The catalogue**
- **How to open it:** in `web-next/`, `npx vite --config vite.catalog.config.ts`,
  then `/catalog.html` (`?theme=dark` for dark). Source in `web-next/catalog/`.
- **Its test:** `node web/tests/catalog.mjs web-next` runs axe on every
  section in both themes and the keyboard steps (both fail the test), and
  compares each section with reference shots drawn on the same machine (a
  difference is reported, not failed): `UPDATE_BASELINES=1` before a change.
  CI runs it for `web/` and `web-next/`.

## Button

A button: Base UI's, so a disabled one ignores clicks and leaves the tab
order. `emphasis` is how much it stands out: `high` filled (the one main
action of a screen), `medium` an outline (the default), `low` a background
on hover only. `tone` is what it does: `neutral`, `primary`, or
`destructive` for what cannot simply be undone. `size` is `md`, the height
of a field (`button.height.md`), `sm` for toolbars and dense rows, `xs` for an
icon inside a line of text (a toggle's arrow), `touch` for a thumb in a
phone's dense row (30px), or `finger` for the phone's toolbar above the
keyboard (44px, a finger's minimum; its seven fit a 360px screen, #1380). `type`
is `button` unless given, so a button in a form submits only when asked.

It is the only button (owner, 2026-12-08): what other interfaces make a
separate icon button or toolbar button is a prop here. `icon` is shown before
the label; with no children it is an icon button, square, and `label` (read
out, and its tooltip) is then required. `pressed` makes an on/off command
(bold): read out as pressed, drawn with the active background when on.
`aria-expanded` makes a disclosure. `inToolbar` makes it one of a `Toolbar`'s
buttons (the arrow keys move between them). `keepFocus` keeps focus where it
was on a press: the editor's buttons act on its selection. `cut` is for a
label somebody typed (a view's name): the button gives way to what stands
beside it, and the label ends in ….

## Field

A labelled text input. `label` is tied to the input. `error` shows its
message under the field, marks the input `aria-invalid` and names the
message in its `aria-describedby`; one does not come without the other.
`errorFrom` names another field (its `name`) whose message also describes
this one: a wrong password is about the email too, and is said once.
`errorId(name)` gives the id of a field's message.

## Form

A form somebody fills in and sends: in a database and, with nothing around it,
on its public page (`FormPage`). `FormCard` is the card with its button;
`FormShare` stands above the heading and says that it is public; `FormHeading`
is what it is called and what it is for, typed in place with `edit`;
`FormField` is one question with its answer, by `kind`: `text`, `number`,
`date`, `one` of a list (the device's own list), `several` (chips to press),
`tick`, or `other` controls such as `FilesEditor`. `error` is said under the
field and tied to it. `FormSent` takes the card's place once it was sent, or
where there is no form. `halfTyped` names the field that holds half a number or
half a date, which reads as empty. `finger` makes every control 44px high.

They know nothing of properties: `database/AnswerForm.tsx` turns a database's
properties into these. Not for settings in a panel (`PanelParts`) or a sign-in
(`Field`).

## CodeField

A labelled box for source text: several lines, monospace, no spell check,
taller by dragging its corner (a diagram's Mermaid code). `hint` is a muted
line under it, tied as its description; `error` marks it invalid as Field's
does. Field's sibling: the same label, edge and focus.

## ColumnRow

Blocks side by side: `ColumnRow` is the row, `Column` each column (it takes
the editor's attributes, so it can be the editor's element). `widths` are
percents of the row, as stored (70/30). With `onResize`, a divider sits in
each gap: drag it, or focus it and press the arrow keys, and the two columns
beside it trade width, never under 15 %; the split shows on it while it
moves (`splitLabel`), and `onResize` gets the new widths once, when it ends.
A row narrower than 480 px (a phone) puts them one under the other with
no dividers; `stacked` forces it.
One of the two components with a `style`: the grid's tracks, from the widths.

## KeyboardBar

A band at the bottom of the screen, held above the on-screen keyboard: the
editor's phone toolbar (a `Toolbar` with `surface="bar"`) goes in it. It is
fixed, and lifted by the keyboard's height, read from `window.visualViewport`
whenever that resizes or scrolls (`keyboardInset.ts`); iOS Safari's keyboard
shrinks only the visual viewport, so a plain bottom bar sat behind it
(#1357). A spacer with the bar's box stays in the page, so the last line of
text scrolls clear of it. The other component with a `style`: `bottom`, the
keyboard's height (owner, 2026-12-10).

## Tabs

A row of tabs over one panel: the views of a database embed. `items` are the
tabs, `value` the open one, `children` what the panel shows for it. Base UI
gives the roles and the arrow keys along the row; `label` names the row. The
open tab has a background, the others are muted. A row wider than its place
scrolls sideways, the open tab in sight. `end` stands beside the tabs at the
end of the row: a screen's main button. `finger` makes the tabs 44px high and
wide at least.

`menu` gives each tab a menu: the open tab shows ▾ and a second press opens it,
and so do a right click and Shift+F10 on any tab. `add` is a + after the last
tab. `after` follows it, for what holds for all of them ("Locked").

`quiet`, for tabs between lines of text: `add` and `end` show under the pointer,
with the focus inside, and always where nothing hovers. `resting` stands in the place of `end` until then ("Filtered").

## Table

A database's table: headings, rows, groups with a foot each, a foot for the
whole. The caller gives the rows and says what a cell shows; the table owns
the layout, the keyboard and the two forms.

On a wide screen it is a grid with one Tab stop. The arrow keys move between
cells, Home and End to a line's ends, with Ctrl/⌘ to the table's. Enter presses
a cell's one control (with Ctrl/⌘, as Ctrl/⌘+click) or steps into a cell with
several, where Tab goes through them; Escape goes back to the cell. A right
click, ⋯ under the pointer or Shift+F10 opens the row's `menu`. `naming` makes
one row's name a field, for a new row and for Rename.

`stacked` is the same rows on a phone: the name with its checkbox (`lead`) and
⋯, the properties under it two side by side with the label above the value. A
value of `null` is left out; one that is `long` gets the full width.

`quiet` is the grid as a list: no headings and no foot, the values behind
the names, each said by its property's name under the pointer. With `finger` it
is a phone's: a row stays one line, with ⋯ on it, and the rows scroll sideways
together.

`groups` in place of `rows` gives each its header (fold, heading, count, + New
from `addToGroup`, ⋯ from `groupMenu`) and its own foot; `newGroup` ends them
with a button for another. With `calculate` every figure of a foot is a button
that chooses what it counts, and a phone's line of figures is one button for all
columns; `columnMenu` makes each heading a button that opens the column's menu,
and `addColumn` ends the headings with a + for another column.

`arrange` lets the columns be moved by dragging a heading and sized by its edge
(a double click gives the usual width back; Shift+← and → on the heading do the
same by keyboard). `moveRow` lets a row be dragged by its name, to another
group too, or moved with Ctrl/⌘+Shift+↑ and ↓; the caller says where it `can`
land. A drag starts after a few pixels, never by touch, and Escape calls it
off; a line shows where it lands (`tableDrag.ts`). `tree` says that rows stand
under rows: `name` gives each its `depth` and, with rows under it, a `fold`,
which Space on the name presses as well.

Above 200 rows, only the blocks of 50 near the screen are drawn. The block with
the focus stays, and so do the rows named in `keep`. The browser's own find
does not see the others. Give it stable `cell` and `name` functions there, or
every block is drawn again whenever its parent is.

## Card

A row as a card, on a `Board` and in a `Gallery`: `picture` (an address, a
gradient or a symbol; the sign of a picture where there is none or it does not
load), `name`, `fields` (controls that change a value on the card), `chips`
(coloured values), `facts` (the small ones; `named` puts the property's name in
front), and `rest`, a button ("+2 more") that shows what was left out in place.
The whole card is the name's link. A value too long ends in "…"; the name wraps.
`menu` opens from ⋯, a right click or Shift+F10. `finger` makes its controls
44px. With `naming` its name is a field instead of the link: a new card, or
Rename. `tab` and `drag` are for the parent that arranges the cards.

## Gallery

`Card`s in lines, as many beside each other as fit and all as wide; one on a
phone. The caller says what a card shows. One Tab stop: the arrow keys go from
card to card, Home and End to a line's ends, with Ctrl/⌘ to the gallery's; Tab
goes on through what the card in use has besides its name, Escape back to it.
Above 200 cards only those near the screen are drawn, never leaving out the one
in use, the one that is named or the one whose page is open (`current`). Give it
the same `rows` and `card` while nothing changed.

## Board

Columns of `Card`s side by side in a box that scrolls sideways, on a phone
(`finger`) with the next column at the screen's edge. `lanes` adds a row of
them for each lane, which folds. The caller gives the cards of each cell,
always the same list while nothing changed, and what a card shows; `add` puts a
+ in each column (in each cell with lanes), `hidden` a line under the board,
`naming` a field for one card's name, in the first cell that holds it.

One Tab stop: ↑ and ↓ go through a column (its +, its cards, a card's "+2
more", the lanes' headings), ← and → to the next column that has something,
Home and End to a column's ends, with Ctrl/⌘ to the board's. `move` lets a card
be dragged, by a finger once it has held it (`tableDrag.ts`), or moved with
Ctrl/⌘+Shift and an arrow; `place` says where it would stand, null for a
refusal. The place is drawn as an empty card, between lanes as a line. Without
`move` nothing can be picked up.

`columnMenu` makes each heading a button that opens a menu, and the first stop
of its column. `moveColumn` lets a column be dragged by its heading, or moved
with Ctrl/⌘+Shift and ← or →; a column that is `fixed` stays last.

Above 200 cards only those near the screen are drawn, never leaving out the one
in focus or on its way.

## Calendar

A month of days with the rows of each. The caller says which `rows` stand on a
day, always the same list while nothing changed, what each says and in which
colour, and every word (`words`); which days a month shows is `web/`'s
`monthDays.ts`. A full day draws two rows and "3 more", which opens the rest in
a panel; so do the rows without a day (`undated`). `add` puts a + on each day,
under the pointer or where the keyboard is.

One Tab stop: ↑ and ↓ go through a day (its +, its rows, "3 more") and on to the
same weekday a week further, ← and → to the next day that has something, Home
and End to a week's ends, Page Up and Page Down turn the month. `move` lets a
row be dragged to another day, by a finger once it has held it
(`tableDrag.ts`), or moved with Ctrl/⌘+Shift and an arrow: a day, or a week.

On a phone (`finger`) a day shows its number and up to three marks, and is a
button; the chosen day's rows are listed below, from where they can be dragged
onto a day.

## Timeline

Rows as bars over their days, by day, week or month. The caller says which days
a row has (`bar`) and what a drag makes of them (`move.drag`), what each says and
in which colour, and every word (`words`); how wide a day is, and what stands
over the lines, is `web/`'s `timelineBars.ts`. `bar`, `row`, `rowKey`, `words`,
`onOpen` and `menu` have to be the same from one render to the next: a bar on its
way draws its own block of rows, and a new function would draw them all.

Without a `scale` it takes the one that suits the days there are, and a day is
as wide as the scale says or wider, until the view is full. Another scale keeps
the day in the middle.

One Tab stop, on a row's name, as names stay in sight: ↑ ↓ Home and End go
through the rows and bring each bar into view. The bar is the same link for the
pointer alone. `move` lets it be dragged, whole or by an end, by a finger once
it has held the row (`tableDrag.ts`), or moved by a day with Ctrl/⌘+Shift and ←
or →. The bar itself goes along, a day at a time, and says its days beside it.
`add` draws a last line whose button stands at a day: under the pointer, or
moved with ← and →.

On a phone (`finger`) the name stands above its bar, which is no link there: a
tap anywhere on the row opens it. An empty one for a reader takes the focus
itself, so that the keyboard can scroll it.

## Chart

Bars, bars on their side, a line or a donut (`shape`), by Chart.js on a canvas
in the colours of `web/`'s `chartTheme.ts`. It comes with that library: load it
only with a view that draws one. The caller gives each part its name, its value,
the value as it reads and the token it is painted with; other `parts` change the
chart that is there instead of drawing it from nothing.

A canvas is nothing to a keyboard or a screen reader, so every part is a button
too, its name and its value. They are the legend, and one Tab stop: ← → ↑ ↓ Home
and End go through them, and the one with the focus is lit in the picture. With
`legend` "none" they are hidden until the focus is in them; "right" goes below on
a phone (`finger`). What is said over a part and a donut's total (`centre`) are
text on the page. A part without a `hint` does nothing when pressed. `plot` on
its ref gives the picture at twice its pixels.

`ChartFrame` holds one: the caption, a few actions across from it, what is said
under it (`notes`), and what stands below. `ChartNumber` is one number in a
chart's place, and `ChartTable` every group in rows, those that are not drawn
muted.

## RowList

Rows by date in a list, each with its colour, its values on a line and ⋯: below
a phone's month, and in the panel (`RowListPanel`) that `Calendar` and `Timeline`
open for a full day and for the rows without a date. Fifty at first, and more on
demand.

## ToggleGroup

A few choices of which one is on, applied at once: a timeline's Day, Week or
Month. ← and → go between them without choosing, so passing by saves nothing;
pressing the one that is on leaves it on.

## Carried

What is on its way under the pointer, for `Board` and `Calendar`: a copy of the
card or row, as wide as that was. `follow` is set to what moves it, so nothing
else is drawn anew on the way. Hidden from a screen reader; it takes no focus
and no press.

## ValueEditor

The parts a database's values are edited with, the same in a table's cell, on a
phone's row and on a row's page. `EditTrigger` is the value as a button.
`LineEditor` is text, a name, a number, a date or a link typed in its place:
Enter or leaving saves, Escape keeps the old value. `LiveField` is one inside a
panel whose value counts as it is typed (`most` letters at most; `setting` gives it
the look of the settings beside it); `SavedField` is one saved when it is
done (Enter, leaving it), which can `refuse` a text and say why. `EditorPanel` holds the
longer ones, a popover under the value or, with `sheet`, a sheet on a phone:
`ChoiceEditor` (one or several from a list, found by typing, with `create` for
a new one), `ChecklistEditor` and `FilesEditor`. A panel in several steps gives
it a `head` with a way back, a `step`, which the focus follows, and a `foot` that
stays while the rest scrolls. `finger` makes every control
44px high.

They know nothing of properties: `database/EditableValue.tsx` turns a property
into these and says what is stored. Use that one on a screen.

## OptionChip

One value picked from a list, the same wherever it stands: `kind="option"` on
its hue's wash, `person` with a face, `row` for a row of another database with
its symbol (`muted` when its title is not known). A long name is cut; the whole
one is its tooltip and is read out. `ChipRow` puts several on one line with the
rest counted, or wraps them.

## Meter

A number against its whole, as a `bar` or a `ring`, with the figure beside it.
The drawing is hidden from a screen reader; the figure says it.

## FileChips

The files of a value, small: a thumbnail or a page glyph and the name, opening
the file in a new tab. `closed`: names only, for files that nobody can open yet
(a visitor's, before the form is sent).

## ChipPopover

A chip that says what is set (`name` drawn stronger, `text`: "Status is Next",
an `icon`) and opens a panel under it to change it (`children`). `look="unset"`
is a filter still without a value. It takes focus as a popover does; Escape or
a press outside closes it and focus returns to the chip. `panelLabel` names the
panel. With `sheet`, on a phone, the chip is 44px high and the panel a sheet
that `doneLabel` closes. `open` and `onOpenChange` hold it from outside, for a
chip that appears with its panel open.

## FilterBar

One bar for what narrows and orders a view: the `sort`'s chip, a `ChipPopover`
for each filter (`children`), + Filter with a list found by typing (`add`), and
`own`: Reset and Save for everyone, given only while something differs from
what everyone sees. It wraps; with `finger`, on a phone, it is one line that
scrolls sideways. `OwnButtons` with `wide` repeats those two in a phone's sheet.
It knows nothing of properties: `database/useFilterBar.tsx` fills it.

## Alert

A message about a whole form or screen, read out as it appears
(`role="alert"`): a disabled account, too many attempts, the server out of
reach. A message about one field is that `Field`'s `error` instead. With
`tone="note"` it says that something was done and can be undone, in a neutral
look and read out when it suits (`role="status"`).

## OnDemand

A part loaded on demand (`React.lazy`), and what happens when its chunk does
not arrive: offline, or a tab left open over a release (#1465). Without it the
rejected import reaches the root and the whole app goes white. Every `lazy()`
part in `web-next/` sits in one, in place of a bare `Suspense`. It shows
nothing while loading. When loading fails it shows `failed` in its place (an
`Alert`, for a part with a place on the screen, such as the editor) and calls
`onFailed` once (for a menu, a sheet or the search box: close it and say so
where the screen says things). A failed import stays failed until a reload,
so a caller that unmounts it in `onFailed` is told again on the next try. It
draws nothing of its own and has no text: `failed` arrives translated.

## Page

The shell's page: one centred column with the page's one heading and its
content, spaced from the tokens, so a screen needs no layout classes yet.
Later screens bring their own layouts (#1211).

## TextArea

A box for a few lines of text: a comment. It grows with what is written, from
two lines up to a popover list's height, then scrolls, and has Field's look
(the edge in the accent when focused). `label` is read out, not shown: the box
sits under what it is about. Not `Field`, which is one line with a visible
label.

## SidePanel

A panel beside the page: the comments. On a wide screen it stands at the
right under the page header (`comments-panel.top`), `comments-panel.width`
wide, and the page makes room for it; it takes no focus and closes by its
button. With `sheet` it is a phone's sheet from the bottom, from Base UI's
dialog: focus goes in, Escape or a press on the page closes it. A head with
`title`, a muted `count` and the close button; an optional `bar` (a filter);
the body, which scrolls; an optional `foot` that stays (the box for a new
comment). In a row's peek, `within` puts it in that panel: `beside` its page,
or `over` it, where Escape closes it before the row.

## Peek

A database's row open without leaving the database: `side` at the right, with
the table beside it in use; `center` over the dimmed table; `full` where there
is no room for either. Focus goes in when it opens or `shows` another row, and
to `returnTo` when it closes. Escape closes it unless something open over it
wants the key, or a text has the caret: that Escape leaves the text. A press on
the dimmed table closes `center`; `center` and `full` keep Tab inside. The
caller fills it with a bar that stays and a body that scrolls. Not for a
question or a form: those are dialogs.

## HeadField

A page's title or description as a field that looks like the text it holds: no
box, as high as the text, a line at its foot under the pointer and in the focus
colour while it is typed in. The title is a heading (`level`) and one line of
text: Enter calls `onEnter`, a pasted line break becomes a space. `readOnly`
shows the text alone.

## Cover

The band across the top of a page: an uploaded picture, or `gradient:` and the
CSS of one. Its buttons are `children`, at the lower right: seen under the
pointer or with the keyboard, always on `touch`. A picture that does
not load leaves a plain band of the same height. Lower on a phone (`finger`).

## CoverPicker

A button that opens the choice of a cover: Upload image, and the `gradients` as
swatches (one Tab stop, the arrow keys move among them). It stays open and busy
while `onUpload` runs; what went wrong is the caller's to say.

## GradientFill

A cover's gradient filling the box it is in, drawn as an SVG because nothing
here takes a style. `shape` is the box's rough proportion. Used by `Card`,
`Cover` and `CoverPicker`.

## TagChips

A page's tags, each on its colour's wash. Alone they are read; with `edit`
(TagField) a chip's name opens its colour and its × takes it off.

## TagField

A page's tags as something to change: `TagChips`, and a field that suggests the
tags in use. Enter, a comma or Tab takes the marked suggestion, or what is
typed; an empty Tab moves on; an empty Backspace takes the last tag off; Escape
closes the suggestions.

## Breadcrumbs

Where a page is, on one line: the pages above it as links, its own title last
(`aria-current`, no link, no heading). What does not fit ends in "…".

## PropertyList

A row's properties on its page: a name with its value beside it, one under the
other (a description list), and those the database hides on row pages `folded`
under a button that counts them. Long names are cut, with the whole name on
hover. `finger` makes every line 44px high. The values are the caller's. `menu`
makes each name a button that opens the property's menu, and `add` ends the list
with a button for another.

## SortList

A list whose entries open and change places: a database's properties, the
options of a select, a status's options under its three groups. An entry is its
grip and one button with an arrow. The grip is dragged by mouse or finger, also
into another group; pressed, it has a menu with Move up and Move down, and the
arrow keys do the same. `returnTo` names the entry the focus goes back to when
its step of an `EditorPanel` is left.

Without `onOpen` the entries do not open: a view's groups, each with an `eye`
that says whether it is shown (`onEye`). An entry that is `fixed` has no grip
and comes last ("No Status").

## PanelParts

What a panel of settings is made of, inside an `EditorPanel`: `PanelSection`
around them (with a `title` where a panel has several), `Setting` (a name with its control beside it), `SelectSetting` (one
of a few from a menu; found by typing where there are many or `multiple`),
`ColourList` (one of the hues, by name), `PanelAction` (a line that does
something, `tone="danger"` for Delete; `icon` null under lines without one), `PanelStep` (a setting with a step of
its own: its name, its value, an arrow) and `AddLine` ("+ Option", a button that
becomes the field for the name). `finger` makes every line 44px high.

For words and what is typed there: `PanelNote` (a line of text; `live` where it
says what just happened, `tone="danger"` for what went wrong), `PanelInput` (a
line of text, with a `placeholder`, `secret` for a password; without `onChange` an address to copy,
selected as it is entered, with the button for it as `action`) and
`PanelButtons` (what the panel can do, side by side).

## Checkbox

A box to tick, from Base UI's checkbox: Space toggles it, `data-checked`
draws the tick. It has no visible label, so `label` names it for a screen
reader. In the editor it is a to-do's box; `onMouseDown` lets the editor keep
its selection when the box is pressed (spec 033). `finger` puts it in a 44px
target, in its middle or, in line with other values, at its `align` start.

## Toolbar

A row of commands, from Base UI's toolbar: one Tab stop, the arrow keys move
between its buttons. `surface` is `floating` inside a `Floating` (the text
toolbar over a selection) or `bar`, a band across the screen (on a phone,
above the keyboard). Its buttons are `Button` with `inToolbar` (`size="sm"`
for a pointer, `finger` for a finger). `ToolbarSeparator` parts groups; `ToolbarSpacer` sends what follows
to the far end of a `bar`.

## Floating

A raised panel held to a point on the screen, from Base UI's popover: the
text toolbar over a selection, the slash menu under the caret. It never takes
focus, opening or closing, because the person keeps typing in the editor that
drives it. `anchor` returns the rectangle it hangs from; `side` is `top` or
`bottom`; Escape or a press outside calls `onDismiss`.

## Menu

A list of commands that takes focus: the block menu. The arrow keys move
through it, Enter runs an item, Escape closes it; `onClose` says whether
Escape did, and focus goes nowhere on its own, so the editor puts the caret
back in its block. `MenuItem` has an icon, a label, a muted `hint` (a
shortcut), `checked` and `danger`. Given `checked` at all, an item is a
choice and says so to a screen reader: a `menuitemradio` among values, or a
`menuitemcheckbox` with `multiple` (reactions), with `aria-checked` (#1469);
the tick is for the eye. `MenuSubmenu` opens beside it;
`MenuSeparator` parts groups. With `sheet` it is a phone's sheet along the
bottom of the screen, from Base UI's dialog, with rows a finger can hit, and a
submenu replaces the rows under a Back row; `onBack` puts one above the menu
itself, for a sheet that another sheet opened. An item with `keepOpen` leaves
the menu open (several ticks), a `disabled` one stays in place, faded. A
submenu shows its `value` muted, and scrolls when it is `long`. Not `OptionList`, which leaves
focus in the editor while the person types.

## DropLine

Where a dragged block will land: a 2px line in the focus colour along one
`edge` of the box it is drawn in (top, bottom, left, right). The box is
positioned and the line follows it, so it needs no coordinates of its own:
a block's wrapper draws it above or below the block, a `Column` at its side
for a new column. Hidden from assistive technology; the drop itself is what
changes the page.

## IconPicker

A symbol picker (spec 033, callouts; the owner's mockup of 2026-12-08). A
button shows the symbol; it opens a panel with an Emoji and an Icons tab, a
search, a grid of choices (one Tab stop, the arrow keys move in it), the
icon's colour and, with `background`, a background colour, both as radio
groups of the nine hues (`hues.ts`: a wash and an ink per hue, from tokens).
`onRemove` adds Remove. `readOnly` shows the symbol alone. The value is
stored as `symbol.ts` reads it: an emoji or `lucide:Name[:hue]`, the page
icon's form. Icons are web/'s curated Lucide set and emoji web/'s list, each
loaded the first time it is needed (`lucide.ts`). `SymbolGlyph` draws a
stored symbol at the size of a line of text. Every word comes in `labels`.
With `page` it picks a page's icon: a picture can be uploaded, and the Material
set is there beside Lucide. `trigger` is the button: the symbol in a line, large
at the head of a page, or a label that adds one.

## SymbolGlyph

A stored symbol drawn at the size of a line of body text (`large` for a card's
picture or a page's head): an emoji, a Lucide or Material icon
(`lucide:Name[:hue]`, `mdi:…`) in its hue, or an uploaded picture. An empty box
of the same size until the icon set has loaded. Its own file so a screen that draws many icons
(the sidebar) does not load `IconPicker`'s popover; shown in the catalogue's
IconPicker section with every hue.

## OptionList

A list of choices driven from elsewhere: the slash menu. Focus stays in the
editor, which moves the `active` option with the arrow keys and names it with
`aria-activedescendant` (`optionId`). Options come in labelled groups, each
with an icon and an optional muted hint (the Markdown shortcut). A press
picks; hovering makes an option active. `empty` is shown when the filter
leaves nothing. Not a `Menu`: a menu takes focus, and the text being typed
would go to it.

## Avatar

A person's picture, or the first letter of their name until it loads or if
there is none, on a `tone` from the data colour roles. `toneFor(id)` gives a
person the same tone on every screen. `AvatarStack` lines up who is on a
page now, with one `label` for the whole row ("2 people here"). A person's
own colour setting is a hex value no class can name; it comes back with the
screens (#1211).

## RemoteCursor

Where someone else is in the text you are editing. `RemoteCaret` is their
caret: a line in their `tone` with their name above it. `RemoteSelection`
underlines what they have selected in the same tone. The editor draws both
inline in the text (slate-yjs decorations), so they move with it. The tone is
`toneFor(their id)`, the same as their avatar's. Near the end of its
block (or of the box that scrolls it) the name runs back over the text, so it
never widens the page and is never cut off.

## TextSurface

The area a page's text is written in: Plate's editable content with the
page's text look, inside a `<Plate>`. It shows no focus ring (the caret is the
focus) and keeps room below the last line. The blocks inside are drawn by the
editor's renderers, not by this component. Use it once per editor.

## Tree

The sidebar's tree of pages (spec 034). It draws the `nodes` it is given and
fetches nothing; `expanded`, `current` and every action come from the
caller. The ARIA tree pattern: one row in the tab order, ↑ ↓ Home End move,
→ opens a branch or steps into it, ← closes it or steps out, Enter opens the
page, Shift+F10 or the menu key calls `onMenu`. Each row has a chevron, an
optional `icon`, the title and a muted `mark` ("Shared", "Collection"), and a
`hint` where opening it does something else than show it; `+`
(`onAdd`) and `⋯` (`onMenu`) show on hover and focus, always on `touch`;
the keyboard has no `+`, so the `⋯` menu must offer the same command.
Indent is nesting (each open branch's rows sit in a padded group);
`indentUpTo` stops it past a depth on a phone. With `onDrop`, rows drag
(not on touch): the upper quarter of a row drops before it, the lower after
it (`DropLine`), the middle inside it (a tint); never into itself or below.
A row can be dragged from one tree into another (a workspace's two sections).
`acceptsInside` says which rows take a page inside them: one that does not
(a database) has no `+`, and a drop on it goes before or after it. A
right-click on a row calls `onMenu` too. `renaming` turns that row's title
into a field (`renameLabel`), its text chosen: Enter or leaving it calls
`onRename` with the new title, Escape with null, and focus goes back to the
row.

## NavRow

A command row of the sidebar (spec 034): New page, Search, Trash, the
workspace switcher, the person at the foot. Full width, its icon, label and a
muted `hint` (a shortcut) at a tree row's height,
so the sidebar reads as one list; a `Button` is centred and as wide as its
label. `current` marks the screen it leads to; `pressed` makes it a switch,
on or off (a tag that filters the notes), drawn as `current` when on; `menu` makes it open a menu
(read out as such, a select's arrows at the right, `expanded` while open);
`strong` for the workspace's name; `touch` a finger high. `inTree` puts
its icon and label in a `Tree`'s icon and title columns (after a gap as wide
as the tree's chevron), for a command that sits among a tree's rows: the
sidebar then has one left edge for its text.

## Drawer

The phone's sidebar: a panel from the left over the page, from Base UI's
dialog, `popover.width` wide and never wider than the screen. Focus goes in,
Escape or a press on the page beside it closes it, and focus goes back to
the button that opened it. It has no head of its own: the caller fills it.

## SearchBox

A box for finding something by typing: search and the trash. A dialog near
the top of the screen (`dialog.width.md`), the field first, then the list,
which scrolls, then an optional foot of key hints (`keys`). Without
`actions` the field drives a listbox (a combobox): ↑ ↓ move the active row,
Enter picks it, and focus stays in the field. With `actions` (the trash) the
rows are a list, each a button that picks it beside the row's own buttons;
↓ from the field and ↑ ↓ between rows move focus. `heading` sits over the
list ("Recently opened"); `empty` shows when there is no row. With `touch`
(a phone) the rows are a finger high. A row's title keeps its width and its
`hint` gives way first. `time` (when it was deleted) sits at the row's end and
is never cut; do not put a time in the hint, where a phone cuts it first.

## ConfirmDialog

A question asked before something that cannot be taken back (the trash's
Delete forever). Base UI's alert dialog at `dialog.width.md`: the `title`
asks it, `body` says what follows, then Cancel and the confirming button,
which names what it does (`confirmLabel`, never "OK") and is red with
`destructive`. Cancel has the focus when it opens, so Enter alone destroys
nothing; Escape answers Cancel, a press beside it does nothing, and focus goes
back to where it was opened from, or to what `returnTo` names when the answer
draws that anew. With `touch` (a phone) the buttons are a
finger high.

## DocTabs

The row of open pages above the top bar. Each tab opens its page; its ×
(named by `closeLabel`) or a middle click closes it. The page on screen is
marked (`aria-current`). A tab closed from the keyboard hands focus to the
tab that takes its place. Too many for the window, the row scrolls sideways.
Not `Tabs`, which switch a panel under them: these are buttons between pages.

## FullScreen

A screen of its own over the whole window, for what needs all of it and is left
again: a page's versions. A head with its name, what it is of (`note`) and
Close; under it `aside`, a list to choose from with a line at its foot, beside
`children`, what was chosen, with its own `bar`. On a phone the caller gives one
of the two at a time and a `back`, which Escape takes too; `foot` holds the main
action there. Tab stays inside, and the focus goes to `returnTo` when it closes.
Not for a row of a database, which is `Peek`, nor a question (`ConfirmDialog`).

## VersionList

A page's versions under their days, newest first: who, at what time, and a
quiet word at the end (`hint`). The one on the screen is marked
(`aria-current`). One Tab stop; the arrow keys, Home and End go through all the
days, and with `follow` show each version on the way, where it stands beside the
list. `autoFocus` takes the focus when it appears. `touch` gives each a finger's
room. Not `NoteList`, whose rows are links to pages.

## TemplateList

The templates of a gallery: a card for each, its icon, title, a line of its
description (cut at the edge) and its tags. The one shown beside the list is
marked (`aria-current`). One Tab stop; the arrow keys, Home and End go through
them, and with `follow` show each on the way. `touch` gives each a finger's
room. Not `VersionList`, which goes by day, nor `NoteList`, whose cards are
links.

## PlainText

Text as it is stored, in the mono typeface, its lines and spaces kept: what is
in a template, as its Markdown. Long lines go on below. Nothing in it is drawn
as more than text.

## NoteList

The notes of Notes mode: a card for each, its title (an icon before it if
the page has one), its first line (cut at the edge), and when it last
changed. The note on screen is marked (`aria-current`). Each is a link to
its page (`href`): a plain click is the app's (`onOpen`), a middle click or
one with a modifier the browser's. With no notes it says `empty`. `touch`
gives each a finger's room. Not `Tree`, whose rows are one line.
