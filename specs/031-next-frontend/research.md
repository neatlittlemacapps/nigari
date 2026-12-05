# Research: A second frontend is served behind a setting

Decisions this plan makes, with the options turned down.

## R1. How the second build gets into the binary

**Decision**: a second `//go:embed all:web-next/dist` in `main.go`, beside the
current one, with `web-next/dist/.gitkeep` committed so a checkout that has not
built it, but has built `web/`, still compiles. (The root `.gitignore` allows a
`web/dist/.gitkeep`, but none is committed; the gate tests the root package
only when `web/dist` exists.) Vite empties `dist` before each build, so
`web-next/vite.config.ts` writes the file back after it.

**Ignoring the build output**: `web-next/dist/*` (except `.gitkeep`) must be
ignored, or every local build leaves untracked files and the gate's git check
fails. The root `.gitignore` is a protected file, so **the owner adds two lines
by hand** before the first pull request that builds `web-next/`:

```text
web-next/dist/*
!web-next/dist/.gitkeep
```

`node_modules` is already ignored at any depth. `.dockerignore` gains
`web-next/dist` in the same pull request (not protected).

**Rejected**: a nested `web-next/.gitignore` (a second ignore file outside the
protected one is a way round the protection, and it could un-ignore what the
root keeps out); a Go build tag that leaves the second build out of release
binaries (a second build path that drifts, and the decision says "the same
binary"); committing the built files (every change would carry a build).

## R2. How the server picks which build to serve

**Decision**: `New` keeps its signature and still takes the current build, so
the three files the server reads for itself (share-page stylesheet, print
icons, MCP logo) keep coming from it (FR-004). A new method
`(*Server).ServeFrontend(fs.FS)`, called by `main.go` before the server
listens, replaces what the `/` route serves. The `/` route calls a field set
once, before any request, so no lock is needed. `spaHandler` is reused as is,
so the caching rules and the fallback to `index.html` are the same for both
builds (FR-003).

**Found in review**: share pages and the print view link the current build's
stylesheet under `/assets/`, which the new build does not have, so with the
setting on they lost their styles. The new build is therefore served with the
current one beneath it (`frontendOverlay`): the new build wins every name, the
current `index.html` and `sw.js` are never reached, and any other file the new
build lacks comes from the current one. The setting is also read before `New`,
so a refused start does not open or upgrade the database.

`main.go` reads `server.Env("NEXT") == "1"`. Any other value is off (spec edge
case). With it on and no `index.html` in the second build, the start stops with
a sentence (FR-007): "NIGARI_NEXT=1, but this binary was built without the new
frontend (web-next/dist is empty). Build it with make build, or unset
NIGARI_NEXT." With it on, one log line says the new frontend is served
(FR-008).

**Rejected**: a new parameter on `New` (9 callers, eight of them tests, for
something only `main.go` sets); choosing inside
`New` from the environment (the server package would read a setting that is
the binary's business, and tests would inherit it from the shell).

## R3. A browser that ran the current frontend (FR-006)

The current frontend's service worker (`web/public/sw.js`) answers navigations
network-first, and the server marks `sw.js` `no-cache`, so a browser asks for
`/sw.js` again on each navigation. **Decision**: the second frontend ships its
own `/sw.js` that only removes itself: on install it takes over at once, on
activate it deletes every cache, unregisters, and reloads the pages it
controls. The second frontend registers no worker of its own in this step.
When the setting is turned off again, the current frontend's `main.tsx`
registers its worker as it does on a first visit.

**Rejected**: no `sw.js` in the second build (the request then falls through to
the second frontend's `index.html`; the browser refuses a worker served as
HTML and keeps the old one, which keeps answering asset requests from its
cache); a worker of its own now (offline use is not part of a shell).

## R4. The second frontend's stack and checks

**Decision**: React 18, TypeScript 5.6 and Vite 5, the same versions as `web/`,
in `web-next/package.json` with its own lockfile (created by `npm install`).
Its build stamps the release from `NIGARI_VERSION`, as `web/vite.config.ts`
does. Its own `npm run check`: `tsc --noEmit` and the translation check run on
its folder. No shadcn, Tailwind or Plate yet (steps 2 and 4).

Translations: `web-next/src/i18n.ts` follows the current `t()` contract
(English source as key), with its own `de.json`, `es.json` and `nl.json`
holding only its strings. `check-i18n.mjs` takes a folder argument and runs
for both. **Rejected**: importing `web/src/i18n.ts` and its catalogues across
folders (`web/` is removed at the switch, and the new catalogue would start
with some thousand strings it does not use).

## R5. Sign-in in the shell

**Decision**: email and password through `POST /api/login`; when the answer is
`2fa_required` a code field appears and the same request is sent with `code`.
`GET /api/me` says who is signed in and the release; `POST /api/logout` signs
out. Sign-in through Google or Microsoft and first-run setup stay in the
current frontend: on a copy of real data the account exists, and an instance
that answers `setupRequired` gets one sentence saying to set it up in the
current version first. No route is added or changed (FR-005).

## R6. Build, image, release, gate

**Decision**: one place builds both: the `Makefile`'s `frontend` target builds
`web/` then `web-next/`. CI and the release already call `make frontend`; the
`Dockerfile` builds both in its `web` stage and copies both `dist` folders
into the Go stage. `scripts/agent-gate.sh` runs `npm ci` and `npm run check`
for `web-next/` the same way it does for `web/`. `check-bundle.mjs` gets a cap
for the second build's main chunk, set from its first measured size plus the
same 60 KB margin spec 001 used.

**Rejected**: building `web-next/` only in CI (the local `make build` would
then produce a binary that refuses `NIGARI_NEXT=1`, and the owner's Mac test
install is built locally).
