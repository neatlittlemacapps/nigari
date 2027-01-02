import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, type HeadPatch, type PageMeta, type Workspace } from '../api';
import { announceCaughtUp, announceRows } from '../live';
import { draftsOfHeads, listenHeads } from '../pages/unsavedHead';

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
// What is typed in a page's head shows here as it is typed (spec 037, T005):
// laid over the list until it is saved, then written into it.
// The page screen's own socket (the document's) is apart and unchanged.

export type Shelf = {
  /** null until the first answer. */
  pages: PageMeta[] | null;
  /** The templates of every workspace, which `pages` leaves out (spec 037). */
  templates: PageMeta[];
  favorites: string[];
  /** Shows at once; rejects with the server's refusal, taken back. */
  toggleFavorite: (id: string) => Promise<unknown>;
  workspaces: Workspace[];
  /** The first load failed: the sidebar says so rather than show nothing. */
  failed: boolean;
  reload: () => void;
  /** Another number once the list was read again. `pages` is also a new list
   *  for each letter typed in a title. */
  read: number;
};

/** The pages with these changes in them; the same list where none is in it. */
const written = (pages: PageMeta[], changes: ReadonlyMap<string, HeadPatch>): PageMeta[] =>
  pages.some((p) => changes.has(p.id)) ? pages.map((p) => (changes.has(p.id) ? { ...p, ...changes.get(p.id) } : p)) : pages;

export function useShelf(): Shelf {
  const [pages, setPages] = useState<PageMeta[] | null>(null);
  const [templates, setTemplates] = useState<PageMeta[]>([]);
  const [read, setRead] = useState(0);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [failed, setFailed] = useState(false);
  const [nonce, setNonce] = useState(0);
  // Loads can overlap (an event, the window's focus): only the newest
  // answer counts, or a slow older one would bring back a page just moved.
  const seq = useRef(0);
  const opened = useRef(false);
  const loading = useRef(false);
  const [drafts, setDrafts] = useState(draftsOfHeads);

  const reload = useCallback(() => {
    const n = ++seq.current;
    loading.current = true;
    // Without the templates the pages are still there: the last ones stay.
    Promise.all([api.pages(), api.favorites().catch(() => [] as string[]), api.workspaces(), api.templates().catch(() => null)]).then(
      ([p, f, w, tpl]) => {
        if (n !== seq.current) return;
        loading.current = false;
        setPages(p);
        if (tpl) setTemplates(tpl);
        setRead(n);
        setFavorites(f);
        // The same answer keeps the old list, so nothing that depends on it
        // draws again for a mere change of window.
        setWorkspaces((cur) => (JSON.stringify(cur) === JSON.stringify(w) ? cur : w));
        setFailed(false);
      },
      () => {
        if (n !== seq.current) return;
        loading.current = false;
        setFailed(true);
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

  useEffect(
    () =>
      listenHeads({
        changed: () => setDrafts(draftsOfHeads()),
        saved: (id, patch) => {
          setDrafts(draftsOfHeads());
          setPages((cur) => cur && written(cur, new Map([[id, patch]])));
          setTemplates((cur) => written(cur, new Map([[id, patch]])));
          // A list on its way may have been read before this was saved.
          if (loading.current) reload();
        },
      }),
    [reload],
  );
  const shown = useMemo(() => pages && written(pages, drafts), [pages, drafts]);
  const shownTemplates = useMemo(() => written(templates, drafts), [templates, drafts]);

  // A star answers at once, and a second press undoes the first whatever the
  // connection (code review: until the list was read again it did not change,
  // and both presses asked for the same). Laid over the list until the last
  // press has its answer; refused, the list shows again as it was.
  const [starred, setStarred] = useState<ReadonlyMap<string, boolean>>(new Map());
  const stars = useRef(new Map<string, number>());
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const shownFavorites = useMemo(
    () => (starred.size ? [...favorites.filter((id) => starred.get(id) !== false), ...[...starred].flatMap(([id, on]) => (on && !favorites.includes(id) ? [id] : []))] : favorites),
    [favorites, starred],
  );
  const toggleFavorite = (id: string) => {
    const on = !shownFavorites.includes(id);
    const press = (stars.current.get(id) ?? 0) + 1;
    stars.current.set(id, press);
    setStarred((cur) => new Map(cur).set(id, on));
    const sent = queue.current
      .then(() => api.favourite(id, on))
      .then(() => setFavorites((cur) => (on === cur.includes(id) ? cur : on ? [...cur, id] : cur.filter((f) => f !== id))))
      .finally(() => {
        if (stars.current.get(id) !== press) return;
        setStarred((cur) => {
          const rest = new Map(cur);
          rest.delete(id);
          return rest;
        });
      });
    queue.current = sent.catch(() => {});
    return sent;
  };
  return { pages: shown, templates: shownTemplates, favorites: shownFavorites, toggleFavorite, workspaces, failed, reload, read };
}
