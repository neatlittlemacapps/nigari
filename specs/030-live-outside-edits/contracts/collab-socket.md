# Contract: live-document socket, outside writes (spec 030)

`/collab/{pageId}?gen=N` keeps every message it has today. This adds the
messages below. All of them are text frames that carry JSON.

## Server → client

| Message | To | Meaning |
|---|---|---|
| `{"isNew":bool,"gen":n}` | the joiner | **Changed**: `gen` is now `live_gen`, the generation that the replayed document contains (before, it was `doc_gen`). The editor takes it as `provider.gen`. |
| `{"outside":{"gen":n,"before":[…],"after":[…]}}` | the applier only | Apply the change from `before` to `after` (BlockNote blocks, as stored in `pages.content`) to the live document, outside the undo history. Then answer with `applied` or `applyFailed`. |
| `{"gen":n}` | every connection in the room | The live document now contains generation `n`. It is sent after the applier's update frames have been relayed, so whoever reads it already holds the change. Set `provider.gen = n`. |

## Client → server

| Message | Meaning | Accepted only if |
|---|---|---|
| `{"applied":n}` | The change for generation `n` is in the document, and its update frames have been sent on this socket ahead of this message. | It comes from the connection picked as applier, and `n` is the head of the room's queue. Otherwise it is ignored. |
| `{"applyFailed":n}` | The change could not be applied. | Same as `applied`. The server then resets, as today (4001). |

Text frames from a client are ignored today (`handleCollab` reads binary only).
A client from before this change never sends the two messages above, so it
times out and gets the fallback.

## Autosave (`PATCH /api/pages/{id}?materialize=1&gen=N`)

- **New answer**: `409` with the code `doc_catching_up`, when
  `doc_base ≤ N < doc_gen`. Nothing is written and nothing is kept. The editor
  retries after its next `{"gen"}`.
- It is not a user-facing error. The editor handles it silently, so
  `serverErrors.ts` gets no entry.
- `doc_replaced` keeps its meaning, now for `N < doc_base`.
