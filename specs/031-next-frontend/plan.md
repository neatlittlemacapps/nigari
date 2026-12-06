# Implementation Plan: A second frontend is served behind a setting

**Branch**: `claude/block-model-work-3vt63h` | **Date**: 2026-12-05 | **Spec**: [spec.md](spec.md) | **Issue**: #1207 (step 1 of #1215)

**Input**: Feature specification from `/specs/031-next-frontend/spec.md`

## Summary

A second frontend, `web-next/`, is built and embedded into the same binary as
`web/`. `main.go` hands it to the server in place of the current one only when
`NIGARI_NEXT=1`; the server's own reads (share pages, print, MCP logo) stay on
the current build. In this step the second frontend is a shell: sign in (with a
second-factor code when asked), who is signed in, the release, sign out. It
ships a `sw.js` that removes the current frontend's worker, so a browser that
used the current one on the same address switches on a normal reload. Every
build path (Makefile, image, release, gate, CI) builds and checks both.
Decisions: [research.md](research.md).

## Technical Context

**Language/Version**: Go 1.27 (server, one package `server/`), TypeScript 5.6 + React 18 (`web/src/`, and now `web-next/src/`)

**Primary Dependencies**: Go standard library + pure-Go SQLite; Mantine, BlockNote, Yjs in `web/`. New dependencies: none new to the project. `web-next/` starts with React 18, React DOM, TypeScript 5.6, Vite 5 and the React plugin, the versions `web/` already uses (R4).

**Storage**: One SQLite file. Schema change: none.

**Testing**: `go test ./...` (a test of `ServeFrontend` in `server/`, a test of the setting and the refusal in the root package), `npm run check` in both folders, a Playwright spec in `web/tests/` against an instance started with `NIGARI_NEXT=1`.

**Target Platform**: One static binary (`CGO_ENABLED=0`), Linux/macOS/Windows; browser, desktop shell, MCP clients

**Performance Goals**: With the setting off, no request does more work than today: the `/` route reads one field set before the server listens.

**Constraints**: No external services. English source strings as translation keys. Agent parity except the closed list in `server/mcp_workspace.go`.

**Scale/Scope**: One test instance, one person at a time.

## CodeGraph

- `codegraph explore "how the embedded web/dist frontend is served …"`: `main.go` embeds `web/dist`, `fs.Sub`s it and passes it to `New`, which registers `spaHandler(dist)` at `/` last, after every server route; so server routes keep winning whichever build `/` serves.
- Same query: `New` reads `index.html` (`publicCSSHref`), `lucide.json` and `favicon.svg` from the build for share pages, print and MCP. These stay on the current build (FR-004, R2).
- `codegraph callers New`: 9 callers, `main` and eight tests; a new parameter would touch all of them for something only `main` sets, so the build is swapped by a method instead (R2).
- `codegraph explore "spaHandler isAppIdentity"`: one caller (`New`); the caching rules live in it and apply unchanged to whichever build is passed.
- `codegraph explore "Env EnvOr CheckOldEnv"`: settings are `NIGARI_`-prefixed environment variables read in `main.go`; `CheckOldEnv` refuses old names, so `NIGARI_NEXT` needs no old-name entry.
- `codegraph explore "handleLogin handleMe handleLogout"`: the three routes the shell uses exist and answer `2fa_required`, `2fa_invalid`, `bad_credentials`, `account_disabled` and a rate limit; nothing to add (R5).
- Nothing the graph found reaches the MCP side: no tool reads the frontend build except through the logo `New` already loads.

## Constitution Check

- I. One binary, no external services ✅ both builds are embedded; nothing runs beside the binary.
- II. Agent parity ✅ no capability is added; agents are not affected by which frontend a browser gets.
- III. Gates are one function ✅ no gate changes; the shell uses the existing sign-in routes and their gates.
- IV. Derive from code ✅ the bundle cap, translation check and type check run on the new folder too (FR-009); the new registry entry says what later plans check.
- V. English source ✅ the shell's strings go through `t()` with German, Spanish and Dutch.
- VI. Every surface, every time ✅ table below, with the new entry "Second frontend".
- VII. Measured, not assumed ✅ the bundle cap is set from the first measured build; caller counts above are measured.

## Surfaces

| Surface | Changes | Owner |
|---------|---------|-------|
| Domain logic and gates (`canRead`/`canWrite`, `credentialMayEnter`, validation, `audit`, `fireWebhook`) | No change: the shell signs in and out through `handleLogin`/`handleLogout`, with their rate limit, second factor and audit as they are. | backend |
| Schema and queries (`server/db.go`, indexes, `ensureColumn`) | No change: nothing is stored. | backend |
| REST routes (`server/server.go`, middleware) | No new route. `server/static.go`: `ServeFrontend(fs.FS)` replaces the build `/` serves; `New` registers `/` through a field instead of the handler itself. | backend |
| MCP tools (`server/mcp*.go`, descriptions, `wrapUntrusted`, read-scope refusal) | No change: the MCP logo keeps coming from the current build (FR-004). | mcp |
| Closed-to-agents list (`not_available_via_mcp`) | No change: the setting is an environment variable for whoever runs the instance, not a capability. | mcp |
| UI components (`web/src/…`, light + dark, keyboard) | `web-next/src/`: `main.tsx`, `App.tsx` (sign-in form, signed-in view, sign-out), `api.ts`. Light and dark follow the system setting (`color-scheme`); the form works by keyboard alone (Enter submits, focus starts on email, moves to the code field when it appears). `web/` unchanged. | ui |
| Translations (`t()`, `de.json` and `nl.json` required, `es.json`) | `web-next/src/i18n.ts` and `web-next/src/locales/{de,es,nl}.json` with the shell's strings; `check-i18n.mjs` takes a folder and runs for both (R4). | i18n |
| Server error codes (`web/src/serverErrors.ts`) | `web-next/src/serverErrors.ts` for the codes sign-in can answer (`bad_credentials`, `2fa_required`, `2fa_invalid`, `account_disabled`); no new code on the server. | i18n |
| Wiki (`wiki/*.md`, `mcp-tools.md`, stale screenshots) | Deferred to #1214: no real instance sets `NIGARI_NEXT` before the switch. The operator line ("`NIGARI_NEXT=1` serves the new frontend; restart to switch") is added to #1215's "Wiki to write at the switch". No screenshot shows anything this changes. | wiki |
| Tests (Go incl. refusal paths, Playwright spec, check scripts) | `server/static_test.go`: `/` serves the second build after `ServeFrontend`, server routes still win, share-page CSS still comes from the first build, the caching headers are the same. Root package: `nextFrontend` decides on `1` only and refuses an empty second build (refusal path). `web/tests/next-frontend.mjs`: sign in, see the name and release, sign out; a browser with the current worker switches on one reload. Existing tests unchanged (SC-001). | test |
| Performance (query plans, payload size, per-request work) | No change per request. The binary grows by the shell's size, measured in the first build; `check-bundle.mjs` caps the shell's main chunk. | perf |
| Manifest (`capabilities.json`, `gapBudget`, parity acts) | No change: no route or tool added. | mcp |
| Design system (`web/src/ui/`, tokens, `check-tokens.mjs` budgets, catalogue) | No change in `web/`. The shell has no colours, sizes or components of its own: it uses the browser's own form styling with `color-scheme: light dark`, so it adds no literal. Its design system arrives with step 2 (#1208), which replaces spec 001's styling rules for `web-next/`. | ui |
| Storage budgets (benchmarks on the seeded workspace, p95 budgets, read time limit) | No change: no query. | perf |
| Page containers | No change: the shell shows no page. | ui |
| Aggregation | No change: no property type. | backend |
| Stored data | No change: nothing stored, no upgrade step. | backend |
| Outside names | One new name, `NIGARI_NEXT` (environment variable, new, not a rename; read in `main.go`). The worker path `/sw.js` keeps its name in both builds on purpose (R3). | backend |
| Menu icons | No change: the shell has no menu. | ui |
| View lock | No change: no path writes views. | backend |
| Cross-origin requests | No change: no new route; the shell's requests are same-origin and go through the existing check. | backend |
| Embedded views | No change: no view. | ui |
| Content actions | No change: no action. | ui |
| File references | No change: no upload. | backend |
| Protocol era | No change: MCP untouched. | mcp |
| Desktop app | No desktop release needed: the desktop app loads whatever the server serves; no brand, mark, desktop sign-in route or `/api/health` change. | ui |
| Outside writes | No change: the shell writes no page. | backend |
| Second frontend | Introduced here (below). | ui |

**New concepts**: **Second frontend.** Until the switch (#1214), two frontends
live in the repository. Added to `.specify/memory/surfaces.md` in this pull
request, with what later plans check: a change that anyone can see says which
frontend it lands in (`web/`, `web-next/` or both) and why; a bug fixed in
`web/` says whether `web-next/` has the same code and needs the fix too; a new
build, check or gate step covers both folders; a new server route or answer
keeps working for both.

**Parity statement**: No capability is added. Which frontend a browser gets is
the operator's choice through an environment variable, which agents never
reach; agents keep the same MCP tools with the same checks.

## Project Structure

### Documentation (this feature)

```text
specs/031-next-frontend/
├── spec.md
├── plan.md
├── research.md          # R1–R6
├── checklists/requirements.md
└── tasks.md             # /speckit-tasks
```

No `data-model.md` (no entity), no `contracts/` (no route or tool changes), no
`quickstart.md` (the tasks hold the run steps).

### Source Code (repository root)

**Files touched**: `main.go` (second embed, `nextFrontend`), `main_test.go`,
`server/static.go` (`ServeFrontend`), `server/server.go` (`/` through the
field), `server/static_test.go`; `web-next/` (new: `package.json`, lockfile,
`index.html`, `vite.config.ts`, `tsconfig.json`, `public/sw.js`, `src/`,
`dist/.gitkeep`); `web/scripts/check-i18n.mjs` (folder argument),
`web/scripts/check-bundle.mjs` (second cap); `Makefile`, `Dockerfile`,
`.dockerignore`, `scripts/agent-gate.sh`; `web/tests/next-frontend.mjs`;
`.specify/memory/surfaces.md`; root `.gitignore` (by the owner, R1).

## Complexity Tracking

No violations.
