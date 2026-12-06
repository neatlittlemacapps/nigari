# Feature Specification: A second frontend is served behind a setting

**Feature Branch**: `claude/block-model-work-3vt63h`

**Created**: 2026-12-05

**Status**: Draft

**Issues**: #1207 (step 1 of #1215)

**Input**: Issue #1207. Step 1 of the block-model work (#1215, `docs/decisions.md`,
the two 2026-12-05 entries): the new frontend lives in `web-next/`, goes into
the same binary, and the server serves it only when a setting is on, on a test
instance with a copy of the data. Server changes only add; the current frontend
keeps working unchanged.

## Context

From the code graph (`codegraph explore` on how the embedded frontend is
served, 2026-12-05) and the source:

- **One frontend, embedded once.** `main.go` embeds `web/dist` and hands it to
  `server.New`. `spaHandler` (`server/static.go`) serves it at `/`: a file
  that exists is served with its caching rules (hashed assets kept forever,
  the HTML, the service worker and the app's icons and manifest never kept);
  every other path gets `index.html`, so the app's own routes work on reload.
- **The server reads three files from that build for itself**, not for the
  browser: the stylesheet link that public share pages use
  (`publicCSSHref`), the icon set for the print view (`lucide.json`) and the
  logo for MCP clients (`favicon.svg`). Share pages, the print view and MCP
  must keep looking as they do while the new frontend is only a shell.
- **Instance settings are environment variables** read through `Env`/`EnvOr`
  (`NIGARI_` prefix; a variable under the old name stops the start). Settings an admin
  changes in the interface live in `app_settings`.
- **The current frontend installs a service worker** (`web/public/sw.js`):
  pages are network-first, hashed assets cache-first. A browser that opened
  the current frontend on an instance keeps that worker when the instance
  starts serving something else from the same address.
- **The build** (`Makefile`, `Dockerfile`, CI and the release workflow) builds
  `web/` and nothing else, and `npm run build` in `web/` runs the whole check
  gate first. `go build` fails if an embedded folder is missing.
- **Overlap.** No open pull request; no open spec touches `main.go`,
  `server/static.go` or the build files.

## Clarifications

### Session 2026-12-05

- Q: How does the owner switch between the two frontends on the test
  instance? → A: By restarting it with the setting on or off (option A).
  Turned down: both side by side on one instance, the new one under `/next/`.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - The owner opens the new frontend on a test instance (Priority: P1)

The owner starts a test instance on a copy of their data with the setting on,
opens it in the browser, signs in with their usual account and sees the new
frontend: a plain page that says it is the new version, shows the release
and the account it is signed in as, and has a way to sign out. Nothing else
works there yet; later steps fill it in.

**Why this priority**: every later step of the block-model work is built and
tried in this frontend. Without a place to serve it, nothing can be tried on
real data.

**Independent Test**: start an instance with the setting on and a copy of a
data folder; open it; sign in; the new page shows the account's name and the
release.

**Acceptance Scenarios**:

1. **Given** an instance started with the setting on, **When** someone opens
   any address of the app that is not a server route, **Then** the new
   frontend's page is shown.
2. **Given** the new frontend and nobody signed in, **When** the page loads,
   **Then** it shows a sign-in form, and signing in with an existing account
   shows that account's name.
3. **Given** a signed-in session in the new frontend, **When** the person
   signs out, **Then** the session ends on the server as it does in the
   current frontend.
4. **Given** the setting on, **When** the instance starts, **Then** its log
   says once that it serves the new frontend.

---

### User Story 2 - The real instance does not change (Priority: P1)

Anyone running nigari without the setting, which is every real instance, sees
exactly what they see today: the same pages, the same files, the same caching,
the same share pages, print view and MCP.

**Why this priority**: the decision rests on this. The new version is built
beside the current one, and the current one must not notice.

**Independent Test**: the existing Go tests and browser regressions pass
unchanged on a build that contains both frontends, with the setting off.

**Acceptance Scenarios**:

1. **Given** the setting off or absent, **When** any page or file is
   requested, **Then** the answer is the current frontend's, byte for byte
   and header for header.
2. **Given** the setting off, **When** someone requests a file that exists
   only in the new frontend's build, **Then** it is not found (the new
   frontend is not reachable at all).
3. **Given** either setting, **When** a public share page, the print view or
   an MCP client's server info is requested, **Then** it uses the current
   frontend's stylesheet, icons and logo.

---

### User Story 3 - Both frontends are built, checked and released together (Priority: P2)

Every build, check run, image and release contains both frontends, so the
new one is always the newest commit's, and nobody has to build anything
special to try it.

**Why this priority**: the decision puts the new frontend on main and into
the same binary; a second build path would drift.

**Independent Test**: `make build` from a clean checkout produces one binary
that serves either frontend depending on the setting; the gate fails on a
type error in the new frontend.

**Acceptance Scenarios**:

1. **Given** a clean checkout, **When** the project is built the usual way
   (local, image, release), **Then** one binary holds both frontends.
2. **Given** a type error or a failing check in the new frontend, **When**
   the gate or CI runs, **Then** it fails.
3. **Given** the new frontend, **When** it is built, **Then** it reports the
   same release as the server, as the current one does.

### Edge Cases

- **A browser that used the current frontend on the same address.** Its
  service worker could keep handing it the old app. The new frontend must
  reach that browser on a normal reload, and the old frontend must still come
  back on a normal reload once the setting is turned off again.
- **Server routes keep winning.** `/api/…`, `/mcp`, file downloads, share
  pages, OAuth callbacks and every other route are answered by the server
  with either setting; only what falls through to the frontend changes.
- **An unknown value** of the setting (anything other than on) means off, so
  a typo never exposes the unfinished frontend.
- **A build without the new frontend's output** (an old checkout, a partial
  build) must still build and run with the setting off; with the setting on
  it refuses to start with a sentence that says why, rather than serving an
  empty page.
- **Turning the setting on for a real instance by mistake.** The new frontend
  in this step only reads and signs in and out; it writes nothing a person
  sees. The log line on start (Story 1, scenario 4) makes the state visible.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The project MUST hold a second frontend in its own folder,
  `web-next/`, with its own dependencies, built and embedded into the same
  binary as the current one.
- **FR-002**: The server MUST serve the second frontend in place of the
  current one at the app's addresses only when the setting `NIGARI_NEXT` is
  `1`; any other value or none MUST serve the current frontend exactly as
  today.
- **FR-003**: Whichever frontend is served MUST get today's caching rules
  (hashed assets kept, the HTML, service worker, manifest and icons never
  kept) and today's fallback to its `index.html` for the app's own routes.
- **FR-004**: The server's own reads from the build (share page stylesheet,
  print icons, MCP logo) MUST keep coming from the current frontend while the
  setting exists.
- **FR-005**: The second frontend MUST sign in, show the signed-in account and
  the release, and sign out through the existing server routes, adding no
  route and changing none.
- **FR-006**: A browser that ran the current frontend on the same address
  MUST get the second frontend on a normal reload once the setting is on, and
  the current one again on a normal reload once it is off.
- **FR-007**: With the setting on and no second frontend in the binary, the
  server MUST refuse to start and say why.
- **FR-008**: The server MUST log once on start that it serves the second
  frontend.
- **FR-009**: The gate (`scripts/agent-gate.sh`), CI, the image and the
  release MUST build and check the second frontend as well; a type error in
  it MUST fail them.
- **FR-010**: Every visible string in the second frontend MUST go through the
  same translation rule as the current one (English source, German, Spanish
  and Dutch).

### Key Entities

- **The setting `NIGARI_NEXT`**: an instance-wide switch set by whoever runs
  the instance, read once at start. Not stored in the database and not
  changeable from the interface.

## Decisions

- **The switch is an environment variable, read at start** (the decision's
  example). Rejected: an admin setting in the interface (a person on a real
  instance could turn it on by accident, and it would need a route, an MCP
  answer and a parity entry for something meant only for a test instance);
  serving both at once under a second path such as `/next/` (two apps on one
  address share one service worker scope and one sign-in cookie, and every
  route of the new app would carry a prefix that is removed again at the
  switch). The owner chose this, option A, on 2026-12-05: switching between
  the two frontends on the test instance is a restart.
- **Step 1's frontend is a shell**: sign in, who is signed in, the release,
  sign out. No shadcn or Tailwind yet (step 2, #1208) and no editor (step 4,
  #1210). It exists to prove the serving, the build and the sign-in path.
- **Share pages, print and MCP stay on the current build's files** until the
  switch (step 9, #1214), so a test instance's public pages look like the real
  ones.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: With the setting off, every existing Go test and browser
  regression passes without a change to any of them.
- **SC-002**: With the setting on, a person can open the instance, sign in and
  see their own name within the time the current sign-in takes.
- **SC-003**: Switching the setting on and off on the same address, a browser
  shows the right frontend after one normal reload each time.
- **SC-004**: One build command from a clean checkout produces the binary with
  both frontends; nothing extra is installed or run by hand.

## Assumptions

- The test instance runs on a copy of a data folder; this step writes nothing
  new there, so running on real data would do no harm, but later steps may.
- The new frontend uses the same language stack as the current one (React,
  TypeScript, Vite) so the two can share code paths later; its styling
  arrives in step 2.
- The binary grows by the second frontend's size. The shell is small; the
  plan measures it, and the bundle-size check gets a cap for it.
- Wiki pages and screenshots wait for the switch (#1214), as #1215 says. The
  one line this step adds for operators (what `NIGARI_NEXT` does) is listed
  under "Wiki to write at the switch" in #1215, because no real instance
  should set it before then.
