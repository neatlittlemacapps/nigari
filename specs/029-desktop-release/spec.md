# Feature Specification: The fork releases its desktop app

**Feature Branch**: `claude/desktop-release`

**Created**: 2026-12-02

**Status**: Draft

**Issues**: #323

**Input**: Issue #323 (owner's call 2026-10-29: backlog; the first release goes
out unsigned and the wiki gives the steps to open it anyway). Owner's choices,
2026-12-02: **1A** unsigned first, with clear wiki steps for macOS; **2A**
Claude starts a desktop build by hand, with a version number, when the app has
changed (as it starts the Umbrel store build, handoff rule 54); **3A** no
update notice inside the app for now. And: "ensure it also picks up the
branding and logo etc".

## Context

From the code graph (`codegraph explore` on `desktop/src/main.js`,
`connect.html`, `build-app-icons.mjs`, `check-brand.mjs`, 2026-12-02) and the
source:

- **The build pipeline exists and has never run.** `.github/workflows/desktop.yml`
  builds macOS (a disk image for Apple silicon and Intel) and Linux (AppImage
  and `.deb`) on a `desktop-v*` tag, or by hand without publishing. It has no
  runs, and the repository has no `desktop-v*` tag. Windows is left out on
  purpose (an unsigned installer meets SmartScreen); that stays.
- **Its release is kept apart from the server's.** The desktop release is
  never marked "latest", because `install.sh` and the server's update notice
  read the latest release (#265). This stays.
- **The documents promise what does not exist.** The release text, the wiki
  (`desktop-app.md`: "signed and notarised by Apple", "Ever built: yes") and
  `desktop/README.md` say the macOS build is signed and notarised. No Apple
  secrets exist, so the first build is unsigned. The two documents also name
  different signing variables (`APPLE_ID`… in the docs, an App Store Connect
  key in the workflow). The README says "desktop app is not published yet".
- **The logo is current; the colours are not.** The app icons
  (`desktop/build/icon.png`, `icon-dark.png`) and the mark on the connect
  screen are rendered from the owner's artwork in `brand/` (#322, last changed
  together on 2026-11-21), and `check-brand.mjs` already scans `desktop/src`.
  The connect screen's own colours, however, are hand-written: its button is
  the inherited green (`#2f7d4f`, dark `#4fa872`), the web app's legacy
  `--accent`. The web app's buttons have since moved to the design tokens
  (spec 019): `--color-primary` is raspberry (`#b3123f`, dark `#fb6178`) in
  `web/src/tokens.css`, so the connect screen already differs from the
  sign-in screen it leads to. #1152 (open, no priority) turns that primary
  colour into the mark's purple. Nothing ties the connect screen's colours to
  the tokens, so they drift further when #1152 lands.
- **The window is dark before the page paints** (`backgroundColor: '#191919'`
  in `createWindow`), even when the system is light: a light-mode user sees a
  dark flash on every launch.
- **The About box** is a plain message box with the name and version; it does
  not show the mark.

## Clarifications

### Session 2026-12-02

- Q: Signing? → A: Unsigned first; the wiki gives the steps to open it.
  Rejected: B, buy an Apple Developer account first (no warning on opening,
  $99 a year).
- Q: Release before or after #1152 (the purple brand colour)? → A: Now, in
  the web app's current colours; the check forces a follow-up when #1152
  lands. Rejected: B, #1152 first. No trial build before the first release
  (owner: "no trial"): the first release run is the first build.
- Q: How does a desktop release start? → A: Claude starts the desktop build by
  hand with a version number when the app has changed. Rejected: B, every
  server release also builds the app (ties two version numbers, a desktop
  release nobody needs on every merge); C, the owner pushes a tag.
- Q: An update notice in the app? → A: None for now. Rejected: B, the app says
  when a newer desktop release exists.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Download the app and open it on a Mac (Priority: P1)

The owner (and anyone they tell) goes to the repository's releases, finds the
desktop release, downloads the Mac disk image for their machine, drags the app
to Applications and opens it, following the wiki's steps past macOS's warning
about an unsigned app. The connect screen appears.

**Why this priority**: The issue exists because nobody can install the app.
This is the whole value.

**Independent Test**: On a Mac with Apple silicon, download the published
disk image, follow only the wiki's steps, and reach the connect screen.

**Acceptance Scenarios**:

1. **Given** a desktop release, **When** someone opens the releases page,
   **Then** they find one Mac download per processor type, a Linux AppImage
   and `.deb`, and a checksum file, under a release named for the desktop app,
   not the server.
2. **Given** a freshly downloaded unsigned app, **When** they follow the wiki's
   steps for their macOS version, **Then** the app opens, and from then on it
   opens with a plain double-click.
3. **Given** the server release is newer than the desktop release, **When**
   someone runs `install.sh` or the server checks for updates, **Then** they
   get the server release, never the desktop one.

---

### User Story 2 - The app looks like nigari (Priority: P1)

Everything the app shows on its own, before or around the workspace, carries
nigari's branding: the icon in the dock, Finder, Launchpad and the Linux menu,
the name everywhere, the disk image window, the connect screen's mark and
colours, the About box, and a window background that matches the system's
light or dark mode.

**Why this priority**: The owner asked for it, and a first release that looks
like the pre-rename app or like a blank Electron window undoes the brand work of #322.

**Independent Test**: Open the released app in light and dark mode and
compare each place in the list with the web app and `brand/`.

**Acceptance Scenarios**:

1. **Given** the app installed, **When** it sits in the dock, Finder,
   Launchpad, or a Linux application menu, **Then** it shows the mark from
   `brand/` and the name "nigari".
2. **Given** the connect screen, **When** it is shown in light or dark mode,
   **Then** its mark and accent colour are the ones the web app uses at the
   time of the release.
3. **Given** a light system appearance, **When** the app starts, **Then** the
   window does not flash dark before the page appears (and the reverse in dark
   mode).
4. **Given** Help → About this app, **When** it opens, **Then** it shows the
   mark, the name, the app's version and the connected instance.
5. **Given** the web app's brand colour changes later (#1152), **When** the
   repository's checks run, **Then** they fail until the desktop app's own
   colours follow.

---

### User Story 3 - Claude cuts a desktop release (Priority: P2)

When the app has changed, Claude starts the desktop build with a version
number, waits for it, and gives the owner the release link, as it does for
the Umbrel store build.

**Why this priority**: Needed for every release after the first; the first
can be cut the same way.

**Independent Test**: Start the build with a test version and see the release
appear with every file, or, without publishing, see the files built.

**Acceptance Scenarios**:

1. **Given** a version number not used before, **When** Claude starts the
   desktop build, **Then** the app carries that version (About box, file
   names) and a release with that version appears.
2. **Given** a version already released, **When** the build is started with
   it, **Then** it stops before building and says so.
3. **Given** a trial run without a version, **When** it finishes, **Then** it
   publishes nothing and leaves the built files for download from the run.

---

### User Story 4 - The documentation tells the truth (Priority: P2)

The wiki, the desktop README, the main README and the release text say what is
actually shipped: unsigned on macOS, how to open it on each supported macOS
version, which platforms exist, where to download it, and that signing comes
later if the owner adds the Apple secrets.

**Why this priority**: The documents today promise a signed app that does not
exist; whoever downloads it meets a warning the docs say they will not.

**Independent Test**: Read each document against the release that exists.

**Acceptance Scenarios**:

1. **Given** the wiki page, **When** someone with an unsigned download reads
   it, **Then** they find step-by-step instructions (with exact clicks) that
   get them past the warning, and a note that it is a one-time step.
2. **Given** the "Building it" table, **When** read, **Then** "Ever built" and
   "Signed" match reality.

### Edge Cases

- macOS calls the unsigned app "damaged" instead of "unverified": the wiki
  covers both messages.
- A Mac with an Intel processor downloads the Apple silicon image (or the
  reverse): file names say which is which in plain words.
- The owner later adds the Apple secrets: the same build signs and notarises
  with no further change, and the docs say which secrets are needed.
- A build fails on one platform: the other still finishes, and nothing is
  published unless both succeed.
- The desktop release must not become the release `install.sh` downloads,
  even for a moment.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: A desktop release MUST contain a Mac disk image for Apple
  silicon, one for Intel, a Linux AppImage, a Linux `.deb`, and a checksum file
  covering them all.
- **FR-002**: A desktop release MUST be started by hand with a version number,
  MUST give the app that version, MUST refuse a version already released, and
  MUST publish only when every platform built.
- **FR-003**: A desktop release MUST NOT be marked as the latest release and
  MUST be named so it cannot be mistaken for the server release.
- **FR-004**: A run without a version MUST build everything and publish
  nothing.
- **FR-005**: The app's icon on every platform MUST come from `brand/`, in the
  light and dark variants that already exist.
- **FR-006**: The connect screen's colours MUST match the web app's brand
  colours, light and dark, and a check MUST fail when they differ.
- **FR-007**: The window's background before the page appears MUST follow the
  system's light or dark appearance.
- **FR-008**: The About box MUST show the mark, the name, the version and the
  connected instance.
- **FR-009**: The Mac disk image MUST open to a window that shows the app
  icon and the Applications folder to drag it to, with the name "nigari".
- **FR-010**: The wiki MUST give exact steps to open the unsigned app on the
  macOS versions the app supports, for both warnings macOS may show, and MUST
  say what changes once signing exists.
- **FR-011**: The wiki, the desktop README, the main README and the release
  text MUST describe what is shipped (unsigned on macOS, Linux unsigned, no
  Windows), with the same signing variables the build uses.
- **FR-012**: The build MUST still sign and notarise without further change
  once the Apple secrets exist.
- **FR-013**: Claude's permission to start the build MUST be limited to that
  one build, as for the Umbrel store build (rule 54); the owner's go is still
  asked before each release.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: The owner installs the app on their own Mac from the release
  page in under 5 minutes, with only the wiki as help.
- **SC-002**: The first desktop release exists with all 5 files (4
  downloads + checksums), and `install.sh` still installs the newest server
  release afterwards.
- **SC-003**: In light and dark mode, 0 places the app shows on its own carry
  a colour or mark that differs from the web app and `brand/` (checked by the
  owner with screenshots, and by the repository's checks for colours).
- **SC-004**: 0 statements in the four documents contradict the published
  release.

## Assumptions

- The connect screen follows the web app's colour tokens **as they are at
  release time**: raspberry today. When #1152 changes them, the check of
  FR-006 fails until the desktop app follows, and that change is released
  as a new desktop version (owner, option A).
- The first version is `0.1.0`, the version in `desktop/package.json`; the
  desktop app keeps its own numbers, apart from the server's.
- No update mechanism inside the app (owner, 3A); a newer desktop release is
  found on the releases page.
- Windows stays out until a signing certificate exists.
- The app's behaviour is not changed beyond the branding items above; its
  connect, sign-in and window features are as `desktop-app.md` describes.
- No MCP tool, REST route, server code or translation is touched: the desktop
  app's own text is English and outside `t()` today. The plan's Surfaces
  table rules each surface in or out.
