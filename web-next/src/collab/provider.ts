// The new editor's live-document provider (spec 033, T033, research R6): a
// copy of web/src/collab.ts, unchanged in behaviour, for nigari's own socket
// and server. web/src/collab.ts stays the original until the switch (#1214);
// a fix to one is a fix to both until then.
//
// The only difference is who reads the document: the new editor binds
// slate-yjs to doc.get('content', Y.XmlText) (editor/yjs.ts), where web/'s
// BlockNote binds y-prosemirror to the 'blocknote' fragment. The provider
// never looks inside the document, so neither shows here.

import * as Y from 'yjs';
import {
  Awareness,
  applyAwarenessUpdate,
  encodeAwarenessUpdate,
  removeAwarenessStates,
} from 'y-protocols/awareness';

// Thin realtime provider for nigari's relay protocol (see server/collab.go).
// The server replays the persisted doc, then relays updates. It never
// interprets CRDT data; compaction happens via {"snapshotRequest":seq}.

const FRAME_UPDATE = 0;
const FRAME_AWARENESS = 1;
const FRAME_SNAPSHOT = 2;

export class NigariProvider {
  doc: Y.Doc;
  awareness: Awareness;
  synced = false;
  isNew = false;
  // The generation of the document this doc descends from (server/docgen.go):
  // that of the body the page was loaded with, which a new live document is
  // seeded from. It goes with every connect and every autosave, so the server
  // can turn both away once a write from outside the editor has replaced the
  // document: a tab that slept through the 4001 must not push its old copy
  // back in, and one that loaded the body just before a rewrite must not seed
  // the live document from it.
  gen: number | null;
  // Set once the server has replaced the document under us. This doc is stale
  // from that moment on, and nothing derived from it may reach the server.
  replacedDoc = false;

  readonly pageId: string;

  private ws: WebSocket | null = null;
  private closed = false;
  private everSynced = false;
  private ownCopy = false;
  private reconnectAttempt = 0;
  private onSynced: (isNew: boolean) => void;
  private onReset: () => void;
  /** An outside write for this editor to apply (spec 030), set by the editor
   *  once it is mounted. Until then the server's request goes unanswered and
   *  it falls back to the reset after its deadline. */
  onOutside: ((gen: number, before: unknown[], after: unknown[]) => void) | null = null;
  /** The live document now contains generation `gen`: an autosave that was
   *  told to wait (doc_catching_up) may go again. */
  onGen: ((gen: number) => void) | null = null;
  // Dead-socket watchdog. Proxies kill idle WebSockets without telling the
  // browser (half-open TCP): the socket looks OPEN but nothing ever arrives
  // again — the exact "I only see his edits after a reload" bug. The server
  // sends {"ping":true} every 20s, so a healthy socket is never silent for
  // long; if it is, we force-close and let the reconnect logic take over.
  private lastMsg = 0;
  private connectStarted = 0;
  private watchdog: ReturnType<typeof setInterval>;

  constructor(
    pageId: string,
    gen: number | null,
    onSynced: (isNew: boolean) => void,
    onReset: () => void,
  ) {
    this.pageId = pageId;
    this.gen = gen;
    this.onSynced = onSynced;
    this.onReset = onReset;
    this.doc = new Y.Doc();
    this.awareness = new Awareness(this.doc);

    this.doc.on('update', (update: Uint8Array, origin: unknown) => {
      if (origin === 'remote') return;
      this.send(FRAME_UPDATE, update);
    });
    this.awareness.on(
      'update',
      ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }) => {
        // Announce only our OWN client. 'update' also fires for applied
        // REMOTE entries (the other peers' ~15s renewals, for one); without
        // this filter, foreign clientIDs would be echoed back to the server,
        // which would attribute them to this connection — and on disconnect
        // would clear away the presence of LIVE users.
        const me = this.doc.clientID;
        const ids = added.concat(updated, removed).filter((id) => id === me);
        if (ids.length === 0) return;
        this.send(FRAME_AWARENESS, encodeAwarenessUpdate(this.awareness, ids));
      },
    );
    this.watchdog = setInterval(() => {
      const ws = this.ws;
      if (!ws) return;
      const now = Date.now();
      if (ws.readyState === WebSocket.OPEN && now - this.lastMsg > 55_000) {
        this.dropConnection(ws); // silent for >2 missed server pings: presumed dead
      } else if (ws.readyState === WebSocket.CONNECTING && now - this.connectStarted > 15_000) {
        this.dropConnection(ws); // stuck handshake (broken proxy); aborts and retries
      }
    }, 10_000);
    this.connect();
  }

  // Gives up on a socket judged dead, immediately. ws.close() alone is not
  // enough: against a half-dead peer the close handshake runs 20–60s depending
  // on the browser before onclose fires — and the user would stay offline that
  // whole time. So: detach the handlers, close, reconnect straight away.
  private dropConnection(ws: WebSocket) {
    ws.onclose = null;
    ws.onmessage = null;
    ws.onopen = null;
    try {
      ws.close();
    } catch {
      /* nothing — the socket is lost anyway */
    }
    this.handleClosed(null);
  }

  private connect() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const gen = this.gen === null ? '' : `?gen=${this.gen}`;
    const ws = new WebSocket(`${proto}://${location.host}/collab/${this.pageId}${gen}`);
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    this.connectStarted = Date.now();
    this.lastMsg = Date.now();

    ws.onopen = () => {
      this.lastMsg = Date.now();
    };

    ws.onmessage = (e: MessageEvent) => {
      this.lastMsg = Date.now();
      if (typeof e.data === 'string') {
        const msg = JSON.parse(e.data) as Record<string, unknown>;
        if ('ping' in msg) {
          return; // keepalive traffic; receiving it is all the watchdog needs
        }
        if ('isNew' in msg) {
          // A reader who filled an empty document has a copy of their own
          // (server/collab.go). If a writer began the real one while this
          // socket was down, its text would come in beside that copy and every
          // line would stand here twice (#1698): load the page again instead.
          if (this.ownCopy && msg.isNew !== true) {
            ws.onmessage = null;
            this.replaced();
            return;
          }
          this.ownCopy = msg.ownCopy === true;
          // isNew only counts for the very first sync; after a reconnect the
          // local doc already has state and must not be re-seeded.
          if (!this.everSynced) this.isNew = msg.isNew === true;
          // The generation the replay brings, which can trail the body this
          // page was loaded with while an outside write is on its way to the
          // live document (server/docgen.go). Autosaves name this one.
          if (typeof msg.gen === 'number') this.gen = msg.gen;
        } else if ('outside' in msg) {
          const o = msg.outside as { gen: number; before: unknown[]; after: unknown[] };
          if (this.onOutside) this.onOutside(o.gen, o.before, o.after);
        } else if ('gen' in msg) {
          // Sent after the applier's update frames, on this same socket, so
          // this doc already holds the change it names.
          // Never backwards: an older number would have every autosave
          // refused as catching up with nothing left to move it on.
          if (typeof msg.gen === 'number' && (this.gen === null || msg.gen > this.gen)) {
            this.gen = msg.gen;
            this.onGen?.(msg.gen);
          }
        } else if ('synced' in msg) {
          this.synced = true;
          this.reconnectAttempt = 0; // a clean sync resets the backoff
          if (this.everSynced) {
            // Reconnect: push local state so offline edits reach the server.
            this.send(FRAME_UPDATE, Y.encodeStateAsUpdate(this.doc));
          }
          const first = !this.everSynced;
          this.everSynced = true;
          if (first) this.onSynced(this.isNew);
          // Re-announce presence after (re)connects. When the old connection
          // died the server broadcast our removal with clock+1 — a plain
          // re-announce (same clock) would be discarded as stale by every peer
          // and we would stay invisible for up to 30s. Calling setLocalState
          // twice bumps the clock safely past the removal; each set fires the
          // update listener, which sends the announce.
          const st = this.awareness.getLocalState();
          if (st !== null) {
            this.awareness.setLocalState(st);
            this.awareness.setLocalState(st);
          } else {
            this.send(
              FRAME_AWARENESS,
              encodeAwarenessUpdate(this.awareness, [this.doc.clientID]),
            );
          }
        } else if ('snapshotRequest' in msg) {
          const seq = BigInt(msg.snapshotRequest as number);
          const snap = Y.encodeStateAsUpdate(this.doc);
          const buf = new Uint8Array(9 + snap.length);
          buf[0] = FRAME_SNAPSHOT;
          new DataView(buf.buffer).setBigUint64(1, seq);
          buf.set(snap, 9);
          if (ws.readyState === WebSocket.OPEN) ws.send(buf);
        }
        return;
      }
      const data = new Uint8Array(e.data as ArrayBuffer);
      if (data.length < 1) return;
      if (data[0] === FRAME_UPDATE) {
        Y.applyUpdate(this.doc, data.subarray(1), 'remote');
      } else if (data[0] === FRAME_AWARENESS) {
        applyAwarenessUpdate(this.awareness, data.subarray(1), 'remote');
      }
    };

    ws.onclose = (e: CloseEvent) => this.handleClosed(e);
  }

  // Shared exit for onclose and for the watchdog kill (which has no event).
  private handleClosed(e: CloseEvent | null) {
    this.synced = false;
    // Peers from the dead connection are unknowable now; drop them locally
    // instead of showing stale avatars. The server replays live presence
    // on reconnect, so real peers reappear immediately.
    removeAwarenessStates(
      this.awareness,
      [...this.awareness.getStates().keys()].filter((id) => id !== this.doc.clientID),
      'disconnect',
    );
    if (this.closed) return;
    if (e?.code === 4001) {
      // Server-side doc was reset (API write): local state is stale.
      this.replaced();
      return;
    }
    // Exponential backoff with full jitter, capped at 30s, so a flapping or
    // downed server isn't hammered by every open tab every 1.5s.
    const base = Math.min(30000, 1000 * 2 ** this.reconnectAttempt);
    this.reconnectAttempt++;
    const delay = Math.round(base / 2 + Math.random() * (base / 2));
    setTimeout(() => {
      if (!this.closed) this.connect();
    }, delay);
  }

  /** Answers an outside write: {"applied":gen} or {"applyFailed":gen}. The
   *  doc's update listener has already sent the change itself, synchronously,
   *  so on this socket the answer arrives after it, and the server tells the
   *  others only once it holds the change (contracts/collab-socket.md). */
  answerOutside(gen: number, ok: boolean) {
    if (this.replacedDoc || this.ws?.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify(ok ? { applied: gen } : { applyFailed: gen }));
  }

  private send(type: number, payload: Uint8Array) {
    if (this.replacedDoc) return;
    if (this.ws?.readyState !== WebSocket.OPEN) return;
    const buf = new Uint8Array(1 + payload.length);
    buf[0] = type;
    buf.set(payload, 1);
    this.ws.send(buf);
  }

  /** The document was replaced from outside the editor: told by a 4001, or by
   *  an autosave the server refused as stale. Fence this doc first, then let
   *  the page remount onto the new one. */
  replaced() {
    if (this.replacedDoc || this.closed) return;
    this.replacedDoc = true;
    this.onReset();
  }

  destroy() {
    if (this.closed) return; // StrictMode double-mount / repeated cleanup
    this.closed = true;
    clearInterval(this.watchdog);
    removeAwarenessStates(this.awareness, [this.doc.clientID], 'destroy');
    this.ws?.close();
    this.doc.destroy();
  }
}
