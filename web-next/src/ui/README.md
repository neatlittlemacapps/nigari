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
of a field (`button.height.md`), or `sm` for toolbars and dense rows. `type`
is `button` unless given, so a button in a form submits only when asked.

## Field

A labelled text input. `label` is tied to the input. `error` shows its
message under the field, marks the input `aria-invalid` and names the
message in its `aria-describedby`; one does not come without the other.
`errorFrom` names another field (its `name`) whose message also describes
this one: a wrong password is about the email too, and is said once.
`errorId(name)` gives the id of a field's message.

## Alert

A message about a whole form or screen, read out as it appears
(`role="alert"`): a disabled account, too many attempts, the server out of
reach. A message about one field is that `Field`'s `error` instead.

## Page

The shell's page: one centred column with the page's one heading and its
content, spaced from the tokens, so a screen needs no layout classes yet.
Later screens bring their own layouts (#1211).
