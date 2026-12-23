import { useEffect, useState, type MouseEvent } from 'react';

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
 *  it in. */
export function navigate(path: string, replace = false, state: unknown = null) {
  if (path === location.pathname) return;
  if (replace) history.replaceState(state, '', path);
  else history.pushState(state, '', path);
  listeners.forEach((l) => l());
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
