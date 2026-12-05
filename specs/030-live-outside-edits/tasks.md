---
description: "Tasks for spec 030: an outside write reaches open editors as a live change, applied by one open editor"
---

# Tasks: An outside edit arrives live in open editors

**Input**: `specs/030-live-outside-edits/` (spec.md, plan.md, research.md R1–R7,
contracts/collab-socket.md). No mockup: nothing visible changes.

**Tests**: The spec's success criteria are measured, so tests are part of the
tasks:

- Go tests for every door, plus the refusals;
- a check script for the diff;
- a Playwright spec for the live behaviour and its timing.

**Issues**: parent #26; tasks T001–T023 are #1183–#1205

**Delivery**: one pull request from `claude/upbeat-pascal-k47n84`. US1 and US2
share every server piece, so they ship together. US3 is today's path, kept and
tested.

## Format: `[ID] [P?] [Story] [surface] Description`

## Phase 1: Foundations (blocking)

- [x] T001 [backend] `server/upgrade_steps.go`: step 8 `liveDocGenerations`. It adds `pages.live_gen` and `pages.doc_base` (`INTEGER NOT NULL DEFAULT 0`) through `ensureColumn`, then runs `UPDATE pages SET live_gen = doc_gen, doc_base = doc_gen`. Write the fixture `server/testdata/upgrade/step-7.db` the way the earlier fixtures were written. Add a case to the upgrade test showing a page with `doc_gen = 3` comes out with `live_gen = doc_base = 3`. Comment the columns' meaning from research R4.
- [x] T002 [backend] `server/collab.go` `resetYjsDoc`: in the same locked section that deletes the live document, also run `UPDATE pages SET doc_base = doc_gen, live_gen = doc_gen WHERE id = ?`, and empty the room's outside-write queue (T004). Its comment says it is now the fallback and the path for trash and delete, and that outside writes call `outsideWrite`.
- [x] T003 [backend] `server/docgen.go` `materializeGuard` and its caller `handleUpdatePage` in `server/pages.go`:
  - `gen = doc_gen` is written.
  - `doc_base ≤ gen < doc_gen` gets `409` with the code `doc_catching_up`. Nothing is written and `keepRefusedCopy` is not called.
  - `gen < doc_base` gets `doc_replaced` plus the copy, as today.
  - `replaced=1` and the no-`gen` legacy branch are unchanged.

  Rewrite the long comment at the top of `docgen.go` for the live path (R4's table). Go tests in `server/docgen_test.go`: one per branch, including the refusal that keeps no copy.
- [x] T004 [backend] `server/collab.go`: add `func (s *Server) outsideWrite(pageID, before string)`. It is called after the door's statement has replaced the content and moved `doc_gen`.
  - It reads `content, doc_gen` and appends `{gen, before, after}` to the room's queue.
  - With no room, or a room with no connection whose user passes `canWrite` (checked outside `room.mu`, research R3), it calls `resetYjsDoc` and returns.
  - Otherwise it picks the applier and sends the queue head as `{"outside":{gen,before,after}}` (contract), unless a pair is already in flight. It then starts a 5-second timer for that gen.
  - Never hold `room.mu` across a database call.
- [x] T005 [backend] `server/collab.go` `handleCollab`: read text frames from the client.
  - `{"applied":n}` from the room's applier, where `n` is the queue head: update `live_gen` (`WHERE live_gen < n`), pop the head, broadcast `{"gen":n}` to every connection under `room.mu` (it follows the update frames already relayed), then send the next pair if there is one.
  - `{"applyFailed":n}` under the same rule: `resetYjsDoc`.
  - Any other sender or `n`: ignore it.
  - Timer fired with the gen still at the head: `resetYjsDoc`.
  - In `collab.leave`, the applier leaving with a non-empty queue: `resetYjsDoc`.
- [x] T006 [backend] `server/collab.go` `handleCollab` join:
  - Accept `doc_base ≤ want ≤ doc_gen`; anything else gets the 4001 as today.
  - Seeding (`isNew`) still needs `want = doc_gen`.
  - The hello carries `gen: live_gen`.
  - If `live_gen < doc_gen` and the room's queue is empty (a restart lost a pending write), call `resetYjsDoc` before loading, outside `room.mu`, then continue.

  Update the comment block above the check.

## Phase 2: User Story 1 — an agent's edit appears while I keep typing (P1)

**Goal**: one door (MCP `write_content`) goes live end to end. The person's cursor, selection, undo history and typing in other blocks are kept.

**Independent test**: Type into paragraph 1 while an agent edits paragraph 5 over MCP. The change shows, and nothing reloads.

- [x] T007 [P] [US1] [ui] `web/src/outsideWrite.ts` (new, pure, no React):
  - `planOutsideWrite(before, after, live)` returns the steps (`insert`, `remove`, `replace` of top-level blocks, each anchored to a live block id) and `conflict: boolean`.
  - Match by block id first, then by equal content in order (LCS) for blocks without an id match (R1).
  - A block that the write changed and whose live content differs from `before` is a conflict (R7).
  - Blocks the write did not change produce no step.
  - The header comment gives the reasons from R1 and R7.
- [x] T008 [P] [US1] [test] `web/scripts/check-outside-write.mjs` (new), added to `check` in `web/package.json`. Cases:
  - a changed word keeps every other block's id;
  - an append adds one step at the end;
  - a Markdown rewrite with new ids matches unchanged content and touches only the changed blocks;
  - a live-only new block (unsaved) is left alone;
  - typing in a changed block sets `conflict`;
  - a removal;
  - a 3,000-block page plans in under 50 ms.

  Mutation-check: the content fallback and the conflict test each fail with their fix taken out.
- [x] T009 [US1] [ui] `web/src/collab.ts` `NigariProvider`:
  - The hello's `gen` sets `this.gen`.
  - `{"gen":n}` sets `this.gen = n` and calls a new `onGen` callback.
  - `{"outside":…}` calls a new `onOutside(gen, before, after)` callback, which answers `{"applied":gen}` or `{"applyFailed":gen}` through a new `sendText`. That answer is sent after the update frames, which the doc's `update` listener has already sent synchronously.
  - Comments say why the order matters (contract).
- [x] T010 [US1] [ui] `web/src/components/Editor.tsx` `CollabEditor` (wiring only, the logic stays in `outsideWrite.ts`).
  - `onOutside`:
    1. Read `editor.document`.
    2. Plan the change with `planOutsideWrite`.
    3. On a conflict, file the current document as a kept copy first: `api.updatePage` with `{materialize: true, gen, replaced: true}`.
    4. Apply the steps in one `editor.transact(tr => { tr.setMeta('addToHistory', false); … })` using `insertBlocks`/`removeBlocks`/`updateBlock`.
    5. Answer `applied`, or `applyFailed` on any thrown error.
  - The autosave `flush`: on `doc_catching_up`, keep `dirty` and flush again when `onGen` fires, with no toast and no `replaced()`.
- [x] T011 [US1] [backend] `server/mcp_pages.go` and `server/mcp.go`: the three MCP content doors (`write_content` modes, replace, prepend/append) read `before` with the same statement's page id before their update, and call `outsideWrite(pageID, before)` in place of `resetYjsDoc`.
- [x] T012 [US1] [test] `server/outside_write_test.go` (new), with a fake socket client from the existing collab test helpers:
  - a writer in the room gets `outside` with the right before/after, and does not get the 4001;
  - after `applied`, every connection gets `{"gen"}` and `live_gen` moves;
  - a reader-only room gets the reset (refusal);
  - `applied` from a non-applier is ignored (refusal);
  - a timeout resets;
  - the applier leaving resets;
  - `applyFailed` resets;
  - a restart with `live_gen < doc_gen` resets on join;
  - a join with `doc_base ≤ gen < doc_gen` is let in, and one below `doc_base` gets the 4001.

  Send `write_content` in both protocol eras through `mcpRequest`.
- [x] T013 [US1] [test] `web/tests/live-outside-edit.mjs` (new), added to the `test` script in `web/tests/package.json`:
  - type into paragraph 1 continuously while `write_content` (replace) changes paragraph 5;
  - assert no reload (a `window` marker survives), the typed text is intact, the caret is still in paragraph 1, and the new word shows within 2 s (SC-002);
  - press undo and check it removes the person's typing, not the agent's word;
  - open a second editor in the side peek and check it shows the change once (FR-005);
  - after the editors settle, `get_page` equals both editors' text (SC-004).

## Phase 3: User Story 2 — every outside write behaves the same way (P1)

**Goal**: The remaining doors go live, and no door calls `resetYjsDoc` directly.

**Independent test**: With a page open, run each kind of outside write. None of them reloads the editor.

- [x] T014 [P] [US2] [backend] `server/pages.go` (REST content `PATCH` without `materialize`) and `server/cap_edits.go` (find-and-replace): read `before`, call `outsideWrite`.
- [x] T015 [P] [US2] [backend] `server/history.go` and `server/mcp_history.go` (restore over REST and MCP): read `before`, call `outsideWrite`.
- [x] T016 [P] [US2] [backend] `server/mdimport.go` (import or append into an existing page) and `server/embedviews.go` (an embed's views written into the document): read `before`, call `outsideWrite`.
- [x] T017 [US2] [test] `server/outside_write_test.go`: `TestEveryOutsideWriteDoorGoesLive` calls each door from T011, T014, T015 and T016 against a room with a writer, and asserts an `outside` message and no 4001. A source scan fails if any file other than `collab.go` calls `resetYjsDoc` for a body write; trash and delete are named as the allowed callers with their reason.
- [x] T018 [US2] [test] `web/tests/live-outside-edit.mjs`: add a whole-page rewrite (`write_content` mode `replace` on the whole body: unchanged blocks keep their DOM node) and a revision restore over REST. Both must not reload.

## Phase 4: User Story 3 — nobody has the page open (P2)

**Goal**: Today's path still works.

**Independent test**: Write a page with no editor open, then open it. The new content shows.

- [x] T019 [US3] [test] `server/outside_write_test.go`: with no room, a write resets, sets `live_gen = doc_base = doc_gen`, and the next join gets `isNew` and seeds from the new body. The Playwright spec opens a page written while closed and shows the new text.

## Phase 5: Surfaces and documents

- [ ] T020 [P] [backend] `.specify/memory/surfaces.md`: add the row **Outside writes** (tag `backend`, since 2026-12-04, introduced by spec 030) with the plan's "New concepts" text. Add its row to this plan's Surfaces table in the same commit.
- [ ] T021 [P] [wiki] Remove the claim that open editors reload on an agent's write, and describe the live path and the fallback:
  - `wiki/editor-blocks.md` ("An agent writing into the page…");
  - `wiki/collaboration.md` (the list of what reloads an open editor, and the note near "people's keystrokes");
  - `wiki/mcp-tools.md` and `server/mcp*.go` (the `write_content` description);
  - `docs/what-it-does.md` ("Not built yet: such an edit still reloads").

  Write it plainly, and keep the known limit from R7.
- [ ] T022 [P] [wiki] `docs/decisions.md`: a 2026-12-04 entry for spec 030 covering R1 (block diff, not converge), R2 (`addToHistory`), R4 (two persisted numbers) and R6 (the fallback), each with its rejected options.
- [ ] T023 [test] Run `scripts/agent-gate.sh`, the new Playwright spec, and `web/tests/rules-proposal.mjs` and the existing collab specs (text search on `/collab` and `4001` under `web/tests/`). Run `codegraph sync`, then `codegraph callers resetYjsDoc` (expect only trash/delete and `collab.go`) and `codegraph callers outsideWrite` (expect the 10 doors). Write the result in the pull request's `## CodeGraph` section.

## Dependencies

- T001 → T002, T003, T006.
- T004 → T005 → T011.
- T007 → T010.
- T009 → T010.
- US1 (T007–T013) comes before US2 (T014–T018): US2 reuses `outsideWrite` and the frontend applier unchanged.
- T014, T015 and T016 run in parallel: different files.
- US3 (T019) needs T002 and T006 only.
- Phase 5 comes last. T023 is the gate.

## Parallel examples

- After T006: T007 and T008 (frontend, pure) run while T011 is done on the server.
- US2: T014, T015 and T016 together.
- Phase 5: T020, T021 and T022 together.

## Implementation strategy

1. Do Phase 1 first. US1 then proves the whole path through one door, MCP `write_content`, since that is the case #26 names.
2. US2 is mechanical once US1 holds. It could be handed to a Sonnet helper, with the result reviewed before commit (`.claude/rules/claude-code.md`).
3. One pull request for everything, because a half-live state (some doors live, others still resetting) is consistent but confusing to describe in the wiki.
4. Reviews before the pull request is offered:
   - `/code-review`;
   - `/security-review`, because the collab socket gains client messages and the applier pick is a `canWrite` gate;
   - no `ux-ui-audit`, because nothing visible changes.
