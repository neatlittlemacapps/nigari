// Values a person changed that the server has not confirmed, by database
// (spec 035, R7). Outside the screen that shows them: someone who goes to
// another page while the connection is away finds them, still unsent, on
// coming back. A module of its own, as signing out drops them (App.tsx), and
// that must not bring the database's code into the first load.

export type Edit = { row: string; field: string; value: unknown };
export type Unsent = {
  edits: Map<string, Edit>;
  /** Being sent now. */
  sending: Set<string>;
  /** Did not get through, and will be sent again. */
  stuck: Set<string>;
};

const byDatabase = new Map<string, Unsent>();

export function unsentOf(databaseId: string): Unsent {
  let u = byDatabase.get(databaseId);
  if (!u) byDatabase.set(databaseId, (u = { edits: new Map(), sending: new Set(), stuck: new Set() }));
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

// The browser asks before it closes a tab that holds a value not yet sent,
// whichever page is on the screen by then.
window.addEventListener('beforeunload', (e) => {
  for (const u of byDatabase.values()) if (u.stuck.size > 0) e.preventDefault();
});
