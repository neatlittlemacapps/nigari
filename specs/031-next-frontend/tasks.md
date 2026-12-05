---
description: "Tasks for spec 031: a second frontend in web-next/, embedded in the same binary, served only with NIGARI_NEXT=1"
---

# Tasks: A second frontend is served behind a setting

**Input**: `specs/031-next-frontend/` (spec.md, plan.md, research.md R1–R6).
No mockup: the shell is a plain sign-in form, and its design arrives with step 2.

**Tests**: Go tests for the serving and the refusal, a Playwright spec for
sign-in and the worker handover, and the existing suites unchanged (SC-001).

**Issues**: parent #1207; tasks T001–T020 are #1218–#1237

**Delivery**: one pull request. The serving (US1) needs the build (US3) to have
anything to serve, and US2 is proved by the same tests running unchanged.
Before it: the owner adds two lines to the root `.gitignore` on `main`
(research R1).

## Format: `[ID] [P?] [Story] [surface] Description`

## Phase 1: Setup

- [x] T001 [ui] Create `web-next/`: `package.json` (name `nigari-web-next`, private, `type: module`; scripts `dev`, `check` = `tsc --noEmit && node ../web/scripts/check-i18n.mjs --dir ../web-next/src`, `build` = `npm run check && vite build`; React 18, React DOM 18, TypeScript ~5.6, Vite 5 and `@vitejs/plugin-react` 4 at the versions in `web/package.json`), the lockfile through `npm install`, `tsconfig.json` copied from `web/tsconfig.json` and trimmed to what `web-next/src` needs, `vite.config.ts` defining `__NIGARI_VERSION__` from `NIGARI_VERSION` as `web/vite.config.ts` does (with its comment on why), `index.html` with `<meta name="color-scheme" content="light dark">`, and `dist/.gitkeep` (research R1, R4).
- [x] T002 [P] [ui] `web/scripts/check-i18n.mjs`: accept `--dir <src folder>` (default `../src`, today's behaviour) so the same rules check `web-next/src` and its `locales/`. Its other flags keep working on the default folder. Output names the folder it checked.

## Phase 2: Foundational (blocking)

- [x] T003 [backend] `server/static.go` and `server/server.go`: add a field `frontend http.Handler` on `Server`, set to `spaHandler(dist)` in `New`; register `/` as a handler that calls `s.frontend`. Add `func (s *Server) ServeFrontend(dist fs.FS)` that sets `s.frontend = spaHandler(dist)`. Comment: called once by `main.go` before the server listens, so no lock; `New` still reads `index.html`, `lucide.json` and `favicon.svg` from the build it was given, which stays the current one for share pages, print and MCP (research R2, FR-004).
- [x] T004 [backend] `main.go`: a second `//go:embed all:web-next/dist` (`nextFS`), and `func nextFrontend(setting string, next fs.FS) (fs.FS, error)`: nil when `setting != "1"`; the sub-FS when it holds `index.html`; otherwise the error "NIGARI_NEXT=1, but this binary was built without the new frontend (web-next/dist is empty). Build it with make build, or unset NIGARI_NEXT." After `server.New`, call it with `server.Env("NEXT")`; on error log it and exit 2 (as an old variable name does); on an FS call `srv.ServeFrontend` and log once "serving the new frontend (NIGARI_NEXT=1)" (FR-002, FR-007, FR-008).

## Phase 3: User Story 1 - The owner opens the new frontend on a test instance (P1) 🎯 MVP

**Goal**: with `NIGARI_NEXT=1`, the shell signs in, shows the account and release, and signs out.

**Independent Test**: start with `NIGARI_NEXT=1` on a copy of a data folder, sign in, see your name and the release, sign out.

- [x] T005 [P] [US1] [ui] `web-next/src/i18n.ts`: the `t(key, vars?)` contract of `web/src/i18n.ts` (English source as key, `{name}` placeholders, language from the browser), without its plural helpers; `web-next/src/locales/de.json`, `es.json`, `nl.json` filled in T008.
- [x] T006 [P] [US1] [i18n] `web-next/src/serverErrors.ts`: the messages for `bad_credentials`, `2fa_required`, `2fa_invalid`, `account_disabled` and a 429, through `t()`, worded as `web/src/serverErrors.ts` words them; anything else shows the server's own message.
- [x] T007 [US1] [ui] `web-next/src/api.ts`, `main.tsx`, `App.tsx`: on load `GET /api/me`. Not signed in: a form (email, password; a code field appears and takes focus when the answer is `2fa_required`; Enter submits; the error under the form with `role="alert"`) posting `POST /api/login`. `setupRequired`: one sentence, "Set up this instance in the current version first." Signed in: "New version", "Signed in as {name}", "Version {version}" and a Sign out button (`POST /api/logout`, then back to the form). No styles beyond the browser's (plan, Design system row). Comment at the top of `App.tsx` that this is the step-1 shell of spec 031, replaced from step 2 on.
- [x] T008 [US1] [i18n] German, Spanish and Dutch for every string of T006 and T007 in `web-next/src/locales/`; reuse the wording of the same English strings in `web/src/locales/` where they exist. `npm run check` in `web-next/` passes.
- [x] T009 [US1] [ui] `web-next/public/sw.js`: a worker that only removes itself: `install` calls `skipWaiting()`, `activate` deletes every cache, unregisters, and navigates each window client to its own URL. Comment why it exists (research R3). `web-next/src/main.tsx` registers no worker.
- [x] T010 [P] [US1] [test] `main_test.go`: `nextFrontend` returns nil for `""`, `"0"`, `"true"`, `"yes"`; the FS for `"1"` with an `index.html`; the error for `"1"` with an FS holding only `.gitkeep` (refusal path). Mutation-check: the test fails when the `"1"` comparison is loosened.
- [x] T011 [P] [US1] [test] `server/static_test.go`: after `ServeFrontend(second)`, `/` and an app route like `/p/abc` answer the second build's `index.html`; `/api/health` and `/api/me` are still the server's; a hashed `assets/` file of the second build carries the immutable `Cache-Control`, its `sw.js` and `index.html` `no-cache`; the first build's `index.html` and `sw.js` are never served; its other files are, beneath the second build, so a share page's stylesheet answers 200 (found in review). A share page still links the first build's stylesheet.
- [x] T012 [US1] [test] `web/tests/next-frontend.mjs` (registered in `web/tests/package.json`): start an instance with `NIGARI_NEXT=1` the way the suite starts its throwaway instance, sign in as the suite's user, see the name and the release, sign out, and see the form again; with a second-factor account, the code field appears. Then: open the current frontend on an instance without the setting so its worker installs, restart the same data folder with the setting, reload once, and see the shell; restart without it, reload once, and see the current app.

**Checkpoint**: US1 works on a local build.

## Phase 4: User Story 2 - The real instance does not change (P1)

**Goal**: with the setting off, nothing anyone gets changes.

**Independent Test**: every existing Go test and browser regression passes unchanged on a build with both frontends.

- [x] T013 [US2] [test] `server/static_test.go`: without `ServeFrontend`, a file that exists only in the second build's `assets/` is not served from it (the fallback answers the first build's `index.html`), and the first build's files keep their headers. Run the full `go test ./...` and `npm test --prefix web/tests` on a build with both frontends and record in the pull request that nothing in them changed (SC-001).

## Phase 5: User Story 3 - Both frontends are built, checked and released together (P2)

**Goal**: every build path builds and checks both folders.

**Independent Test**: `make build` from a clean checkout serves either frontend by the setting; a type error in `web-next/` fails the gate.

- [x] T014 [US3] [backend] `Makefile`: `frontend` builds `web/` then `web-next/` (`npm ci || npm install`, `NIGARI_VERSION=$(VERSION) npm run build`); `clean` removes `web-next/dist/*` but keeps `.gitkeep`, and `web-next/node_modules`. The release (`release.yml`) and CI (`ci.yml`) call `make frontend` and need nothing more; add `cache-dependency-path` for `web-next/package-lock.json` beside the existing one in both.
- [x] T015 [P] [US3] [backend] `Dockerfile`: the `web` stage installs and builds `web-next/` after `web/` with the same `NIGARI_VERSION`; the Go stage copies `/src/web-next/dist` beside `web/dist`. `.dockerignore`: add `web-next/dist`. `web/scripts/check-release.mjs` passes, or gets the second folder where it names `web/dist`.
- [x] T016 [P] [US3] [backend] `scripts/agent-gate.sh`: install `web-next/` dependencies and run its `npm run check` exactly as it does for `web/`, with the same failure report.
- [x] T017 [P] [US3] [perf] `web/scripts/check-bundle.mjs`: when `web-next/dist/assets` exists, check its main chunk against a cap set from its first measured gzip size plus 60 KB (spec 001's margin), with the measured size written in the comment; the gate runs it when that folder exists, as it does for `web/`.
- [x] T018 [US3] [test] Mutation-check the gate: a deliberate type error in `web-next/src/App.tsx` fails `scripts/agent-gate.sh`, then is reverted.

## Phase 6: Polish

- [x] T019 [backend] `codegraph sync`, then `codegraph callers` on `ServeFrontend`, `nextFrontend` and `spaHandler`: one caller each (`main`, `main`, `New` plus `ServeFrontend`); the result goes into the pull request's `## CodeGraph` section.
- [x] T020 [backend] `docs/decisions.md`: no new entry unless implementation turned down something research R1–R6 did not; `.specify/memory/surfaces.md` already has "Second frontend" (plan). Reviews before the pull request: `/code-review`; `ux-ui-audit` of the shell in light and dark, desktop and phone, on the test instance; `/security-review` (sign-in in a new client, the worker that unregisters).

## Dependencies

- Owner: the two `.gitignore` lines on `main` before T001's first build is committed.
- T001 → T002 → everything in `web-next/`. T003 → T004 → T010, T011, T012, T013.
- US1 (T005–T012) and US3 (T014–T018) can proceed in parallel after Phase 2; T012 needs T014 to build a binary with both.
- T019–T020 last.

## Parallel examples

- After T004: T005, T006, T010, T011 at once (different files).
- In US3: T015, T016, T017 at once.

## Implementation strategy

One pull request, MVP = US1 with the build of US3. The work is small and
mechanical in parts (T014–T017 copy existing patterns, T008 translations): those
go to a Sonnet helper, reviewed before commit; T003, T004, T007, T009 and the
tests stay on Opus.
