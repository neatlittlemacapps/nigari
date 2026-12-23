import { useCallback, useEffect, useRef, useState } from 'react';
import { api, type PageMeta, type Workspace } from '../api';
import { announceCaughtUp, announceRows } from '../live';

// The shell's pages, favourites and workspaces, kept current (spec 034, T009,
// R6); named apart from the editor's usePages, which caches the list for its
// link menu. One event stream for the whole shell, as web/src/App.tsx keeps it, for
// the reasons it gives there:
// - every (re)connect reloads: EventSource reconnects on its own but replays
//   nothing, so whatever changed during the gap would stay unseen;
// - a `pages` event reloads after 250 ms, so a burst of changes is one load;
// - 60 s of silence rebuilds the stream: the server pings every 25 s, and a
//   dead connection never fires onerror, it just goes quiet;
// - coming back to the window reloads too: a machine that slept may not
//   notice its stream died.
// A `rows` event is a database's: passed on to the screen that draws it
// (live.ts), as is every reconnect, after which that screen reads again.
// The page screen's own socket (the document's) is apart and unchanged.

export type Shelf = {
  /** null until the first answer. */
  pages: PageMeta[] | null;
  favorites: string[];
  workspaces: Workspace[];
  /** The first load failed: the sidebar says so rather than show nothing. */
  failed: boolean;
  reload: () => void;
};

export function useShelf(): Shelf {
  const [pages, setPages] = useState<PageMeta[] | null>(null);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [failed, setFailed] = useState(false);
  const [nonce, setNonce] = useState(0);
  // Loads can overlap (an event, the window's focus): only the newest
  // answer counts, or a slow older one would bring back a page just moved.
  const seq = useRef(0);
  const opened = useRef(false);

  const reload = useCallback(() => {
    const n = ++seq.current;
    Promise.all([api.pages(), api.favorites().catch(() => [] as string[]), api.workspaces()]).then(
      ([p, f, w]) => {
        if (n !== seq.current) return;
        setPages(p);
        setFavorites(f);
        // The same answer keeps the old list, so nothing that depends on it
        // draws again for a mere change of window.
        setWorkspaces((cur) => (JSON.stringify(cur) === JSON.stringify(w) ? cur : w));
        setFailed(false);
      },
      () => {
        if (n === seq.current) setFailed(true);
      },
    );
  }, []);

  // The first load does not wait for the stream: a proxy that holds event
  // streams back would leave the sidebar empty.
  useEffect(reload, [reload]);

  useEffect(() => {
    const es = new EventSource('/api/events');
    let watchdog: number | undefined;
    let timer: number | undefined;
    const heard = () => {
      window.clearTimeout(watchdog);
      watchdog = window.setTimeout(() => setNonce((x) => x + 1), 60000);
    };
    es.onopen = () => {
      heard();
      reload();
      // Not the first connection: what is on the screen is being read now.
      if (opened.current) announceCaughtUp();
      opened.current = true;
    };
    es.onmessage = (e) => {
      heard();
      try {
        const msg = JSON.parse(e.data as string) as { type?: string; collection?: string };
        if (msg.type === 'pages') {
          window.clearTimeout(timer);
          timer = window.setTimeout(reload, 250);
        } else if (msg.type === 'rows' && msg.collection) announceRows(msg.collection);
      } catch {
        /* not ours to read: a later server's message */
      }
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') reload();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    window.addEventListener('online', onVisible);
    window.addEventListener('online', announceCaughtUp);
    return () => {
      window.clearTimeout(watchdog);
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
      window.removeEventListener('online', onVisible);
      window.removeEventListener('online', announceCaughtUp);
      es.close();
    };
  }, [reload, nonce]);

  return { pages, favorites, workspaces, failed, reload };
}
