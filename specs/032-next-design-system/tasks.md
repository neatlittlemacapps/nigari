---
description: "Tasks for spec 032: web-next/ on Tailwind and shadcn's Base UI components, fed by the one token build, guarded by check-ui.mjs"
---

# Tasks: The new interface is built on shadcn and Tailwind

**Input**: `specs/032-next-design-system/` (spec.md, plan.md, research.md R1–R8).
No mockup: the four components restate `web/`'s existing ones on the same
tokens, and the shell's layout does not change (mockups only when risky).

**Tests**: `check-ui.mjs --self-test` and `check-build-tokens.mjs` cases,
mutation-checked; `web/tests/next-frontend.mjs` extended; the catalogue test
on `web-next/catalog/`.

**Issues**: parent #1208; tasks T001–T024 are #1245–#1268

**Delivery**: one pull request (plan, "Pull requests").

## Format: `[ID] [P?] [Story] [surface] Description`

## Phase 1: Setup

- [x] T001 [ui] `web-next/package.json` through `npm install` in `web-next/` (lockfile changes only that way): dependencies `@base-ui/react` 1.9.0 (the version `web/package.json` pins), `class-variance-authority` 0.7.1, `@fontsource-variable/inter` and `@fontsource-variable/jetbrains-mono` (the ranges in `web/package.json`); devDependencies `tailwindcss` and `@tailwindcss/vite` at exactly `4.3.5` (no caret: `check-ui.mjs` uses an unstable export, research R4). Add the Tailwind plugin to `web-next/vite.config.ts` with a comment naming spec 032.
- [x] T002 [ui] `web/scripts/build-tokens.mjs`: a second output, `web-next/src/theme.css` (flag `--tailwind <file>`, default path written on a normal run, also compared under `--check`). One `@theme inline reference` block: `--color-*`, `--text-*`, `--spacing-*`, `--radius-*`, `--shadow-*`, `--font-*`, `--font-weight-*`, `--leading-*`, `--z-*` reset to `initial`, then each role mapped by name to a `var()` of its own token property, never a value (research R1): `color.*` → `--color-*` (roles only, never `palette.*`), `font.size.*` → `--text-*`, `space.*` → `--spacing-*`, `radius.*` → `--radius-*`, `shadow` → `--shadow-*`, `font.family.*` → `--font-*`, component heights and paddings (`control.height`, `button.height.*`, `button.padding-x.*`, `input.*`) → `--spacing-*` under their token names. Head comment: generated, why `inline reference` (the same name would refer to itself otherwise), and that dark needs nothing here. `web/src/tokens.css` must come out byte-identical (SC-005).
- [x] T003 [test] `web/scripts/check-build-tokens.mjs`: a stale `theme.css` fails `--check`; a theme name never points at a `--palette-*` property; every `var(--x)` in `theme.css` names a property `tokens.css` defines. Mutation-check each case.

## Phase 2: Foundational (blocking)

- [x] T004 [ui] `web-next/src/styles.css`: `@import "tailwindcss"`, then `../../web/src/tokens.css`, then `./theme.css`; base rules for `body` (surface and text roles, `font-family` from the token). `web-next/src/main.tsx` imports it and the two font packages. `web-next/index.html` loses its `color-scheme` meta and the comment that step 2 would replace it (the tokens set `color-scheme`). `npm run build` in `web-next/` passes.

## Phase 3: User Story 1 - The new interface looks like nigari, in light and dark (P1) 🎯 MVP

**Goal**: the shell is drawn from the tokens, controls at token height, light and dark as the current frontend chose them.

**Independent Test**: open the shell in light and dark; inputs and the medium button measure 32 px; a saved `dark` in `nigari-theme` shows dark.

- [x] T005 [US1] [ui] `web-next/src/main.tsx`: before the first render read `nigari-theme` (`light`/`dark` → `data-theme` on `<html>`; `auto` or missing → leave unset), the key and values `web/src/App.tsx` writes; read only, never written. `nigari-font` is not read (research R3: no token for the system stack yet) (FR-002).
- [x] T006 [P] [US1] [ui] `web-next/src/ui/Button.tsx`: from shadcn's Base UI button, rewritten per research R2: props `emphasis` (`high`/`medium`/`low`), `tone` (`neutral`/`primary`/`destructive`, the names `web/src/ui/Button` uses), `size` (`sm`/`md`; the cell's `xs` and its touch size wait for a screen that has a cell), `type` default `button`; `className` and `style` removed from its props type; variants with `cva`, classes only from `theme.css` names (heights `button.height.*`, padding `button.padding-x.*`, radius `button.radius`, font size `button.font-size.*`, disabled through `button.disabled-opacity`); the caller's props spread first, its own class last. Pointer target at least 24 px at every size (FR-007).
- [x] T007 [P] [US1] [ui] `web-next/src/ui/Page.tsx`: the shell's centred column (max width, padding, gap between children from `space.*`), a `heading` prop rendered as `<h1>`, children below; no `className`/`style`.
- [x] T008 [P] [US1] [ui] `web-next/src/ui/Field.tsx`: from shadcn's Base UI field: a visible `label`, an `Input` at `control.height` with `input.padding-*` and `input.radius`; tokens it needed and `web/` writes as literals were added to `web/tokens/primitives.tokens.json`: `border.width.hairline`, `focus.width`/`offset`, `font.leading.*`, `font.tracking.label` (new properties only; nothing `web/` reads changes); and pass-through of `type`, `autoComplete`, `inputMode`, `required`, `autoFocus`, `value`, `onChange` and a ref; no `className`/`style`. (Errors arrive in T010.)
- [x] T009 [US1] [ui] `web-next/src/App.tsx`: `App` and `SignIn` rebuilt from `Page`, `Field` and `Button`; behaviour unchanged (sign-in, code field appearing and taking focus on `2fa_required`, Enter submits, sign-out, setup sentence, release). Replace the step-1 header comment with one naming spec 032. No raw `<button>`/`<input>` left.
- [x] T010 [US1] [test] `web/tests/next-frontend.mjs`: at 1280 and 390 px, the email and password fields and the sign-in button measure 32 px tall in light and dark; with `nigari-theme=dark` in storage the body's background is the dark surface role; axe on the sign-in screen and the signed-in page finds nothing in either theme. Mutation-check the height case (button size `sm` must fail it).

**Checkpoint**: the shell looks like nigari from the tokens.

## Phase 4: User Story 2 - Sign-in errors are tied to their fields (P1)

**Goal**: an error marks the field it concerns and is its description.

**Independent Test**: a wrong password marks email and password invalid, both described by the message; the right password clears it.

- [x] T011 [P] [US2] [ui] `web-next/src/ui/Field.tsx`: an `error` prop that shows the text under the field (Base UI `Field.Error`), sets `aria-invalid` and adds the error's id to `aria-describedby`; a `describedBy` prop naming the id of a message another field shows, which also marks this field invalid (research R5). One cannot be had without the other. `web-next/src/ui/Alert.tsx`: a form-level message, `role="alert"`, danger tone from the role tokens, no `className`/`style`.
- [x] T012 [US2] [ui] `web-next/src/App.tsx` `SignIn`: `bad_credentials` → message under password, email `describedBy` it; `2fa_required` and `2fa_invalid` → at the code field, which takes focus; `account_disabled`, 429 and network failures → `Alert`, no field marked; typing in a field clears its error (research R5). The codes come from `ApiError.code`, never the translated sentence.
- [x] T013 [US2] [i18n] German, Spanish and Dutch (none needed: every label and message the rebuild shows already existed in the shell's locales; `check-i18n.mjs` passes) in `web-next/src/locales/{de,es,nl}.json` for every string T009–T012 add (labels may reuse `web/src/locales/` wording for the same English); `npm run check` in `web-next/` passes.
- [x] T014 [US2] [test] `web/tests/next-frontend.mjs`: a wrong password gives both fields `aria-invalid="true"` and an `aria-describedby` naming an element whose text is the message; typing clears it; a successful sign-in follows; with the second-factor account, a wrong code marks the code field, which has focus. Mutation-check: drop the `describedBy` on email and the test fails.

**Checkpoint**: sign-in errors are announced with their fields.

## Phase 5: User Story 3 - A component owns its look, and a check holds the rules (P1)

**Goal**: `check-ui.mjs` refuses every pattern in FR-006 and passes the shell.

**Independent Test**: `node scripts/check-ui.mjs --self-test` passes, and each pattern put into `web-next/src/` fails `npm run check` with a sentence naming it.

- [x] T015 [US3] [ui] `web-next/scripts/check-ui.mjs` (research R4): walk `web-next/src/` `.ts`/`.tsx` with the TypeScript compiler API; collect classes from `className` attributes and string arguments of `cva(...)`; load Tailwind's design system from `web-next/src/styles.css` through `__unstable__loadDesignSystem` with a `loadStylesheet` callback; refuse (file, line, class, reason): a class producing no CSS; `[`…`]` in a class (value, property or variant); `(--x)` where `--x` is not a property `web/src/tokens.css` defines, or is `--palette-*`; produced CSS with a length, number or colour outside `var()` other than `0`, `100%`, `auto`, `none`, `inherit`, `currentColor`, `transparent`; a `dark:` variant. From the syntax tree: outside `src/ui/`, `className` or `style` on a capitalised JSX tag, `style` on any element, `<button>`, `<input>`, `<select>`, `<textarea>`, `role="dialog"`; inside `src/ui/`, `style`. Head comment: what it guards and why it reads Tailwind's output, not only names. Prints a one-line summary when clean.
- [x] T016 [US3] [test] `check-ui.mjs --self-test`: a temporary folder per pattern of T015 (each must be refused with its reason) and one file using `bg-primary`, `h-control-height` and `data-disabled:` on a `ui/` component (must pass); exits non-zero naming any case that went the wrong way, as `web/scripts/check-build-tokens.mjs` does. Mutation-check: disable each rule in turn and see its case fail; record the list in the pull request.
- [x] T017 [US3] [ui] `web-next/package.json` `check`: run `node scripts/check-ui.mjs --self-test && node scripts/check-ui.mjs` after `tsc` and before `check-i18n.mjs`; the shell has zero findings (SC-002). The gate and CI pick it up through `npm run check` (`scripts/agent-gate.sh` already runs it).

**Checkpoint**: the rules are enforced, not remembered.

## Phase 6: User Story 4 - The components can be seen in every state (P2)

**Goal**: a catalogue of `web-next/`'s components, light and dark, under the same accessibility test as `web/`'s.

**Independent Test**: open the catalogue; each component shows its states in both themes; `catalog.mjs` on it passes.

- [x] T018 [P] [US4] [ui] `web-next/catalog.html`, `web-next/catalog/main.tsx`, `web-next/vite.catalog.config.ts`, modelled on `web/`'s: every component of this step in every state (Button: each emphasis × tone × size, disabled; Field: empty, filled, with error, described by another's error; Alert; Page), `?theme=dark` choosing the theme, each section a `[data-section]`; on `styles.css` alone; never part of the production build. `check-ui.mjs` covers `catalog/` too.
- [x] T019 [US4] [test] `web/tests/catalog.mjs`: take the catalogue's folder as an argument (default `web`, today's behaviour) and run its axe scan, keyboard path and reference shots on `web-next`; CI's catalogue step (`.github/workflows/ci.yml`) runs it for both folders.
- [x] T020 [P] [US4] [ui] `web-next/src/ui/README.md`: the folder's rules (no `className`/`style` from outside, a variation is a prop, classes only from `theme.css` names, state as `data-*`, no `dark:`, no English text of its own, a component gets a catalogue section and an entry here), what `check-ui.mjs` enforces, and one entry per component.

**Checkpoint**: every component is visible and scanned.

## Phase 7: Polish & cross-cutting

- [x] T021 [ui] `.specify/memory/surfaces.md`: rewrite the Design system row to state the rules for `web/` (as today, `check-tokens.mjs`) and for `web-next/` (FR-005/006, `check-ui.mjs`, catalogue and README), and that `web/`'s set goes at the switch (#1214) (FR-011).
- [x] T022 [ui] `scripts/licenses.mjs`: read `web-next/package.json`'s dependencies too (deduplicated with `web/`'s), and add shadcn's MIT notice as a fixed entry (copied code, no dependency; research R7); regenerate `THIRD-PARTY-NOTICES.md` with the script.
- [x] T023 [perf] Build both folders; `check-bundle.mjs` passes under `nextBundleGzip` (research R8); record the main chunk and the CSS file's gzip sizes in the pull request.
- [ ] T024 [test] Before the pull request: `scripts/agent-gate.sh`; each spec in `web/tests/` run on its own, failures re-run on `origin/main` (handoff lesson); `/code-review` on the branch diff; `ux-ui-audit` of the shell and catalogue in light and dark at 1280 and 390 px, with the screenshots in the pull request; `codegraph sync`, then `codegraph callers` on every exported component of `web-next/src/ui/`, for the pull request's CodeGraph section.

## Dependencies & order

- T001 → T002 → T003; T004 needs T001 and T002.
- US1 (T005–T010) needs Phase 2. US2 (T011–T014) needs T008 and T009. US3 (T015–T017) needs T004 and is best done right after T006–T008, so the components are written against it. US4 (T018–T020) needs the components.
- Polish last; T024 closes.

## Parallel opportunities

- T006, T007, T008 (separate files) together; T011 beside T015.
- T018 and T020 together.

## Implementation strategy

MVP is US1 (the shell drawn from the tokens), but the pull request carries all
four stories: the check (US3) must guard the components from the first
commit that has them.
