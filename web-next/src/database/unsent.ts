import { api, ApiError } from '../api';
import { t } from '../i18n';

// Values a person changed that the server has not confirmed, by database, and
// their way there (spec 035, R7). Outside the screen that shows them: a save
// under way ends after its screen is gone, and someone who goes to another
// page while the connection is away finds what they typed, still unsent, on
// coming back. A module apart from useDatabase, as signing out drops them
// (App.tsx) and must not bring the database's code into the first load.

/** The field an edit is of: a property's id, or the row's name. */
export const TITLE = '__title';
export type Edit = { row: string; field: string; value: unknown };

/** What the screens showing a database hear. */
export type UnsentListener = {
  /** The one row this screen shows (a row's page). What happens to it is then
   *  told there and not by the table behind it: said once, where it is looked
   *  at. */
  row?: string;
  /** Something changed: draw the edits again. */
  changed: () => void;
  /** The server has this value now. */
  saved: (edit: Edit) => void;
  /** It refused one, which is gone from the edits: say why. */
  refused: (why: string) => void;
};

export type Unsent = {
  readonly edits: Map<string, Edit>;
  /** Being sent now. */
  readonly sending: Set<string>;
  /** Did not get through, and will be sent again. */
  readonly stuck: Set<string>;
  readonly listeners: Set<UnsentListener>;
  /** How many the server has confirmed: a value read before one of them may
   *  be older than it. */
  confirmed: number;
  /** A refusal nobody was there to hear. */
  unheard?: { why: string; row: string };
};

const byDatabase = new Map<string, Unsent>();

export function unsentOf(databaseId: string): Unsent {
  let u = byDatabase.get(databaseId);
  if (!u) byDatabase.set(databaseId, (u = { edits: new Map(), sending: new Set(), stuck: new Set(), listeners: new Set(), confirmed: 0 }));
  return u;
}

/** Someone else may sign in next: what one person typed is never sent as
 *  another. */
export function forgetUnsent() {
  for (const u of byDatabase.values()) {
    u.edits.clear();
    u.stuck.clear();
  }
  byDatabase.clear();
}

/** The server was not reached, or what stands before it answered in its
 *  place: worth sending again. Any other refusal is an answer. */
export const unreachable = (e: unknown) => !(e instanceof ApiError) || ([502, 503, 504].includes(e.status) && !e.code);
export const reason = (e: unknown) => (e instanceof ApiError && e.message ? e.message : t('Something went wrong. Try again.'));

const keyOf = (row: string, field: string) => `${row} ${field}`;
const rowOf = (key: string) => key.slice(0, key.indexOf(' '));
const tell = (u: Unsent, what: (l: UnsentListener) => void) => u.listeners.forEach(what);

/** Who hears of a row: the screen that shows it alone, else the tables. */
const hearing = (u: Unsent, row: string) => {
  const own = [...u.listeners].filter((l) => l.row === row);
  return own.length ? own : [...u.listeners].filter((l) => l.row === undefined);
};

const refuse = (u: Unsent, row: string, why: string) => {
  const heard = hearing(u, row);
  heard.forEach((l) => l.refused(why));
  if (!heard.length) u.unheard = { why, row };
};

/** Joins the screens that hear of a database; answers how to leave. */
export function listen(u: Unsent, listener: UnsentListener): () => void {
  u.listeners.add(listener);
  // Who says what may have changed with it.
  tell(u, (l) => l.changed());
  if (u.unheard && (listener.row === undefined || listener.row === u.unheard.row)) {
    listener.refused(u.unheard.why);
    u.unheard = undefined;
  }
  return () => {
    u.listeners.delete(listener);
    tell(u, (l) => l.changed());
  };
}

/** Whether something is stuck that this listener is the one to say. */
export const stuckFor = (u: Unsent, listener: UnsentListener) => [...u.stuck].some((k) => hearing(u, rowOf(k)).includes(listener));

async function push(u: Unsent, k: string) {
  // One request at a time for each value, the newest last: sent side by side,
  // an older one could arrive after it and win.
  if (u.sending.has(k)) return;
  u.sending.add(k);
  for (let e = u.edits.get(k); e; e = u.edits.get(k)) {
    const { row, field, value } = e;
    try {
      await (field === TITLE ? api.updatePage(row, { title: String(value) }) : api.setValue(row, field, value));
    } catch (err) {
      // Signed out meanwhile: there is nothing left to send again.
      if (unreachable(err) && u.edits.has(k)) {
        u.stuck.add(k);
        break;
      }
      u.stuck.delete(k);
      // A later value of the same cell is tried on its own.
      if (u.edits.get(k) !== e) continue;
      u.edits.delete(k);
      refuse(u, row, reason(err));
      continue;
    }
    u.stuck.delete(k);
    u.confirmed++;
    if (u.edits.get(k) !== e) continue;
    u.edits.delete(k);
    tell(u, (l) => l.saved(e!));
  }
  u.sending.delete(k);
  tell(u, (l) => l.changed());
}

/** Shows a value at once and sends it. */
export function change(databaseId: string, row: string, field: string, value: unknown) {
  const u = unsentOf(databaseId);
  const k = keyOf(row, field);
  u.edits.set(k, { row, field, value });
  tell(u, (l) => l.changed());
  void push(u, k);
}

/** A change to whatever the value is by now, for what took a while (an
 *  upload, a new option): the cell it began in may be gone, or its value
 *  changed. An edit not yet confirmed is newer than the server's value.
 *  A failure is told as a refusal is, and answers false. */
export async function amend(databaseId: string, row: string, field: string, next: (current: unknown) => unknown): Promise<boolean> {
  const mine = unsentOf(databaseId);
  let props: Record<string, unknown> | undefined;
  let before: number;
  try {
    do {
      before = mine.confirmed;
      ({ props } = await api.page(row));
    } while (before !== mine.confirmed);
  } catch (err) {
    refuse(mine, row, reason(err));
    return false;
  }
  // Signed out meanwhile.
  if (byDatabase.get(databaseId) !== mine) return false;
  const edit = mine.edits.get(keyOf(row, field));
  change(databaseId, row, field, next(edit ? edit.value : props?.[field]));
  return true;
}

export function sendAgain(u: Unsent) {
  for (const k of [...u.stuck]) void push(u, k);
}

// The browser asks before it closes a tab that holds a value the server has
// not confirmed, whichever page is on the screen by then.
window.addEventListener('beforeunload', (e) => {
  for (const u of byDatabase.values()) if (u.edits.size > 0) e.preventDefault();
});
