// What the shell's one event stream (shell/useShelf.ts) hears about databases,
// passed on to whatever screen draws one (spec 035, FR-006). A window event
// rather than a prop through every screen: the shell does not know which
// databases a page has open, and web/ passes the same event the same way.

const ROWS = 'nigari:rows';
const CAUGHT_UP = 'nigari:caught-up';

/** The server said a database's rows, properties or views changed. */
export const announceRows = (collectionId: string) => window.dispatchEvent(new CustomEvent(ROWS, { detail: collectionId }));

/** The stream was away (a reconnect, a machine that slept): whatever changed
 *  in the gap was never announced, so everything open reads again. */
export const announceCaughtUp = () => window.dispatchEvent(new Event(CAUGHT_UP));

/** Calls `change` for this database's changes and `caughtUp` after a gap. */
export function onRows(collectionId: string, change: () => void, caughtUp: () => void): () => void {
  const heard = (e: Event) => {
    if ((e as CustomEvent<string>).detail === collectionId) change();
  };
  window.addEventListener(ROWS, heard);
  window.addEventListener(CAUGHT_UP, caughtUp);
  return () => {
    window.removeEventListener(ROWS, heard);
    window.removeEventListener(CAUGHT_UP, caughtUp);
  };
}
