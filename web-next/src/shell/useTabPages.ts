import { useEffect, useRef, useState } from 'react';
import { api, ApiError, type PageMeta } from '../api';
import { listenHeads, unsavedHead } from '../pages/unsavedHead';

// The pages of tabs the page list does not hold (code review): a database's
// rows, which /api/pages leaves out, and pages deleted for good or out of
// reach. Each is asked for once, as web/ fetches a row's meta for its tab
// (extraPages in web/src/App.tsx): found, its title and icon draw the tab;
// in the trash, or refused as not found or not allowed, its tab goes.
// Anything else (offline, a server error) keeps the tab: a page that cannot
// be checked is not gone.

export type TabPage = PageMeta | 'gone';

export function useTabPages(tabs: string[], listed: (id: string) => boolean, loaded: boolean, current: string | undefined): Map<string, TabPage> {
  const [found, setFound] = useState<Map<string, TabPage>>(new Map());
  // Asked for and not yet answered: each page once, its answer kept even
  // when another arrives first (code review: each answer cancelled the
  // others, and ten row tabs cost up to 55 requests). Only unmounting
  // drops what is still on its way.
  const asking = useRef(new Set<string>());
  // Unanswered (offline, a server error): asked again once the tabs change,
  // not at every render.
  const failed = useRef(new Map<string, string>());
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Its title and icon as they are typed on its page, and once they are saved.
  useEffect(() => {
    const write = (id: string, patch: Partial<PageMeta>) =>
      setFound((m) => {
        const p = m.get(id);
        return p && p !== 'gone' && Object.keys(patch).length ? new Map(m).set(id, { ...p, ...patch }) : m;
      });
    return listenHeads({ changed: (id) => write(id, unsavedHead(id)), saved: write });
  }, []);

  const tabsKey = tabs.join();
  const check = (id: string) => {
    asking.current.add(id);
    const settle = (value: TabPage | null) => {
      asking.current.delete(id);
      if (!value) failed.current.set(id, tabsKey);
      else if (mounted.current) setFound((m) => new Map(m).set(id, value));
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
  };

  // An answer is for as long as it can be trusted (code review: kept for
  // good, a row renamed or trashed kept its first title). A closed tab's
  // goes; a page left, which may have changed while on screen, is asked
  // for again, its tab drawn from the old answer meanwhile.
  const left = useRef(current);
  useEffect(() => {
    const leaving = left.current;
    left.current = current;
    setFound((m) => {
      const keep = [...m].filter(([id]) => tabs.includes(id));
      return keep.length === m.size ? m : new Map(keep);
    });
    if (leaving && leaving !== current && found.has(leaving) && tabs.includes(leaving) && !listed(leaving) && !asking.current.has(leaving)) check(leaving);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabsKey, current]);

  const ask = loaded ? tabs.filter((id) => !listed(id) && !found.has(id) && !asking.current.has(id) && failed.current.get(id) !== tabsKey) : [];
  const key = ask.join();
  useEffect(() => {
    ask.forEach(check);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return found;
}
