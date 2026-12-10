// How the editor's autosave sends a pending edit (#1359). A pure module so
// the rule has a check (scripts/check-flushtransport.mjs).
//
// 'live': the editor stays and hears how the save went: a plain request.
// 'leaving': the editor is unmounting (a move inside the app). A plain request
//   is not cancelled by that move, but it is by the tab closing right after;
//   keepalive outlives both, so it goes with keepalive while it can.
// 'closing': the tab is going (pagehide): only keepalive outlives it.
//
// Browsers refuse a keepalive body over 64 KiB. The unmount used to send every
// body with keepalive, so a long page's last edit never reached the stored
// body: over the limit, a save goes as a plain request instead, which a
// closing tab may cancel, but nothing better is on offer.

export type FlushMode = 'live' | 'leaving' | 'closing';

/** The keepalive body limit browsers enforce (Fetch, 64 KiB). */
export const KEEPALIVE_LIMIT = 64 * 1024;

/** Whether a save of `bodyBytes` bytes in `mode` goes with keepalive. */
export function keepaliveFor(mode: FlushMode, bodyBytes: number): boolean {
  return mode !== 'live' && bodyBytes <= KEEPALIVE_LIMIT;
}

/** Whether a failed save sent while the editor unmounts is worth a toast.
 *  Not when the server refused on purpose (a replaced document, the other
 *  shape, an outside write on its way in), when the session is gone (a
 *  sign-out), or when the request never got an answer (the page went). */
export function toastLeavingFailure(status: number | null, code: string): boolean {
  if (status === null || status === 401 || status === 403) return false;
  return !['doc_replaced', 'body_shape_mismatch', 'doc_catching_up'].includes(code);
}
