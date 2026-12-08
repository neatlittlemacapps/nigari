import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, type PageMeta } from '../../api';

// What the custom blocks need to know about the page they are on (spec 033,
// slice 3): its id, and the person's pages for the blocks that show other
// pages (sub-pages, a page link, a database). The list is fetched once per
// page screen, when the first such block is drawn, not by every block.

type PageInfo = { pageId: string };
const Ctx = createContext<PageInfo>({ pageId: '' });

export function PageInfoProvider({ pageId, children }: { pageId: string; children: ReactNode }) {
  return <Ctx.Provider value={{ pageId }}>{children}</Ctx.Provider>;
}

export const usePageId = () => useContext(Ctx).pageId;

let pages: Promise<PageMeta[]> | null = null;
let at = 0;

/** Drops the cached list, so the next block or menu to ask fetches it again
 *  (after the page-link menu made a page). */
export function forgetPages() {
  pages = null;
}

/** The person's pages, or null until they are in. Fetched again when the
 *  copy is older than a minute, so a page made meanwhile shows up, and
 *  again whenever `when` changes. */
export function usePages(when: unknown = true): PageMeta[] | null {
  const [list, setList] = useState<PageMeta[] | null>(null);
  useEffect(() => {
    if (!pages || Date.now() - at > 60_000) {
      at = Date.now();
      pages = api.pages().catch((e) => {
        pages = null; // a later block tries again
        throw e;
      });
    }
    let live = true;
    pages.then(
      (l) => live && setList(l),
      () => live && setList([]),
    );
    return () => {
      live = false;
    };
    // `when`: the page-link menu asks again each time it opens.
  }, [when]);
  return list;
}
