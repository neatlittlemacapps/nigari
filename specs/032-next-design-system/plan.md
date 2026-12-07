# Implementation Plan: The new interface is built on shadcn and Tailwind

**Branch**: `claude/sleepy-einstein-jy2kkc` | **Date**: 2026-12-07 | **Spec**: [spec.md](spec.md) | **Issue**: #1208 (step 2 of #1215)

**Input**: Feature specification from `/specs/032-next-design-system/spec.md`

## Summary

`web-next/` gets Tailwind 4 and its first four components, copied from
shadcn's Base UI style: `Button`, `Field`, `Alert`, `Page` (Q1, option A).
The tokens stay in `web/tokens/`: `build-tokens.mjs` writes a second file,
`web-next/src/theme.css`, that only maps Tailwind's names onto the token
variables, so one change to a value reaches both frontends. Components drop
`className` and `style` from their props. A new check, `check-ui.mjs`, uses
Tailwind's own parser to refuse classes that are unknown, carry a value that
is not a token, or use `dark:`, and refuses component restyling and raw
controls outside `ui/`. The shell's sign-in and signed-in page are rebuilt
from the components, with errors tied to their fields and controls at token
height. A catalogue for `web-next/` runs through the same accessibility test.
Decisions: [research.md](research.md), R1–R8.

## Technical Context

**Language/Version**: TypeScript 5.6 + React 18 (`web-next/src/`); Node scripts for the build and checks. No Go change.

**Primary Dependencies**: new in `web-next/`: `tailwindcss` and `@tailwindcss/vite` 4.3.5 (MIT, exact pin, R4), `class-variance-authority` 0.7.1 (Apache-2.0); and, already used in `web/`: `@base-ui/react` 1.9.0, `@fontsource-variable/inter` and `jetbrains-mono`. Code copied from shadcn 4.24.1 (MIT), credited (R7). Not added: `tailwind-merge`, `clsx` (R2).

**Storage**: none. **Schema change**: none.

**Testing**: `check-ui.mjs --self-test` (every rule, mutation-checked); `check-build-tokens.mjs` gains cases for the theme output; `web/tests/catalog.mjs` run on `web-next/catalog/`; `web/tests/next-frontend.mjs` extended: control heights, a refused sign-in's `aria-invalid`/`aria-describedby`, the saved theme applied, axe on the sign-in screen in both themes.

**Target Platform**: unchanged; the CSS is built at build time and embedded.

**Performance Goals**: main chunk under `nextBundleGzip` (R8).

**Constraints**: one binary; English source; `web/` unchanged (SC-005).

**Scale/Scope**: four components, two screens, one check.

## CodeGraph

- `codegraph explore "web-next App.tsx sign-in form, i18n t, how design tokens are generated into CSS custom properties, check-tokens.mjs, contrast check script, ui/Button ui/Input"`: `App` and `SignIn` (`web-next/src/App.tsx`) are the only screens, bare HTML, the error a lone `role="alert"`; `SignIn` has one caller (`App`). `build-tokens.mjs` writes `web/src/tokens.css` and runs `contrast()` on the way (R1 adds an output, the check is untouched). `check-tokens.mjs` reads `web/src/` only, its rules regexes over CSS and TSX: they cannot see a Tailwind class (R4). `check-build-tokens.mjs` drives `check-tokens.mjs` through temporary folders: the pattern R4's self-tests copy.
- Same query: `ui/Button` (`web/src/ui/Button.tsx`) has 148 callers, all in `web/`; it accepts `className` and appends it. Nothing in `web-next/` imports from `web/src/`, so the new components start clean and `web/`'s Button is not touched.
- `codegraph callers SignIn`: `App` only. `codegraph callers ApiError`: the graph lists `web/`'s `throwApiError`/`toApiError`; `web-next/src/api.ts` has its own `ApiError` with the same codes, read by `SignIn` for `2fa_required` (R5 keys the field errors on these codes).
- Text search (strings, not in the graph): `nigari-theme` and `nigari-font` are written in `web/src/App.tsx` (R3 reads the first; the second's system stack is a `styles.css` rule, not a token); `tokens.css` switches dark on `[data-theme='dark']` and `prefers-color-scheme` (R1 needs nothing more); `check-bundle.mjs` already caps `web-next/` (R8); `scripts/licenses.mjs` reads only `web/package.json` (R7).
- Nothing the graph found reaches the server, the MCP tools or `web/src/`.

## Constitution Check

- I. One binary, no external services ✅ Tailwind runs at build time; the output is embedded; fonts are bundled.
- II. Agent parity ✅ no capability added; styling only.
- III. Gates are one function ✅ no gate touched; sign-in uses the same routes.
- IV. Derive from code ✅ every rule of the new styling is a check (`check-ui.mjs`) with self-tests; the theme file is generated and `--check`ed.
- V. English source ✅ new strings through `t()`, de/es/nl.
- VI. Every surface, every time ✅ table below.
- VII. Measured, not assumed ✅ the Tailwind theme mapping and the class-checking API were tried in the scratchpad before this plan (R1, R4); the bundle is measured on the first build.

## Surfaces

| Surface | Changes | Owner |
|---------|---------|-------|
| Domain logic and gates (`canRead`/`canWrite`, `credentialMayEnter`, validation, `audit`, `fireWebhook`) | No change: the shell keeps using `handleLogin`/`handleLogout`/`handleMe` as they are. | backend |
| Schema and queries (`server/db.go`, indexes, `ensureColumn`) | No change: nothing stored. | backend |
| REST routes (`server/server.go`, middleware) | No change: no route added or changed. | backend |
| MCP tools (`server/mcp*.go`, descriptions, `wrapUntrusted`, read-scope refusal) | No change: styling only; agents do not see either frontend. | mcp |
| Closed-to-agents list (`not_available_via_mcp`) | No change: no capability. | mcp |
| UI components (`web/src/…`, light + dark, keyboard) | `web-next/src/ui/`: `Button`, `Field`, `Alert`, `Page` (R2) with README. `web-next/src/App.tsx` rebuilt from them: token heights (FR-007), field errors (R5), focus to the code field kept, Enter submits. Light and dark from the saved choice or the system (R3). `web/` unchanged. | ui |
| Translations (`t()`, `de.json` and `nl.json` required, `es.json`) | New strings in `web-next/src/locales/{de,es,nl}.json` if any (field errors reuse the server-error sentences already there; a label or a form-level sentence added by the rebuild gets all three). | i18n |
| Server error codes (`web/src/serverErrors.ts`) | No new code. `web-next/src/serverErrors.ts` unchanged; R5 maps its existing sign-in codes to fields. | i18n |
| Wiki (`wiki/*.md`, `mcp-tools.md`, stale screenshots) | Deferred to #1214: nothing a person running nigari sees changes, and no screenshot shows `web-next/`. The catalogue is for builders, so no line for #1215's list. | wiki |
| Tests (Go incl. refusal paths, Playwright spec, check scripts) | `check-ui.mjs --self-test` (each refusal and one pass, mutation-checked); `check-build-tokens.mjs`: a stale `theme.css` fails `--check`, a removed token leaves no theme name pointing nowhere; `web/tests/catalog.mjs` takes a folder and runs on `web-next/catalog/`; `web/tests/next-frontend.mjs`: heights 32 px at 1280 and 390, a wrong password marks both fields with the message as their description, the code field after `2fa_required`, a saved `dark` applied, axe in both themes. No Go test: no Go change. | test |
| Performance (query plans, payload size, per-request work) | No server change. Main chunk measured against `nextBundleGzip` 109,208 B (R8); the CSS file's size reported in the pull request. | perf |
| Manifest (`capabilities.json`, `gapBudget`, parity acts) | No change: no route or tool. | mcp |
| Design system (`web/src/ui/`, tokens, `check-tokens.mjs` budgets, catalogue) | The heart of this step. Tokens stay in `web/tokens/`; `build-tokens.mjs` also writes `web-next/src/theme.css` (R1); no token value changes, `web/src/tokens.css` is byte-identical (SC-005). A token `web-next/` needs and `web/` lacks is added to `web/tokens/` with its contrast pair. `web-next/`'s rules (no `className`/`style` on components, utilities only from tokens, no `dark:`, raw controls only in `ui/`, catalogue section and README per component) are enforced by `check-ui.mjs` (R4). The registry's Design system row is rewritten to say which rules hold in `web/` and which in `web-next/` (FR-011); spec 001's FR-009 stays for `web/` only. | ui |
| Storage budgets (benchmarks on the seeded workspace, p95 budgets, read time limit) | No change: no query. | perf |
| Page containers | No change: no page is shown in `web-next/` yet. | ui |
| Aggregation | No change: no property type. | backend |
| Stored data | No change: nothing stored. | backend |
| Outside names | No new name. `nigari-theme` (browser storage) is read with the current frontend's values, never renamed or written (R3). | backend |
| Menu icons | No change: no menu in this step. | ui |
| View lock | No change: no path writes views. | backend |
| Cross-origin requests | No change: no route. | backend |
| Embedded views | No change: no view. | ui |
| Content actions | No change: no action. | ui |
| File references | No change: no upload. | backend |
| Protocol era | No change: MCP untouched. | mcp |
| Desktop app | No change: the desktop app loads what the server serves; no brand or route change. | ui |
| Outside writes | No change: no editor. | backend |
| Second frontend | Lands in `web-next/` only: it is the new frontend's design system. `web/` keeps spec 001's rules and checks. The audit findings fixed here (21 px controls, untied error) are fixed in `web-next/`'s own shell. `web/`'s sign-in (`Login.tsx`) has the same untied error and no field labels: filed as #1244 in the normal queue (an old-frontend bug, owner 2026-12-06), not fixed here. The new check runs in `web-next/`'s `npm run check`, so the gate and CI cover it. | ui |

**New concepts**: none. The Design system row is rewritten rather than a row
added: the concept is the same, with two rule sets until the switch (#1214),
when `web/`'s set goes.

**Parity statement**: no capability is added or changed; agents are not
affected.

## Project Structure

### Documentation (this feature)

```text
specs/032-next-design-system/
├── spec.md
├── plan.md
├── research.md          # R1–R8
├── checklists/requirements.md
└── tasks.md             # /speckit-tasks
```

No `data-model.md` (no entity), no `contracts/` (no route or tool), no
`quickstart.md` (the tasks hold the run steps).

### Source Code (repository root)

**Touched**: `web/scripts/build-tokens.mjs` (second output),
`web/scripts/check-build-tokens.mjs`; `web-next/` (`package.json`, lockfile
through `npm install`, `vite.config.ts`, `index.html`, `src/main.tsx`,
`src/App.tsx`, `src/styles.css`, `src/theme.css` (generated), `src/ui/`,
`scripts/check-ui.mjs`, `catalog/` with its Vite config, locales);
`web/tests/catalog.mjs`, `web/tests/next-frontend.mjs`;
`scripts/licenses.mjs` and the regenerated `THIRD-PARTY-NOTICES.md`;
`.specify/memory/surfaces.md` (Design system row); CI if the catalogue job
needs the second folder.

## Pull requests

One pull request: the components are only useful with the check that guards
them and the screen that uses them, and four components keep it small. If
the check alone grows large, it goes first in its own pull request with the
theme output, and the components and screens follow.

## Complexity Tracking

No violations. One unstable dependency surface, Tailwind's
`__unstable__loadDesignSystem` (R4): pinned exactly, guarded by the
self-tests.
