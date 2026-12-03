# Implementation Plan: The fork releases its desktop app

**Branch**: `claude/desktop-release` | **Date**: 2026-12-02 | **Spec**: [spec.md](spec.md) | **Issue**: #323

**Input**: Feature specification from `/specs/029-desktop-release/spec.md`

## Summary

One pull request, then the first release:

1. **The build becomes a release Claude starts** (US3, FR-001–FR-004,
   FR-012, FR-013): `desktop.yml` takes a `version` input instead of a tag.
   With a version it stamps the app, builds macOS and Linux, and publishes
   `Desktop desktop-v<version>` (never "latest"). Without one it builds and
   publishes nothing. An unsigned Mac build is ad-hoc signed so Apple silicon
   runs it. The signing steps stay and take over once the Apple secrets exist.
2. **The app carries the brand** (US2, FR-005–FR-009): the connect screen's
   colours come from the design tokens and a check keeps them equal. The
   window background follows light/dark. The About box shows the mark. The
   disk image is titled "nigari". The `.deb` has a maintainer.
3. **The documents say what ships** (US4, FR-010, FR-011): the wiki's opening
   steps per macOS version, the "Building it" table, the desktop README, the
   main README and the release text.
4. **After merge, with the owner's go:** Claude starts the build with
   `0.1.0` and gives the owner the release link. The owner installs it on their
   Mac (SC-001).

## Technical Context

**Language/Version**: JavaScript (Electron main process, plain HTML), GitHub
Actions YAML, Node scripts for checks.

**Primary Dependencies**: none new. Electron 33 and electron-builder 25 as
locked in `desktop/package-lock.json`.

**Storage**: none.

**Testing**: `npm run check` in `web/` (the new `check-desktopbrand.mjs`,
`check-brand.mjs`, `check-names.mjs`), `npm run check` in `desktop/`,
mutation checks on the new check, `ux-ui-audit` on the connect screen in light
and dark. The workflow itself is first run by the real release, because the
owner chose no trial run. A failure there publishes nothing (D2).

**Target Platform**: macOS 11+ (Electron 33's floor) on Apple silicon and
Intel; Linux x64 (AppImage, `.deb`). Windows stays out.

**Constraints**: unsigned on macOS; the server's "latest" release must never
move; the owner's email never goes into the build (public).

**Scale/Scope**: one workflow, three desktop source files, one config block,
one check, four documents.

## CodeGraph

- `codegraph explore "desktop main.js createWindow About this app connect.html backgroundColor dock icon nativeTheme"`:
  `createWindow` (desktop/src/main.js:180) has 1 caller (app ready) and no
  tests within 3 hops. It sets `backgroundColor: '#191919'` for both themes.
  `applyDockIcon` (main.js:45, 1 caller) already swaps the dock icon with
  `nativeTheme`, which is where the background choice can hook in. The
  About box is built inline in `buildMenu` (main.js:365) with no icon. The
  only server-side link is `handleDesktopApprove` (`server/desktop_auth.go`,
  browser sign-in), which this feature does not touch.
- `codegraph callers createWindow` → 1 (main.js itself): changing its
  background affects nothing else.
- The graph does not index workflows, HTML colour literals or JSON config, so
  these came from text search: `--accent` in `desktop/src/connect.html`
  (green, from `web/src/styles.css` legacy `--accent`), `--color-primary` in
  `web/src/tokens.css` (raspberry light `#b3123f`, dark `#fb6178`), and
  `check-brand.mjs` already covering the mark in `desktop/src`.
- `isDesktopApp` (`web/src/pwa.ts`, 2 callers in `SyncButton.tsx`) is the web
  app's only desktop-specific branch. No change.

## Design decisions

**D1 — The release starts by hand with a version; the tag trigger goes.**
`workflow_dispatch` gets an optional `version` input. A first job refuses a
version that is not `X.Y.Z` (optionally `-beta.N`/`-rc.N`) or whose
`desktop-v<version>` tag already exists, before anything builds. Each build
job runs `npm version <version> --no-git-tag-version` so the About box and
file names carry it. The release job creates the tag on the run's commit. The
`push: tags` trigger is removed: one way in, the one the owner chose (2A).
Rejected: keeping the tag trigger (two ways to release, one Claude may not
use); requiring the input to equal `package.json` (a version bump would need
a pull request, and every merge to `main` is a server release).
`package.json` keeps `0.1.0`, which is the first release's number.

**D2 — Publish only when both platforms built.** As today (`release` needs
`build`, `fail-fast: false`), so a failure on the first real run publishes
nothing and says which platform failed.

**D3 — An unsigned Mac build is ad-hoc signed.** Apple silicon refuses to run
code with no signature at all. *(Changed 2026-12-03, #1174: the electron-builder flags
below did not sign; the workflow now runs `codesign --sign -` itself and makes
the disk images with `hdiutil create`. See `docs/decisions.md`.)* With no certificate, the build passes
`-c.mac.identity=-` (ad-hoc) and `-c.dmg.sign=false`. The entitlements
already disable library validation, so Electron's frameworks load under the
hardened runtime. When `APPLE_CERTIFICATE_P12` exists, the existing path runs
unchanged (FR-012). The "Check the signature" step reports "unsigned
(ad-hoc)" instead of failing on a missing Authority line. Today its `grep`
would end the job red on an ad-hoc build. Rejected: no signing at all (the
arm64 app would not start); a self-signed certificate (no better for
Gatekeeper, and a key to keep).

**D4 — File names say the processor.** `mac.artifactName`
`${productName}-${version}-mac-${arch}.${ext}` gives `…-mac-arm64.dmg` and
`…-mac-x64.dmg` (electron-builder's default leaves Intel without a suffix).
The wiki says arm64 = Apple silicon (M1 and later), x64 = Intel.

**D5 — The connect screen's colours are the tokens' values, checked.**
`connect.html` loads before any server exists, so it cannot read the web
app's CSS. It keeps its own short list of custom properties with the values
of the token roles: `--color-surface-default` (background),
`--color-text-default`, `--color-text-muted`, `--color-border-default`,
`--color-primary`, `--color-on-primary`, `--color-destructive` (error line),
light and dark. The plan names the roles; the tasks confirm each against
`tokens.css`. A new `web/scripts/check-desktopbrand.mjs` reads both files and
fails on any difference. It also checks the window backgrounds in `main.js`
(D6). Rejected: copying all of `tokens.css` into the app (hundreds of lines
for seven values, and a second copy to keep current); generating
`connect.html` at build time (`npm start` from source would show stale
colours). Consequence (owner, option A): the app ships raspberry now. When
#1152 changes the primary palette, this check fails until the desktop copy
follows, and that change is a new desktop release.

**D6 — The window background follows the system.** `createWindow` uses
`nativeTheme.shouldUseDarkColors` to choose between the two surface values
(light/dark, checked by D5), and `nativeTheme`'s `updated` event updates it,
as the dock icon already does.

**D7 — The About box shows the mark.** `dialog.showMessageBox` gets
`icon: nativeImage.createFromPath(build/icon.png)` (already packed, `files`
includes `build/icon*.png`), dark variant in dark mode. Rejected: macOS's
native About panel (`app.setAboutPanelOptions`); it is macOS-only, and the
box must read the same on Linux.

**D8 — Packaging names.** `dmg.title` `nigari ${version}`; `linux.maintainer`
is the owner's public GitHub no-reply address as `AGENTS.md` gives it (the
`.deb` format needs a maintainer and the build fails without one;
the owner's real email never goes into a public file); `linux.executableName`
`nigari`; the Linux icon is `build/icon.png` (1024 px, which electron-builder
scales). No custom disk-image background: the default window already shows
the app icon and the Applications folder (FR-009), and a picture is one
more asset to keep in step with `brand/`.

**D9 — Claude's permission covers this one build.** `.claude/settings.json`
gets `Bash(gh api -X POST repos/neatlittlemacapps/nigari/actions/workflows/desktop.yml/dispatches *)`,
as for the store build. The owner still says go before each release (FR-013).
Rule 54's pattern applies: wait for `completed`, read the release URL, and
give the owner the link.

**D10 — Opening it on a Mac, in the wiki.** A section "Opening it the first
time on a Mac" with the steps for macOS 15 and later (open, **Done** on
"Apple could not verify…", System Settings → Privacy & Security → **Open
Anyway**, password, **Open**) and for macOS 11–14 (Control-click → **Open** →
**Open**). If macOS says "damaged", the `xattr` command stays as the fallback.
The section says this happens once per download and goes away when the app
is signed. The release text links to it.

## Constitution Check

- I. One binary, no external services ✅: the server is untouched; the app
  stays a separate download.
- II. Agent parity ✅: no capability changes. Installing a desktop app is
  not something an agent does over MCP; nothing new for `not_available_via_mcp`.
- III. Gates are one function ✅: no gate touched.
- IV. Derive from code ✅: `check-desktopbrand.mjs` derives the app's
  colours from the tokens; the release body states signing from the build's
  own result, not from a hand-written claim.
- V. English source ✅: the app's own text is English and outside `t()`
  today (`connect.html` is `lang="en"`); no new string in the web app.
- VI. Every surface ✅: table below, plus a new registry row (Desktop app).
- VII. Measured, not assumed ✅: the release's files and sizes are read from
  the run; SC-001 is the owner's install on their Mac.

## Surfaces

| Surface | Changes | Owner |
|---------|---------|-------|
| Domain logic and gates (`canRead`/`canWrite`, `credentialMayEnter`, validation, `audit`, `fireWebhook`) | No change: no server code. The desktop sign-in (`handleDesktopApprove`) is untouched. | backend |
| Schema and queries (`server/db.go`, indexes, `ensureColumn`) | No change: nothing stored. | backend |
| REST routes (`server/server.go`, middleware) | No change: the app keeps calling `/api/health` and the existing desktop sign-in routes. | backend |
| MCP tools (`server/mcp*.go`, descriptions, `wrapUntrusted`, read-scope refusal) | No change: no tool reads or writes anything new. | mcp |
| Closed-to-agents list (`not_available_via_mcp`) | No change: installing a desktop app is not a workspace capability. | mcp |
| UI components (`web/src/…`, light + dark, keyboard) | No change in `web/src`. The desktop app's own screens change (connect colours, window background, About box): checked light and dark with `ux-ui-audit`, keyboard path of the connect screen unchanged (Tab, Enter). | ui |
| Translations (`t()`, `de.json` and `nl.json` required, `es.json`) | No change: no new web string; the app's own text is English only today (Assumptions). | i18n |
| Server error codes (`web/src/serverErrors.ts`) | No change: no new error code. | i18n |
| Wiki (`wiki/*.md`, `mcp-tools.md`, stale screenshots) | `desktop-app.md`: opening steps (D10), download section, file names (D4), "Building it" table and signing variables corrected, how a release is made. `getting-started.md`/`self-hosting.md`: a line where the app is mentioned, if they mention it. No screenshots of the app exist; none added (`wiki/img/` only via `shoot-wiki.mjs`, which cannot drive the app). | wiki |
| Tests (Go incl. refusal paths, Playwright spec, check scripts) | `check-desktopbrand.mjs` with self-tests that fail on a changed token, a changed connect colour and a missing dark value (mutation-checked). `desktop` `npm run check` unchanged. No Go test: no server change. No Playwright: the app is not driven by the web tests. | test |
| Performance (query plans, payload size, per-request work) | No change: no request path touched. | perf |
| Manifest (`capabilities.json`, `gapBudget`, parity acts) | No change: no route or tool. | mcp |
| Design system (`web/src/ui/`, tokens, `check-tokens.mjs` budgets, catalogue) | The desktop connect screen takes its colours from the token roles (D5); `check-tokens.mjs` budgets do not cover `desktop/` and are not widened. No new token. | ui |
| Storage budgets (benchmarks on the seeded workspace, p95 budgets, read time limit) | No change: no query. | perf |
| Page containers | No change: no page-level control. | ui |
| Aggregation | No change: no property type. | backend |
| Stored data | No change: nothing stored. The app's own settings file keeps its shape. | backend |
| Outside names | New, and listed: the tag `desktop-v<version>`, the release name `Desktop desktop-v<version>`, the file names `nigari-<version>-mac-arm64.dmg`, `…-mac-x64.dmg`, `nigari-<version>-linux-x86_64.AppImage`, `nigari-<version>-linux-amd64.deb`, `SHA256SUMS.txt`, the Linux executable `nigari`. Kept: app id `io.github.neatlittlemacapps.nigari`, URL scheme `nigari://`, the settings folder. None existed before (no release), so nothing moves. | backend |
| Menu icons | No change: the app's native menus are not `ui/Menu` and have no icons; the About item keeps its place. | ui |
| View lock | No change: no view write. | backend |
| Cross-origin requests | No change: no route or socket. | backend |
| Embedded views | No change: no view setting. | ui |
| Content actions | No change: no content action. | ui |
| File references | No change: no stored file reference. | backend |
| Protocol era | No change: no MCP answer. | mcp |
| Desktop app | Introduced here (New concepts): the app's colours follow the tokens (D5), its icons follow `brand/`, and a change to either is released as a desktop version. | ui |

**New concepts**: **Desktop app.** The desktop app shows a few screens of its
own (connect, About, the window before a page) and ships separately from the
server. A later feature that changes the brand colours (token roles listed in
D5), the mark or icons in `brand/`, the desktop sign-in routes, or anything
the app calls (`/api/health`) must: keep `check-desktopbrand.mjs` and
`check-brand.mjs` green, say in its plan whether a new desktop release is
needed, and, if so, have Claude start it after the merge. Added to
`.specify/memory/surfaces.md` (tag `ui`, since 2026-12-02) in this pull
request.

**Parity statement**: No capability is added or changed; agents and people
reach the same workspace as before. The desktop app is a window, not a door.

## Project Structure

### Documentation (this feature)

```text
specs/029-desktop-release/
├── spec.md
├── plan.md        # this file
├── checklists/requirements.md
└── tasks.md       # /speckit-tasks
```

`research.md`, `data-model.md`, `contracts/` and `quickstart.md` are not
written: the decisions are D1–D10 above, there is no entity, route or tool,
and the validation is the release itself (SC-001, SC-002).

### Source Code

Changed: `.github/workflows/desktop.yml`, `desktop/package.json` (build
config), `desktop/src/connect.html`, `desktop/src/main.js`,
`.claude/settings.json`, new `web/scripts/check-desktopbrand.mjs` (and its
entry in `web/package.json`'s `check`), `.specify/memory/surfaces.md`,
`wiki/desktop-app.md`, `desktop/README.md`, `README.md`,
`docs/decisions.md`.

## Complexity Tracking

None: no constitution violation.
