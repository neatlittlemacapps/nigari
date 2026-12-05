# Research: An outside edit arrives live in open editors

Decisions taken while planning spec 030. Each names the options turned down.

## R1. The editor applies the change as a block diff from "before" to "after"

**Decision**: The server sends one open editor, the *applier*, two copies of
the page:

- **before**: the stored content just before the outside write;
- **after**: the stored content just after it.

The applier works out which top-level blocks the write added, removed or
changed, in this order:

1. It matches blocks by block id.
2. A block with no id match is matched by equal content, in order (a longest
   common subsequence), because a Markdown rewrite gives every block a new id.

It then applies only those changes to the live document. A block the write
did not touch is never touched in the live document. That is what keeps a
person's cursor, selection and typing in it (FR-003).

**Rejected**:

- *Converge the live document to "after".* The applier replaces whatever
  differs from "after". This erases typing in other blocks that reached the
  live document after the write was computed. FR-003 forbids that.
- *The server builds the Yjs update in Go.* Turned down by the owner on
  2026-10-27: the server would have to learn the editor's document format.
- *A headless editor on a copy of the document, then merge the copy.*
  It works, but it is a second editor instance that has to be kept matched to
  the mounted editor's schema. The mounted editor already has the schema, and
  R2 removes the reason for a copy.

## R2. The change does not enter the applier's undo history

**Decision**: The applier makes its edits through the mounted editor in one
transaction marked `addToHistory: false`. The editor's collaboration binding
(y-prosemirror 1.x, which BlockNote 0.51 uses) checks that mark in two places:

- its undo manager's `captureTransaction` returns false for the transaction;
- its sync plugin calls `stopCapturing()` first.

Undo in the applier therefore never takes back the outside write (FR-004). The
other editors receive the change as a remote update, which their undo never
tracks anyway.

**Rejected**:

- *A separate origin on the Y.Doc.* This works for Yjs, but BlockNote's
  editor API offers no way to set the origin, so it would mean writing
  ProseMirror steps by hand.

## R3. Who applies

**Decision**: The server picks the first connection in the room whose account
passes `canWrite` on the page, checked when the write happens. The check runs
outside `room.mu`, because it reads the database. If no such connection
exists, the server uses today's reset path (FR-007).

**Rejected**:

- *Every editor applies the change and Yjs deduplicates.* It doesn't: each
  editor's insert is a separate item, so the change would appear once per open
  editor. That breaks FR-005.
- *Choose the most recently active editor.* The server cannot tell which
  editor that is, because it never decodes awareness data. A fixed order is
  enough.

## R4. Generations: a live write still moves `doc_gen`, and two new numbers say what is stale

**Decision**: An outside write still moves `doc_gen` in the same statement that
replaces the content. That keeps the rule in `docgen.go`, so a stored body and
its generation never disagree. Two columns on `pages` are added beside it:

- `live_gen` is the generation the stored live document contains. It moves when
  the applier confirms the change. A reset sets it to `doc_gen`.
- `doc_base` is the generation at which the current live document began. It
  moves only on a reset.

The three doors then decide like this:

| Door | Today | After |
|---|---|---|
| Autosave (`materializeGuard`) | `gen = doc_gen` is written. Anything else is refused with `doc_replaced` and kept in the history. | `gen = doc_gen` is written. If `doc_base ≤ gen < doc_gen`, it is refused with the new `409 doc_catching_up`: nothing is kept, and the editor retries once it knows the new generation. If `gen < doc_base`, it is refused with `doc_replaced`, as today. |
| Reconnect (`handleCollab`) | `gen ≠ doc_gen` gets a 4001. | `doc_base ≤ gen ≤ doc_gen` may join, because it is the same live document. Anything else gets a 4001. |
| Seed | Only a connection that holds `doc_gen` may seed a new live document. | Unchanged. A new live document exists only after a reset, where `doc_base = doc_gen`. |

The hello message carries `live_gen`, not `doc_gen`. An editor uses it as its
generation until a `{"gen":n}` message moves it on.

**Why `doc_catching_up` and not `doc_replaced`**: between the write and its
confirmation, every editor still holds the old number. Under today's rule,
each autosave in that window would copy the editor's text into the history and
reload the editor. That is the interruption this feature removes. The editor's
text is not lost, because it is in the live document, so nothing needs
keeping.

**Why persisted and not in memory**: suppose the server stops between a write
and its confirmation. The stored live document then lacks the change while
`doc_gen` says it has it. An editor that joins next would autosave the old text
over the agent's write. With `live_gen < doc_gen` and nothing pending in
memory, the first join after a restart takes the reset path instead.

**Rejected**:

- *Do not move `doc_gen` on a live write.* Then an editor whose autosave was
  computed before the change arrived would pass the guard, and the agent's
  text in `pages.content` would be overwritten until the next autosave. If
  the fallback then ran, it would re-seed from the old text, and the write
  would be lost.
- *Keep `doc_base` in memory only.* After a restart every editor would get a
  4001, which is today's behaviour, but the restart case above still needs
  `live_gen`, and the two belong together.

## R5. More than one outside write in a row

**Decision**: Each outside write is queued in the room as its own pair:

- its "before" is the content just before that write;
- its "after" is the content just after it.

The applier gets them one at a time and confirms each with `{"applied":gen}`.
Only after a confirmation does the server send the next pair.

Each pair is read in the transaction that made the write, and the queue
applies generations strictly in order: two writes can commit in one order
and reach the server's queue in the other, and the later waits for the
earlier (found by the code review, 2026-12-05).

**Rejected**:

- *Merge the queue into one pair.* Merging is cheaper, but if the applier had
  already applied the first pair, it would see the second write's blocks as
  conflicts and file spurious history copies.

## R6. Fallback

**Decision**: The server falls back to `resetYjsDoc`, which also sets
`doc_base` and `live_gen` to `doc_gen`, when any of these happens:

- The live generation has not moved within 5 seconds: the applier did not
  confirm, or a generation the queue waits for never arrived.
- The applier's socket closes while a write is pending.
- The applier answers `{"applyFailed":gen}`, because the content cannot be
  drawn as blocks.

A queue that is reset is emptied. The reset re-seeds from `pages.content`,
which already holds the newest write.

## R7. Conflicts in one block

**Decision**: A conflict is a block the write changed whose live content
differs from "before", meaning someone typed in it since the last autosave.
On a conflict, the applier first files its current document as a kept copy.
It uses the existing call, an autosave with `replaced=1`, which is refused and
answered with `keepRefusedCopy`. Then it applies the write. The agent's
version shows, and the person's text is in the page history (FR-008).

**Known limit**: keystrokes still in flight to the applier (well under a
second) in the very block the write replaces can be lost. The kept copy holds
what the applier had seen. Today the same window loses them too.
