# Research: spec 032, the new interface on shadcn and Tailwind

Decisions for the plan, each with the options turned down. Versions read from
the npm registry on 2026-12-07.

## R1 — Tailwind 4, fed from the one token build

**Decision**: Tailwind 4.3.5 through its Vite plugin, as a build step of
`web-next/` only. `build-tokens.mjs` gains a second output,
`web-next/src/theme.css`: one `@theme inline reference` block that resets
Tailwind's own scales (`--color-*: initial`, `--text-*: initial`, and the
same for spacing, radius, shadow, font, weight, leading, z) and maps each
token group to Tailwind's namespace as a `var()` of the token's own custom
property (`--color-primary: var(--color-primary)`, `--text-sm:
var(--font-size-sm)`, `--spacing-200: var(--space-200)`). `web-next/` imports
`web/src/tokens.css` itself for the values, light and dark.

Tried on 2026-12-07 with `tailwindcss` 4.3.5 in the scratchpad: with `inline
reference` a utility compiles to `background-color: var(--color-primary)`,
no theme variable is written to `:root` (so the same name does not refer to
itself), and `text-red-500` produces nothing once the palette is reset. An
arbitrary value (`bg-[#fff]`) still compiles: R4's check refuses it.

Because the theme names only point at variables, a changed value lands in
`web/src/tokens.css` alone and both frontends follow (SC-004); `theme.css`
changes only when a token is added or removed, and the build's `--check`
mode fails when the committed file is stale, as it does for `tokens.css`.

Dark needs nothing in Tailwind: `tokens.css` already switches every role on
`[data-theme='dark']` and the system setting. Tailwind's `dark:` variant is
refused by R4, so a screen cannot give a role a second dark value.

**Rejected**: a Tailwind config file in JavaScript (v4 reads the theme from
CSS; a JS config is the legacy path); writing the token values into
`@theme` (two copies of every value, dark kept apart by hand again); a copy of
`tokens.css` inside `web-next/` (two sources); keeping Tailwind's default
scales next to the tokens (`p-4`, `text-red-500` would be a second
vocabulary).

## R2 — shadcn's components, Base UI style, without `className`

**Decision**: the components come from shadcn's registry in its Base UI
style (shadcn 4.24.1; Base UI 1.9.0, the version `web/` pins). They are copied
into `web-next/src/ui/` and changed in three ways: the `className` and
`style` props are removed from each component's type (so a caller cannot
pass them; TypeScript refuses it before the check does), `cn()` and
`tailwind-merge` go (with nothing to merge from outside, there is nothing to
merge), and every class names a token role through R1's theme. Variants stay
with `class-variance-authority` 0.7.1 (Apache-2.0), as in shadcn, so a later
copy from the registry reads the same. Each component spreads the caller's
props first and its own class last, as `web/src/ui/Button` does, so nothing
from outside changes the look.

Components in this step (Q1, option A): `Button` (emphasis, tone and size as
in `web/src/ui/Button`, sizes on `button.height.*`), `Field` (label, input,
error, description; Base UI's Field), `Alert` (a form-level message with
`role="alert"`), and `Page` (the shell's centred layout: width, padding and
the space between its children, so screens need no layout classes yet).

**Rejected**: shadcn's Radix style (the project's primitives are Base UI);
keeping `className` and checking only "look" classes (R4 could not tell layout
from look, the owner's rule closes the door entirely); writing the components
from scratch (later copies from shadcn's catalogue, the reason for the move,
would not line up).

## R3 — Theme and typeface before the first paint

**Decision**: `web-next/src/main.tsx` reads `nigari-theme` from the browser
before rendering and sets `data-theme` on `<html>` (only for `light` or
`dark`; `auto` or nothing leaves it unset, so `tokens.css` follows the
system), the key and values the current frontend writes (FR-002). It only
reads it; a control to change it comes with the screens (#1211). The two
bundled faces come from the same `@fontsource-variable` packages as in
`web/`. `color-scheme` (native widgets: date pickers, scroll bars) moves from
`index.html` to `styles.css`, set per theme as `web/src/styles.css` does.

The typeface choice (`nigari-font`, "system" or "brand") is not read in this
step, found while building: in `web/` the system stack is a rule in
`styles.css`, not a token, so honouring it here would mean a literal font
list. The token's stack (Inter first) is used; the choice arrives with the
screens, with a token for the system stack.

**Rejected**: a script inside `index.html` (the module loads before any
render anyway, and an inline script would be the only one in the app);
storing the choice on the server (the current frontend keeps it in the browser;
a change is a step-5 decision).

## R4 — `check-ui.mjs`: Tailwind decides what a class is

**Decision**: a new script, `web-next/scripts/check-ui.mjs`, run by `npm run
check` in `web-next/` (so by the gate and CI). It parses every `.tsx`/`.ts`
under `web-next/src/` with the TypeScript compiler (a devDependency already)
and collects the class strings: `className` attributes, and string arguments
to `cva(...)` in `ui/`. Each class is handed to Tailwind's own design system,
loaded from `theme.css`, and refused when:

- it produces no CSS (a misspelling, Tailwind's palette, a default scale
  step): "unknown class";
- it carries an arbitrary value, property or variant (`[…]`; Base UI's
  states use the bare form, `data-disabled:`), or a `(--x)` variable that is
  not a token (a `--palette-*` included);
- the CSS it produces holds a length, number or colour that is not a token's
  `var()`: Tailwind accepts bare numbers for some utilities whatever the
  theme says (`opacity-50`, `z-10`, `w-1/2`), so the output, not the name, is
  judged. Keywords (`0`, `100%`, `auto`, `none`, `inherit`, `currentColor`,
  `transparent`) pass;
- it uses the `dark:` variant (R1).

Tried on 2026-12-07 (scratchpad, Tailwind 4.3.5, with a `loadStylesheet`
callback the API requires): `text-red-500` and a made-up class produce no
CSS once the palette is reset; `bg-[#fff]`, `dark:bg-primary` and
`opacity-50` do, which is why those three rules read the class and its
output rather than rely on Tailwind's answer alone.

And, from the syntax tree, it refuses outside `ui/`: `className` or `style`
on a component (a capitalised JSX tag); `style` anywhere; raw `<button>`,
`<input>`, `<select>`, `<textarea>`; `role="dialog"`. Inside `ui/`, `style`
is refused too in this step (nothing needs it yet).

The design system is loaded through `__unstable__loadDesignSystem` and its
`candidatesToCss`, an unstable export: Tailwind is pinned to an exact
version, and the self-tests (below) fail if an upgrade changes the export.

Self-tests: `check-ui.mjs --self-test` writes each refused pattern into a
temporary folder and expects a refusal naming it, and one allowed file
expecting none, as `check-build-tokens.mjs` does for `check-tokens.mjs`.
Mutation-checked: each rule disabled in turn must fail its self-test.

No budgets: the folder starts at zero, so every rule is a plain refusal, not
a ratchet. `check-tokens.mjs` keeps guarding `web/` unchanged.

**Rejected**: an ESLint plugin for Tailwind (a dependency tree and a config
for one rule set, and it reads Tailwind's config, not our theme); regular
expressions over the source like `check-tokens.mjs` (cannot tell which class
Tailwind accepts; misses classes split across a `cva` call); budgets (nothing
to ratchet down from).

## R5 — Errors tied to fields

**Decision**: `Field` takes an `error` text and, when given, shows it under
the field, sets `aria-invalid` and puts the error's id in
`aria-describedby` (Base UI's Field does the wiring). A screen cannot get one
without the other. On sign-in: `bad_credentials` shows under the password
field, with the email field also invalid and described by the same message
(`Field` takes the id of a message another field shows); `2fa_invalid` and
the `2fa_required` prompt show at the code field, which takes focus;
`account_disabled`, the rate limit and network failures are form-level, in
`Alert`, and mark no field. Typing in a field clears its error.

**Rejected**: one alert above the form for every error (what the audit found:
nothing ties it to a field); marking every field invalid on every error (a
disabled account is not a wrong email).

## R6 — A catalogue for `web-next/`

**Decision**: `web-next/catalog/` with its own Vite config, as in `web/`:
each component in every state, light and dark (`?theme=dark`), on
`tokens.css` and `theme.css` alone, never shipped. `web/tests/catalog.mjs`
takes the folder as an argument so the same axe scan, keyboard path and
reference shots run on both. The README in `web-next/src/ui/` states the
folder's rules.

**Rejected**: sections in `web/catalog/` (two styling systems on one page);
Storybook (a dependency tree for four components).

## R7 — Licences

**Decision**: `scripts/licenses.mjs` reads `web-next/package.json`'s
dependencies too (`class-variance-authority` and `@base-ui/react` there), and
gains one entry for shadcn's MIT notice, because its code is copied in and is
no dependency. `THIRD-PARTY-NOTICES.md` is regenerated by the script, never
edited by hand.

## R8 — Bundle

**Decision**: the cap stays `nextBundleGzip` 109,208 B (47,768 measured on
2026-12-05 + 60 KB). Base UI's Field, `cva` and the fonts' CSS are small next
to 60 KB; the plan measures the first build and only reports. A raise would be
the owner's call.
