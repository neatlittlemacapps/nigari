# Working on nigari

nigari is a self-hosted workspace for documents and databases, open to people
and agents alike: one Go binary, one SQLite file, the React frontend embedded.
These instructions are for every coding agent that opens this repository.

## This project is documented in nigari — use it at every step

When the instance below is reachable (a local session), use it as described.
A cloud session cannot reach `localhost:8420`: skip the `working_on`/`note`
calls and put what they would have carried in the commit body or the pull
request instead.

Decisions and documentation live at http://localhost:8420, workspace
**Workspace** (`f6526406952b1c9b154760df965df59a`), reachable over MCP. Work
status lives on the GitHub Projects board (see "How work flows").

- **Before starting anything that takes more than a moment:**
  `working_on(page_id, agent, label, note)`, and `done: true` when finished.
  Label the task's GitHub issue `in-progress` at the same time; the board
  follows (see "How work flows").
- **While working:** `note(page_id, text)` for what a write-up loses — the
  approach you dropped, the surprise, why not the obvious road. One line,
  written as it happens.
- **Decisions go in `docs/decisions.md`, with the reasoning, including the
  options rejected** (newest first). A decision explained only in chat is lost
  when the chat is. The repository, not the workspace, because cloud agent
  sessions cannot reach a local instance, and every agent can reach the repo.
- **Read first.** `search` and `get_page` are cheap; a second page about
  something that already has one is worse than none.
- **The workspace has its own rules** — `get_workspace()` returns them and they
  outrank this block.

## Read the code through CodeGraph first

A cloud session starts with a code graph of the checkout (`.claude/hooks/codegraph.sh`).
Use it at every step that needs to know how the code works, from `/speckit-specify` to
the last fix: `codegraph explore`, `impact`, `callers` (or the `codegraph_explore` MCP
tool) before grep or reading files, then the source itself. Plans record what it found
(their **CodeGraph** section, enforced by `check-surfaces.mjs`), and so does every pull
request (its `## CodeGraph` section, enforced by the "CodeGraph section" check). How:
`.claude/rules/codegraph.md`. On a computer without `.codegraph/`, skip it.

## Principles — a change that breaks one is wrong, however well it works

- **One binary, no external services.** No database server, cache, queue or
  object store. `CGO_ENABLED=0` must keep building.
- **English source.** Code, comments and UI text are English; the UI text is
  also the translation key. German anywhere in the source fails the build.
- **Derive, do not remember.** Anything that can be checked against the code is
  checked by a script in `web/scripts/check-*.mjs`. When you add a rule that
  matters, add the check that enforces it.
- **Agent parity.** Whatever a person can do in the interface, an agent can do
  over MCP, with the same checks — unless it is on the deliberate closed list
  (`not_available_via_mcp` in `server/mcp_workspace.go`).
- **Comments explain why.** The codebase explains its reasoning in comments,
  including the bug a rule exists to prevent. Keep that style.

## Layout

| Path | What lives there |
| --- | --- |
| `main.go` | Entry point; embeds `web/dist` |
| `server/` | Everything server-side, one package. Routes in `server.go` |
| `server/mcp.go` | MCP transport, the `mcpTools` list, the `mcpCall` dispatcher and its gates |
| `server/mcp_*.go` | MCP tools by domain (pages, db, schema, history, workspace…) |
| `server/workspaces.go` | `canRead`, `canWrite`, `credentialMayEnter` — the permission gates |
| `web/src/` | React 18, Mantine, BlockNote, Yjs. `i18n.ts` (`t()`), `format.ts` (all dates and numbers) |
| `web/src/locales/` | `de.json` and `nl.json` (required), `es.json` (reported) |
| `web/scripts/` | The check gate, icon build, wiki screenshots |
| `web/tests/` | Playwright regressions against a throwaway instance |
| `wiki/` | User documentation, checked against the code |
| `desktop/` | Electron shell around a server you run |

## Commands

```sh
make build                                   # frontend + backend, frontend embedded
NIGARI_DATA=/tmp/nigari-dev NIGARI_ADDR=:8420 go run .   # backend for development
cd web && npx vite                           # frontend dev server
go test ./...                                # Go tests
cd web && npm run check                      # tsc + every check-*.mjs (also runs inside npm run build)
npm test --prefix web/tests                  # browser regressions (needs Playwright, see web/tests/README.md)
scripts/agent-gate.sh                        # what an agent must pass before it stops
```

## Every change touches its surfaces — and the list of surfaces grows

A capability is something a person or agent can do (rename a page, add a
property, share a view). When you add or change one, go through every surface
and either change it or state why it does not apply. The full list is the
registry, `.specify/memory/surfaces.md`; every plan's Surfaces table has a row
for each entry, and `check-surfaces.mjs` fails a plan that skips one. The core
nine, which the registry starts from:

1. **Domain logic and gates** — permission (`canRead`/`canWrite`), workspace
   gate (`credentialMayEnter`), validation, `audit(...)`, `fireWebhook(...)`.
2. **REST route** in `server.go`, behind the right middleware (`auth`,
   `sessionOnly` for anything administrative).
3. **MCP tool** — same checks as REST, in the tool's own path. Returned page
   content goes through `wrapUntrusted`. Read scope may not mutate.
4. **UI** — the component, light and dark, keyboard path.
5. **Translations** — every new string through `t('…')`, German, Spanish and Dutch in
   `de.json`, `es.json`, `nl.json`.
6. **Wiki** — the page that describes the screen or tool; `mcp-tools.md` for
   tools; retake screenshots the change makes stale.
7. **Tests** — Go tests for logic and gates (MCP via `callTool`), a Playwright
   spec for interaction bugs.
8. **Performance** — new queries are indexed; nothing scans every page per
   request.
9. **The manifest** — `capabilities.json` names every route and MCP tool and
   says what agents may do with each capability. `check-parity.mjs` fails on a
   route or tool it does not know, and on a closed capability a token can
   reach. A new parity gap must be named there and `gapBudget` raised in the
   same pull request, where a reviewer sees it. `parity_property_test.go`
   checks that REST and MCP agree on access; add a pair of acts for a new
   capability.

Beyond these, the registry holds the concepts later features have to respect:
today the **design system** (spec 001: build from `web/src/ui/` and tokens, no
new literals) and **storage budgets** (spec 002: benchmark a new hot-path query
against its p95 budget).

**When a feature introduces such a concept, add it to the registry in the same
pull request** — with what a later feature has to check against it — so the next
plan answers for it without anyone having to remember. Think about it at
`/speckit-specify` already: a request that brings a new concept (a component
layer, a budget, a credential type, an event) is a request to extend the list.

The history of this repo shows what happens when a surface is skipped: checks
added on the REST side and missing on the MCP side, found later one by one.

## Definition of done

- `scripts/agent-gate.sh` passes (Go tests for touched packages, `npm run check`).
- Every surface above is changed or explicitly ruled out in the pull request.
- The pull request links its issue (`Closes #N`) and explains why the change
  was needed, not only what it does.
- The pull request has a `## CodeGraph` section saying which graph queries ran
  and what they found (`.github/pull_request_template.md`). A project thread
  clones after its session starts, so it runs `.claude/hooks/codegraph.sh`
  itself first.

## How work flows

- Features go through Spec Kit: `/speckit-specify`, `/speckit-clarify`,
  `/speckit-plan`, `/speckit-tasks`, then `/speckit-implement`. Specs live in
  `specs/NNN-name/`; the constitution is `.specify/memory/constitution.md`.
  Agents start these skills themselves (owner, 2026-11-24): their
  `disable-model-invocation` flag is removed, so a Spec Kit upgrade that
  brings it back must drop it again. The owner's go before a spec starts
  still applies.
- **Specs stay lean** (constitution IV, owner 2026-11-06). A spec or plan holds
  what the code cannot tell: intent, requirements, decisions with the options
  turned down. It does not copy what the code graph regenerates (file lists,
  caller inventories, counts, pasted output), and a plan file with nothing of
  its own (`research.md`, `data-model.md`, `contracts/`, `quickstart.md`) is
  not written.
- `tasks.md` is the source of truth for tasks. Issues on the board mirror it and
  are created only by `/speckit-github-taskstoissues`, as sub-issues of the
  feature's issue, titled `T001: …`, with the task's `surface:*` label. Then
  write `**Issues**: parent #N` in `tasks.md` (`check-tasks.mjs` enforces it).
- **Nobody moves cards.** `board-sync.yml` derives every issue's Status:
  closed → Done, an open PR that closes it → In review, label `in-progress` →
  In progress, label `spec` → Spec, a task of a feature → Ready, else Backlog.
  A task ticked in `tasks.md` on `main` closes its issue. So: label
  `in-progress` when you start, tick the task in the PR that does it, and list
  every task issue it finishes as `Closes #N` (closing the feature issue does
  not close its sub-issues).
- **Priority lives on the board.** The board's Priority field is copied onto
  the issue as `priority:1`/`2`/`3` by the same sync (nightly, or Run
  workflow); read priority from those labels, and never set one by hand —
  the next sync overwrites it.
- **Work goes by Priority** (owner, 2026-11-03). Whatever the owner gives P1
  goes first, feature or bug. A bug that is **breaking** is P1 too: label it
  `bug` and `breaking` when you file it, and the board sync sets its Priority
  to P1. Any other bug keeps the priority the owner gives it and waits its
  turn. Breaking: data is lost, nigari does not start, or a core task
  (editing, saving, signing in) cannot be done.
- Small fixes can skip the spec: an issue, a branch, a pull request.
- **One bug for each feature** (owner, 2026-11-26): after a feature pull
  request merges, fix and close at least one open bug, in its own small pull
  request, before the next feature. The backlog grew faster than it shrank.
- **A bug found while working gets an issue at once** (owner, 2026-10-30),
  and when its turn comes it is fixed in its own small pull request, not
  folded into a feature. Its place in the queue is its Priority; it is raised
  to P1 automatically only when it is breaking (above). The 2026-10-30 "bugs
  before features" order was replaced on 2026-11-03.
- **A bug found while working on an epic is part of that epic** (owner,
  2026-11-27: "bugs appearing when fixing a specific bug epic should be part
  of the epic"). It still gets its issue at once, as a sub-issue of the
  epic's issue, and it is fixed within the epic's work: in the pull request
  that found it, or in the epic's next one, not left in the general queue.
  An epic labelled `p1-bugs` makes its bugs P1 (owner, 2026-12-08, for
  #1215): add the bug as a sub-issue of the epic or one of its steps first,
  then label it `bug`, and the board sync sets its Priority.
  Such a fix counts toward "one bug for each feature". A bug found outside
  any epic keeps the rule above.

## Commits

Commits in this fork are authored by the agent that made them (git's own
`user.name`/`user.email` in the session, e.g. `Claude <noreply@anthropic.com>`),
with a `Claude-Session:` trailer, so the history shows who wrote what. The
fork's CI skips the CLA check. Upstream's CLA bot does match the commit author
to a signature, and an agent's address belongs to no GitHub account: anything
offered to upstream (`saltmd/salt.md`) is re-committed with the owner as author
first (`neatlittlemacapps`,
`60575307+neatlittlemacapps@users.noreply.github.com`).

The subject line is a sentence that says what changed, readable without the
diff ("A board refuses a grouping it cannot make columns from"). The body says
why it was wrong before. Pull requests to upstream (`saltmd/salt.md`) need a
signed CLA and, for anything large, an issue first.
