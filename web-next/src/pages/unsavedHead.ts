import { api, ApiError, type HeadPatch } from '../api';
import { change, reason, TITLE, unreachable } from '../database/unsent';

// What a person changed in a page's head (title, icon, cover, description,
// tags) that the server has not confirmed, by page, and its way there (spec
// 037, T004). Outside the screen, for the reasons database/unsent.ts gives: a
// save under way outlives the page it was typed on, and what could not be sent
// is still there on coming back to it.
//
// Saved half a second after the last change, all fields together, as web/
// does: a title followed at once by a cover is one request. A row's title is a
// value of its database, and goes the way its other values go.

const SETTLE_MS = 500;
const RETRY_MS = 5000;

type Field = keyof HeadPatch;

type Head = {
  /** Changed and not confirmed. */
  values: HeadPatch;
  /** The database this page is a row of. */
  database?: string;
  timer?: number;
  sending: boolean;
  /** Did not get through, and is sent again. */
  stuck: boolean;
  /** Refused by the server: kept as typed, sent again once it is changed. */
  refused: Set<Field>;
  why: string;
  /** The page is in the trash or out of reach: nothing here can be saved. */
  gone: boolean;
};

export type HeadListener = {
  /** Something was typed, sent or refused: draw it again. */
  changed: (id: string) => void;
  /** The server has these now. */
  saved: (id: string, patch: HeadPatch) => void;
};

const heads = new Map<string, Head>();
const listeners = new Set<HeadListener>();
const confirmed = new Map<string, number>();

const NOTHING: HeadPatch = {};
const FIELDS: readonly Field[] = ['title', 'icon', 'cover', 'description', 'tags'];
const pick = (from: HeadPatch, fields: readonly Field[]): HeadPatch => Object.fromEntries(fields.filter((f) => from[f] !== undefined).map((f) => [f, from[f]]));

export function listenHeads(l: HeadListener): () => void {
  listeners.add(l);
  return () => void listeners.delete(l);
}

/** What of a page's head is not confirmed yet. */
export const unsavedHead = (id: string): HeadPatch => heads.get(id)?.values ?? NOTHING;

/** The same without what was refused: what the lists of pages show, which hold
 *  what the server will have in a moment. */
export function draftsOfHeads(): Map<string, HeadPatch> {
  const out = new Map<string, HeadPatch>();
  for (const [id, h] of heads) out.set(id, pick(h.values, FIELDS.filter((f) => !h.refused.has(f))));
  return out;
}

/** Why something is not saved, for the page's own screen; '' when nothing is. */
export const headTrouble = (id: string): { stuck: boolean; why: string } => ({ stuck: !!heads.get(id)?.stuck, why: heads.get(id)?.why ?? '' });

/** How often a page's head was confirmed: a page read before one of them may
 *  be older than it. */
export const headConfirmed = (id: string) => confirmed.get(id) ?? 0;

const tell = (id: string) => listeners.forEach((l) => l.changed(id));

function settled(id: string, h: Head, sent: HeadPatch) {
  // Signed out meanwhile.
  if (heads.get(id) !== h) return;
  confirmed.set(id, headConfirmed(id) + 1);
  for (const f of FIELDS) {
    if (sent[f] === undefined) continue;
    h.refused.delete(f);
    // Typed on since: that is still to be sent.
    if (h.values[f] === sent[f]) delete h.values[f];
  }
  if (h.refused.size === 0) h.why = '';
  listeners.forEach((l) => l.saved(id, sent));
}

async function push(id: string, h: Head) {
  if (h.sending) return;
  h.sending = true;
  window.clearTimeout(h.timer);
  const patch = pick(h.values, FIELDS.filter((f) => !h.refused.has(f)));
  if (h.database !== undefined && patch.title !== undefined) {
    // Its database shows it at once, sends it, and says if it is refused.
    change(h.database, id, TITLE, patch.title);
    settled(id, h, { title: patch.title });
    delete patch.title;
  }
  let fields = FIELDS.filter((f) => patch[f] !== undefined);
  h.stuck = false;
  try {
    if (fields.length) {
      await api.updatePage(id, patch);
      settled(id, h, patch);
    }
  } catch (err) {
    if (unreachable(err)) h.stuck = true;
    // One refused field does not hold the others back: each on its own.
    else if (fields.length > 1) {
      for (const f of fields) {
        const one = pick(patch, [f]);
        try {
          // Signed out meanwhile: the next request would be somebody else's.
          if (heads.get(id) !== h) return;
          await api.updatePage(id, one);
          settled(id, h, one);
        } catch (e) {
          refuse(h, f, patch, e);
        }
      }
    } else refuse(h, fields[0], patch, err);
  }
  h.sending = false;
  if (heads.get(id) !== h) return;
  fields = FIELDS.filter((f) => h.values[f] !== undefined);
  if (fields.length === 0) heads.delete(id);
  else if (h.stuck) h.timer = window.setTimeout(() => void push(id, h), RETRY_MS);
  // Typed while it was sent: its own timer may have passed meanwhile.
  else if (fields.some((f) => !h.refused.has(f))) h.timer = window.setTimeout(() => void push(id, h), SETTLE_MS);
  tell(id);
}

function refuse(h: Head, f: Field, sent: HeadPatch, err: unknown) {
  if (unreachable(err)) h.stuck = true;
  // Changed since: what is there now has not been refused.
  else if (h.values[f] === sent[f]) {
    h.refused.add(f);
    h.why = err instanceof ApiError ? err.message : reason(err);
    h.gone = err instanceof ApiError && (err.status === 404 || err.status === 409);
  }
}

/** Shows a change at once, and saves it in a moment. */
export function changeHead(id: string, patch: HeadPatch, database?: string) {
  let h = heads.get(id);
  if (!h) heads.set(id, (h = { values: {}, sending: false, stuck: false, refused: new Set(), why: '', gone: false }));
  h.database = database;
  h.values = { ...h.values, ...patch };
  for (const f of FIELDS) if (patch[f] !== undefined) h.refused.delete(f);
  h.gone = false;
  if (h.refused.size === 0) h.why = '';
  window.clearTimeout(h.timer);
  const head = h;
  h.timer = window.setTimeout(() => void push(id, head), SETTLE_MS);
  tell(id);
}

/** Someone else may sign in next: nothing one person typed is sent as another. */
export function forgetHeads() {
  for (const h of heads.values()) window.clearTimeout(h.timer);
  heads.clear();
  confirmed.clear();
}

window.addEventListener('online', () => {
  for (const [id, h] of heads) if (h.stuck) void push(id, h);
});

// The browser asks before it closes a tab that holds something not saved.
window.addEventListener('beforeunload', (e) => {
  // Of a page that is gone there is nothing left to save.
  if (![...heads.values()].some((h) => !h.gone)) return;
  for (const [id, h] of heads) void push(id, h);
  e.preventDefault();
});
