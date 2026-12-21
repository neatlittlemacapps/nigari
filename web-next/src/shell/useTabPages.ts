import { useEffect, useState } from 'react';
import { api, ApiError, type PageMeta } from '../api';

// The pages of tabs the page list does not hold (code review): a database's
// rows, which /api/pages leaves out, and pages deleted for good or out of
// reach. Each is asked for once, as web/ fetches a row's meta for its tab
// (extraPages in web/src/App.tsx): found, its title and icon draw the tab;
// in the trash, or refused as not found or not allowed, its tab goes. Anything else (offline,
// a server error) keeps the tab: a page that cannot be checked is not gone.

export type TabPage = PageMeta | 'gone';

export function useTabPages(tabs: string[], listed: (id: string) => boolean, loaded: boolean): Map<string, TabPage> {
  const [found, setFound] = useState<Map<string, TabPage>>(new Map());
  const ask = loaded ? tabs.filter((id) => !listed(id) && !found.has(id)) : [];
  const key = ask.join();
  useEffect(() => {
    if (!ask.length) return;
    let live = true;
    for (const id of ask) {
      api.page(id).then(
        // In the trash is gone too, as web/'s resolver has it (code review).
        // The list holds trashed rows, so it says so first; this is for a
        // page asked for that the list will never hold.
        (p) => live && setFound((m) => new Map(m).set(id, p.trashed ? 'gone' : p)),
        (e: unknown) => {
          const status = e instanceof ApiError ? e.status : 0;
          if (live && (status === 404 || status === 403)) setFound((m) => new Map(m).set(id, 'gone'));
        },
      );
    }
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return found;
}
