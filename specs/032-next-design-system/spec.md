# Feature Specification: The new interface is built on shadcn and Tailwind

**Feature Branch**: `claude/sleepy-einstein-jy2kkc`

**Created**: 2026-12-07

**Status**: Draft

**Issues**: #1208 (step 2 of #1215)

**Input**: Issue #1208. Step 2 of the block-model work (#1215, `docs/decisions.md`,
2026-12-05, option C): the new frontend (`web-next/`) is built on shadcn and
Tailwind. The design tokens feed Tailwind's theme; light and dark keep working;
contrast checks keep running. The shadcn components nigari needs are set up so
that a component still owns its look (no restyling through `className` from
where it is used). New checks replace `check-tokens.mjs` for `web-next/`, and
the Design system row in `.specify/memory/surfaces.md` says which rules hold
where. From the shell's UX audit (PR #1240): inputs and buttons are 21 px tall,
and the sign-in error is not tied to its fields.

## Context

From the code graph (`codegraph explore` on the web-next shell, the token build
and the token checks, 2026-12-07) and the source:

- **`web-next/` is a shell with no styling.** `App` and `SignIn`
  (`web-next/src/App.tsx`) are bare HTML: browser-default inputs and buttons
  (the 21 px the audit measured), the error a `role="alert"` paragraph not
  linked to any field. Light and dark come only from `color-scheme` in
  `index.html`. Its `npm run check` is `tsc` plus the shared `check-i18n.mjs`.
- **The tokens are stated once**, in `web/tokens/` (primitives, semantic,
  component; DTCG 2025.10). `web/scripts/build-tokens.mjs` writes them as CSS
  custom properties to `web/src/tokens.css` and on the way fails when a text
  colour misses its WCAG ratio on a surface it names, in either theme.
  `check-build-tokens.mjs` tests that build. Dark is chosen by
  `[data-theme='dark']`, or by the system when no `data-theme` is set; the
  current frontend saves a person's choice as `nigari-theme` in the browser.
- **`check-tokens.mjs` reads only `web/src/`**: literal colours, font sizes,
  radii, shadows and `z-index` against budgets that only go down, palette steps
  in components (budget 0), raw `<button>`s and hand-made dialogs. Its rules
  are written for CSS files reading `var(--…)`; Tailwind utility classes
  (`bg-[#fff]`, `text-red-500`, `rounded-[3px]`) pass it unseen.
- **The current component layer** (`web/src/ui/`, spec 001/020) is Base UI
  1.9.0 with one CSS file per component. A component's state is a `data-*`
  attribute and its classes are never computed in JavaScript (spec 001
  FR-009). `ui/Button` still accepts a `className` and appends it, the door
  the owner's rule (a component owns its look, 2026-12-04) closes for
  `web-next/`. The heights to match are tokens: `control.height` 32 px,
  `button.height` sm 28, md 32, xs 24.
- **Bundle cap**: `check-bundle.mjs` already caps `web-next/`'s main chunk
  (spec 031); Tailwind and the components add to it.
- **Overlap.** No open pull request; nothing else in progress touches
  `web-next/`, `web/tokens/` or the token scripts.

## Clarifications

### Session 2026-12-07

- Q1: Which components does this step set up? → Only what the sign-in screen
  and the signed-in page use: button, field (label, input, error), alert and
  a page layout (option A). Turned down: B, counterparts of all 16 of
  `web/src/ui/` now (components built before a screen uses them, a larger
  bundle and pull request); C, A plus menu, popover and dialog for the editor
  step (three built ahead of use). Each later step adds the components it
  needs, under the same rules and check.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - The new interface looks like nigari, in light and dark (Priority: P1)

The owner opens the test instance (`NIGARI_NEXT=1`) and the sign-in screen and
the signed-in page look like nigari: its colours, type, spacing and control
sizes, from the same tokens as the current version. Switching the system to
dark, or having chosen dark in the current version on this browser, shows the
dark theme.

**Why this priority**: every later screen of the new interface is built from
this. Without the tokens in the new styling there is nothing to build on.

**Independent Test**: open the shell in light and dark; inputs and buttons are
the token heights; colours are the token roles; changing a role's token
changes both frontends.

**Acceptance Scenarios**:

1. **Given** the shell in either theme, **When** it is measured, **Then**
   inputs and the medium button are `control.height` tall, and every colour
   is a role from the tokens.
2. **Given** a browser whose saved choice in the current frontend is dark (or
   light), **When** it opens the new frontend, **Then** that theme is shown;
   with no saved choice the system's theme is.
3. **Given** a token changed in `web/tokens/`, **When** both frontends are
   built, **Then** both show the change, and nothing else had to be edited.
4. **Given** a role whose new value misses its contrast ratio, **When** the
   gate runs, **Then** it fails, as it does today.

---

### User Story 2 - Sign-in errors are tied to their fields (Priority: P1)

A person who mistypes their password, or whose 2FA code is wrong, is told so
at the field: a screen reader announces the error with the field, and the
field is marked invalid.

**Why this priority**: found by the shell's audit (PR #1240); the sign-in is
the only working screen, and the new field component is where it is fixed for
every later form.

**Independent Test**: sign in with a wrong password; the field reports
invalid and names the error as its description; with the right password the
mark is gone.

**Acceptance Scenarios**:

1. **Given** a refused sign-in, **When** the error shows, **Then** the fields
   it concerns are marked invalid and the error is their description.
2. **Given** a 2FA code asked for or refused, **When** the error shows,
   **Then** it is tied to the code field, which has focus.
3. **Given** the person types again, **When** the next attempt succeeds,
   **Then** no field is marked invalid.

---

### User Story 3 - A component owns its look, and a check holds the rules (Priority: P1)

Whoever builds a later screen in `web-next/` uses the components and cannot
restyle them from the screen: no `className` handed to a component, no colour,
size or radius that is not a token, no Tailwind default palette. A check in
the gate refuses each, so the rules do not rest on review.

**Why this priority**: the owner's rule (2026-12-04) and the reason spec 001's
budgets exist; without the check the new frontend starts collecting literals
from its first screen.

**Independent Test**: each forbidden pattern, put in a scratch file under
`web-next/src/`, fails `npm run check` in `web-next/` with a sentence naming
it; the shell passes.

**Acceptance Scenarios**:

1. **Given** a screen that passes `className` (or `style`) to a component,
   **When** the check runs, **Then** it fails naming the file and line.
2. **Given** a utility class with an arbitrary value (`bg-[#fff]`,
   `h-[21px]`) or from Tailwind's own palette (`text-red-500`), **When** the
   check runs, **Then** it fails.
3. **Given** a raw `<button>`, `<input>` or hand-made dialog outside the
   component folder, **When** the check runs, **Then** it fails.
4. **Given** the component folder itself, **When** it uses utility classes
   that name token roles, **Then** the check passes.

---

### User Story 4 - The components can be seen in every state (Priority: P2)

The owner, or a later session, opens a catalogue of the new components: each
in every state, in light and dark, as the current frontend's catalogue does.

**Why this priority**: the design-system surface asks a catalogue section for
every component; later steps add theirs.

**Independent Test**: open the catalogue; each component this step sets up
shows its states in both themes; it passes the accessibility scan.

**Acceptance Scenarios**:

1. **Given** the catalogue, **When** it is opened, **Then** every component of
   this step is shown in each state in light and dark.
2. **Given** the catalogue, **When** the accessibility scan and the keyboard
   path run, **Then** neither finds a problem.

### Edge Cases

- **The current frontend must not change.** `web/`'s tokens, stylesheet,
  checks and look stay byte for byte; the token build gains an output, not a
  change to the one it has.
- **A token the new frontend needs but `web/` does not** (e.g. a ring or
  focus width shadcn expects) is added to `web/tokens/` like any other, with
  its contrast pair where it is a colour; never a value in `web-next/`.
- **Translucent roles** (`primary-subtle` and the like) carry their alpha into
  the new styling unchanged; a class that adds its own opacity to a role is a
  literal and is refused.
- **Fonts** are the two bundled faces; nothing is fetched from a CDN.
- **A component library update** (shadcn copies code into the project) must
  not silently bring back `className` passing or default colours: the check
  runs on the component folder too.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The tokens MUST stay stated once, in `web/tokens/`, and the new
  frontend MUST take every colour, size, radius, shadow, font and layer from
  them through its theme; its theme names MUST be the token roles.
- **FR-002**: Light and dark MUST follow the same choice as the current
  frontend: the saved `nigari-theme` on this browser, else the system.
- **FR-003**: The contrast check MUST keep failing the gate when a role misses
  its ratio, for both frontends, from the one token build.
- **FR-004**: The new frontend MUST have a component folder, holding in this
  step only what the shell uses (button, field, alert, page layout; Q1), whose components
  are built on Base UI with shadcn's structure, styled only with token-named
  utility classes, with state as `data-*` attributes.
- **FR-005**: A component MUST NOT accept `className` or `style` from where it
  is used; a needed variation MUST be a prop with a fixed set of values.
- **FR-006**: A new check, run by `npm run check` in `web-next/` and so by the
  gate and CI, MUST refuse in `web-next/src/`: arbitrary-value utility
  classes, Tailwind's default palette and any colour, size or radius not named
  by a token; `className`/`style` passed to a component; raw `<button>`,
  `<input>`, `<select>`, `<textarea>` and hand-made dialogs outside the
  component folder. It MUST carry self-tests that fail on each pattern, as
  `check-build-tokens.mjs` does for `check-tokens.mjs`.
- **FR-007**: Inputs and buttons MUST have the token heights
  (`control.height`, `button.height.*`), and every pointer target MUST be at
  least 24 px.
- **FR-008**: A form error MUST be tied to its fields: the field marked
  invalid and the error as its description; the field component MUST make
  this the default, so a screen cannot leave it out.
- **FR-009**: The sign-in screen and the signed-in page MUST be rebuilt from
  the new components, keeping today's behaviour (sign-in, 2FA, sign-out,
  setup sentence, release shown).
- **FR-010**: The new components MUST have a catalogue showing every state in
  both themes, with an accessibility scan and a keyboard check that fail on a
  problem, and a README stating the rules for the folder.
- **FR-011**: The Design system row of `.specify/memory/surfaces.md` MUST say
  which rules hold in `web/` and which in `web-next/`, and which checks
  enforce each.
- **FR-012**: Every new visible string MUST go through `t()` with German,
  Spanish and Dutch.
- **FR-013**: `web-next/`'s main chunk MUST stay under a cap checked by
  `check-bundle.mjs`; a raise is the owner's call, stated in the plan.
- **FR-014**: Code copied from shadcn MUST be credited in the third-party
  notices through `scripts/licenses.mjs`.

### Key Entities

- **Token role**: a named value from `web/tokens/` (e.g. `color-primary`,
  `control-height`), the only vocabulary utility classes in `web-next/` may
  use.
- **Component**: a file in `web-next/`'s component folder that owns its whole
  look and exposes variations as props.

## Decisions

- **One token source for both frontends.** The token build writes what the new
  frontend's theme needs from the same files. Rejected: a copy of the tokens
  in `web-next/` (two sources drift, and the contrast check would run on one);
  writing new token files for Tailwind by hand (the same drift).
- **Components refuse `className` and `style`.** The owner's rule
  (2026-12-04), stated in the 2026-12-05 decision for this step. shadcn's own
  components take `className` to merge; ours drop that prop. Rejected: allowing
  it for layout only (margin, width): the place then decides part of the look
  again, and the check could not tell layout from look. Layout between
  components is the screen's own wrapper elements and layout components.
- **Spec 001's FR-009 (no class names computed in JavaScript) does not hold in
  `web-next/`**: a component picks its utility classes from its props. It
  still holds in `web/`.
- **The current frontend is not touched**, apart from the token build gaining
  an output; `check-tokens.mjs` keeps guarding `web/` as it is.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: In the shell, every input and button measures its token height
  (32 px for inputs and medium buttons) in both themes, at 1280 and 390 px
  wide; none measures 21 px.
- **SC-002**: The new check refuses every pattern in FR-006 in its self-tests,
  and the shell has zero findings.
- **SC-003**: The accessibility scan of the sign-in screen and the catalogue
  finds no violations in either theme, including a refused sign-in.
- **SC-004**: Changing one colour role in `web/tokens/` changes both
  frontends' built output and no file in `web-next/src/`.
- **SC-005**: Every existing Go test, browser regression and check passes with
  no change to `web/`'s look (its built stylesheet is unchanged).

## Assumptions

- Tailwind runs as a build step of `web-next/` only (no runtime, no CDN), so
  the one-binary principle holds.
- The person's theme choice is only read in this step; a control to change it
  in the new frontend comes with the screens (step 5, #1211).
- Wiki and screenshots wait for the switch (#1214). The catalogue is for
  whoever builds the interface, not for users, so it adds no wiki line.
- Plate's own UI (step 4, #1210) will add components later, under the same
  rules and the same check.
