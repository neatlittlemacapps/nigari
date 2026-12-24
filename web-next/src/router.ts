import { useEffect, useState, type MouseEvent } from 'react';
import { pageUrl, peekFromLocation, type Peek } from '../../web/src/peekHistory';

// The new frontend's two addresses (spec 033, T036): "/" the home screen
// (spec 034: the shell sends it on to the last page opened, R7), "/p/<id>" a page, the same address web/ gives a page, so a link copied from
// either frontend opens the page in the other. The server answers both with
// index.html (server/static.go). No router library: two routes need none.

export type Route = { name: 'home' } | { name: 'page'; id: string };

export function parseRoute(path: string): Route {
  const m = /^\/p\/([^/]+)\/?$/.exec(path);
  if (!m) return { name: 'home' };
  // A broken escape (/p/%E0%A4) throws, during render, with nothing to catch
  // it: a blank app. The raw segment is no page either, and the page screen
  // says so.
  try {
    return { name: 'page', id: decodeURIComponent(m[1]) };
  } catch {
    return { name: 'page', id: m[1] };
  }
}

export const pagePath = (id: string) => `/p/${encodeURIComponent(id)}`;

const listeners = new Set<() => void>();

/** Goes to an address. `state` is the history entry's (the document tabs,
 *  shell/tabs.ts); without one the entry carries none, and the shell fills
 *  it in. The shell does so when another page opens: an address of the page
 *  on screen (its database without the row beside it) keeps the tabs here. */
export function navigate(path: string, replace = false, state: unknown = null) {
  if (path === location.pathname + location.search) return;
  const entry = state ?? (path === location.pathname ? { ...(history.state as object), peeks: undefined } : null);
  if (replace) history.replaceState(entry, '', path);
  else history.pushState(entry, '', path);
  listeners.forEach((l) => l());
}

// ---- A row beside or over its database (spec 035, T024) ----
//
// The address is web/'s, /p/<database>?peek=<row>[&as=center], so a link made
// in one frontend opens the same in the other. Each row opened is an entry of
// its own: Back steps through the rows and then stands on the database alone
// (web/ rewrites the one entry). `peeks` in an entry's state counts how many
// steps back that is; an entry without it was not reached from the database
// alone (a copied link), and closing rewrites the address instead.

type PeekEntry = { peeks?: number } | null;
// The entry being left. history.go answers later: a second Escape before that
// would go back twice.
type Kept = { tabs?: unknown; active?: unknown } | null;
let leaving: { state: Kept } | null = null;
window.addEventListener('popstate', () => {
  // Closing a row is not going back to the tabs of before it: a tab closed
  // meanwhile stays closed (code review). Before useTabs' own listener, which
  // is added later and reads the entry.
  const [from, to] = [leaving?.state, history.state as Kept];
  leaving = null;
  if (from && to && from.active === to.active) history.replaceState({ ...to, tabs: from.tabs }, '', location.href);
});

/** Opens a row beside or over the database on screen. */
export function openPeek(databaseId: string, peek: Peek) {
  const now = peekFromLocation();
  if (now?.id === peek.id && now.mode === peek.mode) return;
  const entry = history.state as PeekEntry;
  const peeks = now ? entry?.peeks && entry.peeks + 1 : 1;
  history.pushState({ ...entry, peeks }, '', pageUrl(databaseId, peek));
  listeners.forEach((l) => l());
}

/** Back to the database alone, however many rows were looked at. */
export function closePeek() {
  if (leaving || !peekFromLocation()) return;
  const back = (history.state as PeekEntry)?.peeks;
  // A browser keeps some fifty entries: past those there is nothing to go to.
  if (back && back < history.length) {
    leaving = { state: history.state as Kept };
    history.go(-back);
  } else navigate(location.pathname, true);
}

/** The row the address names, following back and forward. */
export function usePeek(): Peek | null {
  const [peek, setPeek] = useState(peekFromLocation);
  useEffect(() => {
    const update = () =>
      setPeek((cur) => {
        const next = peekFromLocation();
        return cur?.id === next?.id && cur?.mode === next?.mode ? cur : next;
      });
    update();
    listeners.add(update);
    window.addEventListener('popstate', update);
    return () => {
      listeners.delete(update);
      window.removeEventListener('popstate', update);
    };
  }, []);
  return peek;
}

/** The current route, following back and forward. */
export function useRoute(): Route {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    const update = () => setPath(location.pathname);
    listeners.add(update);
    window.addEventListener('popstate', update);
    return () => {
      listeners.delete(update);
      window.removeEventListener('popstate', update);
    };
  }, []);
  return parseRoute(path);
}

/** A link's click, taken over by the app: a plain click navigates in place;
 *  a click with a modifier (new tab, new window) is the browser's. */
export function follow(e: MouseEvent<HTMLAnchorElement>) {
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  navigate(e.currentTarget.pathname);
}

function useMedia(query: string): boolean {
  const [on, setOn] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query);
    const update = () => setOn(m.matches);
    update();
    m.addEventListener('change', update);
    return () => m.removeEventListener('change', update);
  }, [query]);
  return on;
}

/** A phone or tablet: the main pointer is a finger, so the keyboard is on
 *  the screen (the text toolbar's bar, mockup frame 5). */
export const useTouch = () => useMedia('(pointer: coarse)');

/** A window too narrow for the sidebar beside the page, whatever points at
 *  it (spec 034, T020: a desktop window made narrow gets the drawer too).
 *  web/'s width: its App.tsx keeps the sidebar from 901 px on. */
export const useNarrow = () => useMedia('(max-width: 900px)');

/** Too narrow for the sidebar and the Notes column beside the page: web/'s
 *  900 px and the column's 320 (code review: at 960 px the page kept 320,
 *  less the comments panel). */
export const useNarrowForNotes = () => useMedia('(max-width: 1220px)');

/** A phone's width, whatever points at it: a database's rows are stacked, so
 *  nothing scrolls sideways (spec 035, T017). Wider than any phone upright;
 *  one held sideways has room for the table. */
export const usePhone = () => useMedia('(max-width: 640px)');
