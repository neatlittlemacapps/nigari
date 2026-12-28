# CodeGraph: the code graph of this repository

A cloud session starts with a graph of the code built for the current checkout
(`.claude/hooks/codegraph.sh`; why, in `docs/decisions.md`). It holds the
functions, types, routes, imports and calls of the Go server and the frontend,
and the call paths between them, in `.codegraph/codegraph.db`: local to the
machine, never committed. The SessionStart message says whether it was built,
synced or already current. On a person's own computer it exists only if they
ran `codegraph init` themselves; no `.codegraph/` means skip this file.

Use it as a coding tool, not a curiosity:

- **While specifying and planning, too** (owner, 2026-11-02: "You should use
  codegraph also whilst speccing"). A spec's context, a plan's inventory and
  its Surfaces table come from the graph first (`codegraph explore`, `impact`,
  `callers` on the code the feature touches), then text search for strings.
  The plan says what the graph found. Spec 010's first draft skipped this and
  missed spec 001's planned menu batch and the raw-button ratchet.

- **Before a change that reaches past one function**, ask the graph how the
  area works: the MCP tool `codegraph_explore` (if it shows only as a name,
  load it with tool search), or the same from the shell, `codegraph explore
  "<symbols or question>"`. One call returns the source of the relevant
  symbols, the call paths between them and a blast radius.
- **Callers and impact over text search.** `codegraph callers <symbol>`,
  `codegraph callees <symbol>`, `codegraph impact <symbol>`, and
  `git diff --name-only | codegraph affected --stdin` for the tests a change
  reaches. A grep finds the word; the graph finds the call, including the
  hops grep cannot see (a component rendered, a callback, a REST route and
  its handler). This is what keeps a change from missing a surface: the MCP
  path beside the REST path, the second caller of a gate.
- **A hook holds you to it** (owner, 2026-12-28; `.claude/hooks/graph-first.mjs`).
  Edit and Write on a code file are refused until the graph was asked about
  that file in this session: by a query that names it, or an answer that shows
  it. What a shell command changed is found right after it, and until the graph
  was asked about those files nothing can be committed or finished. After the
  conversation is compacted it starts over. It sees that you asked, not that
  you used the answer: that part is still yours. Never write a file through the
  shell to get past a refusal.
- **While carrying out tasks, too** (owner, 2026-11-02). Before editing a
  component or function, `codegraph_explore` it (its source, callers and
  blast radius in one call). After the edits, and before a pull request,
  `codegraph sync`, then `codegraph callers` on every exported symbol the
  branch added, moved or stopped using, and compare with what the plan said.
  Spec 010's first PR did this for `useMenuDismiss` (7 callers down to the
  2 the plan kept) and `RowActions`. What it showed goes into the pull request's
  `## CodeGraph` section; the "CodeGraph section" check fails a pull request
  without one (`scripts/check-pr-codegraph.mjs`). `codegraph affected` does not link the
  Playwright specs in `web/tests/` to the source, because they drive the UI
  over HTTP and never import it. Pick those specs with text search on the
  selectors and labels the change touches.
- **Then read the code itself.** The graph says where to look and what
  depends on what; the decision still rests on the source and the tests.
  Grep stays right for strings: translation keys, CSS classes, comments.
- **Never assume it is current.** `codegraph status` says "Index is up to
  date" or lists the files changed since; `codegraph sync` catches it up. The
  MCP server watches the files while it runs (2-second debounce), but a shell
  without it, a branch switch or a pull is caught only by a sync.
- **After a change that moved or renamed things**, run `codegraph status`
  (sync if it says so) and check the graph shows the change before relying on
  it for the next step, e.g. `codegraph callers <the new function>`.

Its numbers (files, nodes, edges) describe the index, not the product: a figure
for a document or pull request is still measured from the code (`AGENTS.md`).
