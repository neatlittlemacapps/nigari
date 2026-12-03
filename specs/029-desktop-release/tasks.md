---
description: "Tasks for the first desktop release: a release Claude starts, the brand on the app's own screens, and documents that say what ships"
---

# Tasks: The fork releases its desktop app

**Input**: `specs/029-desktop-release/` (spec.md, plan.md). No mockup: no new
layout or component, only colours taken from existing tokens.

**Tests**: the new `check-desktopbrand.mjs` carries self-tests and is
mutation-checked (it fails with each fix taken out). The workflow is first
run by the real release (owner: no trial run); a failure publishes nothing.
The first release attempt failed on the runner (#1174); after the fix (#1175)
and build-only trials, desktop-v0.1.0 was published on 2026-12-03.

**Issues**: parent #323; tasks T001–T016 are #1157–#1172

**Delivery**: one pull request from `claude/desktop-release`; after it merges
and the owner says go, T016 cuts the release.

## Format: `[ID] [P?] [Story] [surface] Description`

## Phase 1: Foundations

- [x] T001 [ui] `.specify/memory/surfaces.md`: add the row **Desktop app** (tag `ui`, since 2026-12-02, introduced by spec 029) with the text of the plan's "New concepts": the app's colours follow the token roles in `check-desktopbrand.mjs`, its icons follow `brand/`, and a plan that changes either, the desktop sign-in routes or `/api/health` says whether a desktop release is needed, which Claude starts after the merge
- [x] T002 [test] `web/scripts/check-desktopbrand.mjs` (new), added to `check` in `web/package.json` after `check-brand.mjs`: reads the light (`:root`) and dark (`@media (prefers-color-scheme: dark)` → `:root:not([data-theme='light'])`) values of `--color-surface-default`, `--color-text-default`, `--color-text-muted`, `--color-border-default`, `--color-primary`, `--color-on-primary`, `--color-destructive` from `web/src/tokens.css`, and the same custom properties from `desktop/src/connect.html` (light `:root`, dark media block); fails on a missing or different value, naming role and theme. Also checks that `desktop/src/main.js` uses exactly the light and dark `--color-surface-default` values as window backgrounds (D6). Self-tests (in-process, on modified copies of the text) fail on a changed token, a changed connect colour, a missing dark value and a wrong window background. Mutation-check: each self-test fails with its fix taken out

## Phase 2: User Story 2 — the app looks like nigari (P1)

**Goal**: every place the app shows on its own carries the brand.
**Independent test**: open `connect.html` in light and dark next to the web app's sign-in screen; About box with the mark.

- [x] T003 [P] [US2] [ui] `desktop/src/connect.html`: replace `--bg/--fg/--muted/--border/--accent/--card` and the error red `#c4554d` with the seven token-named custom properties of T002 (light and dark), the button on `--color-primary` with `--color-on-primary` text, the input focus border on `--color-primary`, the card on the surface value; keep the mark from `brand/` as it is (`check-brand.mjs`)
- [x] T004 [US2] [ui] `desktop/src/main.js` `createWindow`: `backgroundColor` from `nativeTheme.shouldUseDarkColors` (light/dark `--color-surface-default`, D6); on `nativeTheme` `updated` set `win.setBackgroundColor` next to `applyDockIcon`
- [x] T005 [US2] [ui] `desktop/src/main.js` `buildMenu` → About this app: `icon` from `nativeImage.createFromPath(path.join(__dirname, '..', 'build', dark ? 'icon-dark.png' : 'icon.png'))` resized to 128 px (D7); confirm the path resolves both from source (`npm start`) and packed (`files` includes `build/icon*.png`)
- [x] T006 [P] [US2] [ui] `desktop/package.json` `build`: `mac.artifactName` `${productName}-${version}-mac-${arch}.${ext}` (D4), `dmg.title` `${productName} ${version}`, `linux.maintainer` `neatlittlemacapps <60575307+neatlittlemacapps@users.noreply.github.com>`, `linux.executableName` `nigari`, `linux.icon` `build/icon.png` (D8). Do not change `appId`, `protocols` or `version`
- [x] T007 [US2] [ui] Run `ux-ui-audit` on `desktop/src/connect.html` opened as a file in Chromium, light and dark, 1280 and 700 px wide (the window's minimum): contrast of text, button and error line, focus ring, keyboard path (Tab, Enter). Findings go into the PR or get an issue

## Phase 3: User Story 1 + 3 — a release Claude starts, that opens on a Mac (P1/P2)

**Goal**: a version input builds, stamps and publishes the release; an unsigned Mac build runs on Apple silicon.
**Independent test**: read the workflow against D1–D3; the real test is T016.

- [x] T008 [US3] [ui] `.github/workflows/desktop.yml` triggers and version (D1): remove `push: tags`; `workflow_dispatch.inputs.version` (string, optional, described). New first job `version` (ubuntu): empty → output `publish=false`; else refuse unless it matches `^[0-9]+\.[0-9]+\.[0-9]+(-(beta|rc)\.[0-9]+)?$` and `git ls-remote --tags origin desktop-v<v>` is empty, then output `publish=true` and the version. `build` needs it and runs `npm version "$V" --no-git-tag-version` when a version is set. `release` runs only when `publish == 'true'`, with `tag_name: desktop-v<v>`, `target_commitish: ${{ github.sha }}`, `name: Desktop desktop-v<v>`, `make_latest: "false"`, prerelease for `-beta`/`-rc`. Pass inputs through `env`, never inline in `run:` (script injection)
- [x] T009 [US1] [ui] `.github/workflows/desktop.yml` unsigned macOS (D3): when `APPLE_CERTIFICATE_P12` is empty, the Build step adds `-c.mac.identity=- -c.dmg.sign=false`; the "Check the signature" step, when unsigned, verifies the ad-hoc signature with `codesign --verify --deep --strict` and prints "unsigned (ad-hoc signed)" instead of grepping an Authority that is not there; the macOS job outputs `signed=true|false` for the release text
- [x] T010 [US1] [ui] `.github/workflows/desktop.yml` release text: written for the build's `signed` output. Unsigned: macOS opens after a one-time step, with a link to `wiki/desktop-app.md#opening-it-the-first-time-on-a-mac`; which file is Apple silicon (arm64) and which Intel (x64); Linux unsigned as usual; no Windows; the server is a separate download. Signed: today's sentence about Apple. Remove "macOS builds are signed and notarised" as a fixed claim
- [x] T011 [US3] [ui] `.claude/settings.json`: allow `Bash(gh api -X POST repos/neatlittlemacapps/nigari/actions/workflows/desktop.yml/dispatches *)` next to the Umbrel store rule (D9)

## Phase 4: User Story 4 — the documents tell the truth (P2)

**Goal**: four documents match what ships. **Independent test**: read each against the release.

- [x] T012 [P] [US4] [wiki] `wiki/desktop-app.md`: top section says macOS builds are unsigned for now; new "Downloading it" (the releases page, the `Desktop desktop-v…` release, which file for which Mac, AppImage/`.deb`, checksums); new "Opening it the first time on a Mac" (D10: macOS 15+ steps, macOS 11–14 steps, the "damaged" fallback with `xattr`, once per download, gone when signed); "Building it": the table's "Ever built" and "Signed" match reality, the signing variables are the workflow's (`APPLE_CERTIFICATE_P12`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_API_KEY_P8`, `APPLE_API_KEY_ID`, `APPLE_API_ISSUER` secrets), and how a release is made (by hand, with a version). `check-wiki.mjs` green
- [x] T013 [P] [US4] [wiki] `desktop/README.md`: signing section names the workflow's secrets, not `APPLE_ID`/`APPLE_APP_SPECIFIC_PASSWORD`/`APPLE_TEAM_ID`; "Unsigned builds" points to the wiki section; how a release is made
- [x] T014 [P] [US4] [wiki] `README.md`: replace "desktop app is not published yet" (line 47) and check line 173 so both say the macOS and Linux app is on the releases page, as a window onto a server you run
- [x] T015 [US4] [wiki] `docs/decisions.md` (newest first): 2026-12-02 — the desktop app is released by hand with a version, unsigned and ad-hoc signed on macOS, colours derived from the tokens; options turned down (spec Clarifications, plan D1, D3, D5, D7)

## Phase 5: Release (after merge, with the owner's go)

- [x] T016 [US1] [ui] After the PR merges and the owner says go: start `desktop.yml` on `main` with version `0.1.0` (`gh api -X POST repos/neatlittlemacapps/nigari/actions/workflows/desktop.yml/dispatches -f ref=main -f inputs[version]=0.1.0`); wait for `completed`; check the release has the 5 files (2 `.dmg`, AppImage, `.deb`, `SHA256SUMS.txt`) and is not "latest" (`/releases/latest` still names a server `v…` tag, SC-002); give the owner the link and the wiki steps; the owner installs it (SC-001). A failure: find the cause, fix it in a new PR, release again

## Dependencies

- T001, T002 first (T002 is red until T003/T004 match it; commit them together).
- T003–T006 parallel; T007 after T003.
- T008 → T009 → T010 (one file). T011 independent.
- T012–T015 parallel, after T008–T010 settle the file names and steps.
- T016 after merge.

## Implementation strategy

One PR holds T001–T015. Before it is offered: `scripts/agent-gate.sh`,
`/code-review` on the diff, `ux-ui-audit` (T007), `codegraph sync` and
`codegraph callers` on `createWindow`, `applyDockIcon`, `buildMenu`.
`/security-review` is not needed (no sign-in, session, token or gate
change), but the workflow's inputs are passed through `env` (T008) and the
review looks at that.
