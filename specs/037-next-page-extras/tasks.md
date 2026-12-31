---
description: "Tasks for spec 037: page extras in web-next/"
---

# Tasks: Page extras in the new frontend

**Input**: `specs/037-next-page-extras/` (spec.md, plan.md with R1–R8). Of the
[mockup](https://claude.ai/artifact/AvmrNSHa3FEpZP8rmBjxw7) only the history
frames (4 to 6) count; everything else is built as `web/` has it (FR-000).

**Tests**: requested by the spec (SC-001 to SC-006). Every new test is
mutation-checked: switch off the code it guards, rebuild, see it fail, restore.
Browser tests run on `withNextFixture` (`web/tests/fixture.mjs`) after
`cd web-next && npm run build` on the branch.

**Issues**: parent #1639 (sub-issue of #1211); tasks T001–T048 are #1640–#1687

**Delivery**: one pull request per slice (plan, Summary), named at each
checkpoint. Each ends with the gate, `/code-review`, CodeGraph `sync` and
`callers` on what it added. A visible one also shows its screen beside `web/`'s
on the same page (R2), gets a short `ux-ui-audit` (light and dark, 1280 and
390 px), its strings in de, es and nl, and its lines on #1215's "Wiki to write at
the switch".

## Format: `[ID] [P?] [Story] [surface] **Title.** Description`

## Phase 1: Setup: a restore never loses text (FR-005, R1)

**Independent Test**: restore a version made seconds ago, in the browser and over MCP, then restore the text from before.

- [x] T001 [backend] **A restore always saves the present text first.** `snapshotBeforeRestore` in `server/history.go`, called by `handleRestoreRevision` and `mcpRestoreRevision` (`server/mcp_history.go`): no two-minute limit, an empty page too, and a save that fails refuses the restore; no copy of a state a version holds already. `wiki/history-and-audit.md` says so. Closes #1638.
- [x] T002 [test] **Tests for the restore, both doors.** `server/history_test.go`: a version seconds old, back again at once, an empty page, a save that fails, never more than 50 versions.

**Checkpoint**: slice 1 pull request.

## Phase 2: User Story 1, first half: the page's head (P1) 🎯 MVP

**Independent Test**: make a page, type its title, press Enter and go on in the text; add an icon, cover, description and tag; reload and find them in both frontends.

- [x] T003 [P] [US1] [ui] **The head's pieces in the design system.** In `web-next/src/ui/`: title field, cover with its picker (gradients and upload), tag field with suggestions; the icon picker takes an uploaded picture where the caller allows it (R7). Catalogue with long text and README first.
- [x] T004 [US1] [ui] **The head on every page.** `web-next/src/pages/PageScreen.tsx` and `api.ts`: icon, cover, title, the row that offers what is missing, description, tags, on a document, a row's page, a database and both peeks. Tags follow `web/src/tagSuggest.ts` and `tags.ts`. A refused or failed save is said and what was typed stays; a title changed by somebody else does not overwrite one being typed; nothing to change for a reader.
- [x] T005 [US1] [ui] **The path in the top bar.** The pages above, each a link, as `web/` shows them; the title no longer stands there alone; the sidebar and tabs follow the title while it is typed.
- [x] T006 [P] [US1] [i18n] **Strings of the head** in `web-next/src/locales/{de,es,nl}.json` with `web/`'s wording; missing upload errors in `web-next/src/serverErrors.ts`.
- [x] T007 [US1] [test] **Browser tests of the head.** `web/tests/next-page-head.mjs`: the independent test, a database, a row in a peek, a reader, a failed save, a file too large, keyboard, touch at 390 px.
- [x] T008 [US1] [perf] **Measure opening a page.** Before and after on the sample instance (SC-005), and the first load within its budget. A missed figure stops the merge. Measured 2026-12-31: a document about 25 ms slower, accepted by the owner (`docs/decisions.md`).

**Checkpoint**: slice 2 pull request.

## Phase 3: User Story 1, second half: the menu and top bar (P1)

**Independent Test**: do everything the menu offers on a document, a row's page and a database, by keyboard and on a phone.

- [ ] T009 [US1] [ui] **One list of page actions.** `web-next/src/actions/page.ts`: each action names the menus it stands in (R6); the page's ⋯ is drawn from it, with description, comments, full width and Move to trash now, and the rest as their slices arrive.
- [ ] T010 [US1] [ui] **Favourite and private in the top bar.** As `web/` has them; on a narrow screen they step into the menu; a page says that it is private and to whom (US3.4).
- [ ] T011 [US1] [ui] **Full width.** The page's `_fullWidth` value, documents only, shown in both frontends (FR-003).
- [ ] T012 [US1] [ui] **Move to another workspace.** In the sidebar's page menu, to workspaces the person may write in, after being told what changes for who can see it (FR-004); `moveToWorkspace` leaves `PAGE_LEFT_OUT`.
- [ ] T013 [P] [US1] [i18n] **Strings of the menu and top bar** in `web-next/src/locales/{de,es,nl}.json`.
- [ ] T014 [US1] [test] **Browser tests of the menu.** `web/tests/next-page-menu.mjs`: the independent test, a reader, a peek, 390 px; the list compared with `web/`'s by `web/scripts/check-content-actions.mjs`.

**Checkpoint**: slice 3 pull request.

## Phase 4: User Story 2: looking back and restoring (P1)

**Independent Test**: change a page twice, open its history, look at the oldest version, restore it, then restore the state from before.

- [ ] T015 [US2] [backend] **A version is read as the page would show it.** `handleGetRevision` answers the body converted to the instance's shape; `handleListRevisions` says whether a person or an agent wrote, from one function with `mcpPageHistory` (R3).
- [ ] T016 [P] [US2] [test] **Go tests for reading versions.** An old version on a converted and an unconverted instance, person and agent on both doors, a page the caller may not read.
- [ ] T017 [US2] [ui] **A body drawn without a connection.** The editor's blocks read-only from a given body (R4): no live document, no save, no comments; an embedded database's place says that a version does not hold its content (FR-006).
- [ ] T018 [US2] [ui] **The history screen.** Version history in the page's and a row's menu opens it over the window, from a peek too: versions by day with time, author and agent mark, the chosen one beside them; arrow keys, previous and next; on a phone two steps. No versions, and one removed meanwhile, each say so.
- [ ] T019 [US2] [ui] **Restoring from it.** The question names the time, says that the present text is kept first, and that the title stays where the version had another (R5); not offered to a reader.
- [ ] T020 [P] [US2] [i18n] **Strings of history** in `web-next/src/locales/{de,es,nl}.json`.
- [ ] T021 [US2] [test] **Browser tests of history.** `web/tests/next-history.mjs`: the independent test within four steps (SC-003), a version of the old editor, a second person with the page open, a reader, keyboard, 390 px.

**Checkpoint**: slice 4 pull request (the core of #819, which stays open for the rest).

## Phase 5: User Story 3: sharing a page (P1)

**Independent Test**: share a page with a password and an expiry, open it signed out on a phone, stop sharing, and find the link dead.

- [ ] T022 [US3] [ui] **The share panel.** From the globe, and a row's menu: link and copy, expiry, password, new link, stop, by the rules of `wiki/sharing.md`; a live link is replaced only after a question (FR-007); a browser that cannot copy shows the address to select; a reader sees what holds.
- [ ] T023 [US3] [ui] **A shared page is marked** in the top bar and the sidebar.
- [ ] T024 [US3] [backend] **The public page shows every block of the new editor.** Each kind checked through the share link on a converted instance, and what is missing repaired (FR-008); nothing else of the workspace reachable.
- [ ] T025 [P] [US3] [i18n] **Strings of sharing and its errors** in `web-next/src/locales/{de,es,nl}.json`.
- [ ] T026 [US3] [test] **Tests of sharing.** `web/tests/next-share.mjs`: the independent test, a page already shared, a reader, 390 px; Go for the public page's blocks. `/security-review` before the pull request.

**Checkpoint**: slice 5 pull request.

## Phase 6: User Story 4, first half: a workspace's templates (P2)

**Independent Test**: save a page as a template, look at it in the gallery, make a page from it.

- [ ] T027 [US4] [ui] **Save as template, and Templates in the sidebar.** For a page and a database; the section, its order and its menus by `wiki/templates.md`; a template can be edited, turned back into a page, and trashed with Undo (FR-010); `saveAsTemplate` leaves `PAGE_LEFT_OUT`.
- [ ] T028 [US4] [ui] **The gallery.** From the section's + and `T`: found by name, description and tag, a preview, and a page made from it that opens; a template trashed meanwhile says so; a database of thousands of rows previews its first ones.
- [ ] T029 [P] [US4] [i18n] **Strings of templates** in `web-next/src/locales/{de,es,nl}.json`.
- [ ] T030 [US4] [test] **Browser tests of templates.** `web/tests/next-templates.mjs`: the independent test, a database as template, Undo, a reader, keyboard, 390 px.

**Checkpoint**: slice 6 pull request.

## Phase 7: User Story 4, second half: a database's templates (P2)

**Independent Test**: save a row as a template of its database and make a row from it, in a filtered view.

- [ ] T031 [US4] [ui] **New offers the templates.** On a database's page and in a document: an empty row and each template, to use, edit, duplicate and trash; the new row gets what the view's filters ask for.
- [ ] T032 [US4] [ui] **Editing a database's template.** Save as template in a row's menu; the template opens in a dialog over the database, or as a page that says whose it is and leads back; `saveAsTemplate` leaves `ROW_LEFT_OUT`.
- [ ] T033 [P] [US4] [i18n] **Strings of a database's templates** in `web-next/src/locales/{de,es,nl}.json`.
- [ ] T034 [US4] [test] **Browser tests of a database's templates.** `web/tests/next-database-templates.mjs`: the independent test, a document, a reader, keyboard, 390 px.

**Checkpoint**: slice 7 pull request.

## Phase 8: User Story 5: in and out (P2)

**Independent Test**: import a Notion export and find its pages in the sidebar; download the page as Markdown and as a web page, and print it.

- [ ] T035 [US5] [ui] **Import.** Markdown and ZIP from the page's menu, landing where `wiki/import-export.md` says; it shows that it runs, how many pages were made and entries skipped, or why it stopped.
- [ ] T036 [US5] [ui] **Export and print.** Markdown, web page and print from the page's, the sidebar's and a row's menu, the same files as today (FR-012), for a reader and from a phone; `exportMarkdown` and `export` leave the left-out lists. Checked in the desktop app's window rules.
- [ ] T037 [P] [US5] [i18n] **Strings of import and export and their errors** in `web-next/src/locales/{de,es,nl}.json`.
- [ ] T038 [US5] [test] **Browser tests of import and export.** `web/tests/next-import-export.mjs`: the independent test, a ZIP over the limits, no workspace to write in, files equal to `web/`'s, 390 px.

**Checkpoint**: slice 8 pull request.

## Phase 9: User Story 6: files (P2)

**Independent Test**: open a PDF from a page, from a row's files property and from the list; filter the list to one type and go to a file's page.

- [ ] T039 [US6] [ui] **The PDF viewer.** Over the page, with Download and Close, from a file block and a files property; other files as today.
- [ ] T040 [US6] [ui] **Files below a page.** From the sidebar's page menu: size, date and page, filters by name, page and type, number and total size, drawn in steps for several thousand; built so that the workspace's list (group 5) uses it (FR-013); `filesInSubtree` leaves `PAGE_LEFT_OUT`.
- [ ] T041 [P] [US6] [i18n] **Strings of files** in `web-next/src/locales/{de,es,nl}.json`.
- [ ] T042 [US6] [test] **Browser tests of files.** `web/tests/next-files.mjs`: the independent test, a file on no page, a list of thousands, keyboard, 390 px.

**Checkpoint**: slice 9 pull request; both left-out lists are empty (FR-002).

## Phase 10: User Story 7: structure panel and raw trail (P3)

**Independent Test**: open the structure panel on a page with sub-pages, a file and a link to it; follow each; add a note to the raw trail.

- [ ] T043 [US7] [ui] **The structure panel.** On `ui/SidePanel`, sharing its place with the comments (R8): pages above, sub-pages, files here and below, pages that link here; open from page to page; a sheet on a phone.
- [ ] T044 [US7] [ui] **The raw trail.** At the foot of a document or row, one closed line as in `web/`: notes with time and author, one can be added, none changed; new ones arrive live.
- [ ] T045 [P] [US7] [i18n] **Strings of the panel and trail** in `web-next/src/locales/{de,es,nl}.json`.
- [ ] T046 [US7] [test] **Browser tests of the panel and trail.** `web/tests/next-structure-trail.mjs`: the independent test, a linking page the person may not read, a reader, keyboard, 390 px.

**Checkpoint**: slice 10 pull request.

## Phase 11: Polish

- [ ] T047 [P] [wiki] **What the wiki has to say at the switch.** #1215's "Wiki to write at the switch" complete for these screens; `docs/decisions.md` for what the slices decided.
- [ ] T048 [test] **The whole at once.** SC-001 to SC-006 on the wiki's sample instance, every page beside `web/`'s; what fails becomes an issue under the epic.

**Checkpoint**: with slice 10's pull request.

## Dependencies

- Phase 1 stands alone. Phase 2 before Phase 3, and Phase 3 before every later one: they add to its menu and top bar.
- T015 and T017 before T018. T027 before T028. T022 before T023.
- US2 to US7 are otherwise independent of each other.

## Parallel opportunities

- T003 beside T006; T015 and T016 beside T017; T039 beside T040.
- Each slice's translations once its strings are fixed (a Sonnet helper's work).

## Implementation strategy

The MVP is slices 2 and 3: a page that can be named, dressed and acted on where
it is read. Every later slice adds to its menu and is mergeable on its own.
