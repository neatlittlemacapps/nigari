import { useEffect, useRef, useState } from 'react';
import { api, ApiError, type PageMeta } from '../api';

// The pages of tabs the page list does not hold (code review): a database's
// rows, which /api/pages leaves out, and pages deleted for good or out of
// reach. Each is asked for once, as web/ fetches a row's meta for its tab
// (extraPages in web/src/App.tsx): found, its title and icon draw the tab;
// in the trash, or refused as not found or not allowed, its tab goes.
// Anything else (offline, a server error) keeps the tab: a page that cannot
// be checked is not gone.

export type TabPage = PageMeta | 'gone';

export function useTabPages(tabs: string[], listed: (id: string) => boolean, loaded: boolean): Map<string, TabPage> {
  const [found, setFound] = useState<Map<string, TabPage>>(new Map());
  // Asked for and not yet answered: each page once, its answer kept even
  // when another arrives first (code review: each answer cancelled the
  // others, and ten row tabs cost up to 55 requests). Only unmounting
  // drops what is still on its way.
  const asking = useRef(new Set<string>());
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const ask = loaded ? tabs.filter((id) => !listed(id) && !found.has(id) && !asking.current.has(id)) : [];
  const key = ask.join();
  useEffect(() => {
    for (const id of ask) {
      asking.current.add(id);
      // Unanswered (offline, a server error) stays asked: the tab keeps
      // "Untitled" until the next visit rather than asking at every render.
      const settle = (value: TabPage | null) => {
        if (!value) return;
        asking.current.delete(id);
        if (mounted.current) setFound((m) => new Map(m).set(id, value));
      };
      api.page(id).then(
        // In the trash is gone too, as web/'s resolver has it (code review).
        // The list holds trashed rows, so it says so first; this is for a
        // page asked for that the list will never hold.
        (p) => settle(p.trashed ? 'gone' : p),
        (e: unknown) => {
          const status = e instanceof ApiError ? e.status : 0;
          settle(status === 404 || status === 403 ? 'gone' : null);
        },
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return found;
}
