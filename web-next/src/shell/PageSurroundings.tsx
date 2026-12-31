import { useMemo, type ReactNode } from 'react';
import type { PageMeta } from '../api';
import { PageHostProvider, type PageHost } from '../pages/pageHost';
import { ancestors } from './pageTree';

// What a page's head asks of the app (spec 037, pages/pageHost.ts), from the
// shell's page list.

type Props = {
  pages: PageMeta[] | null;
  byId: ReadonlyMap<string, PageMeta>;
  children: ReactNode;
};

export function PageSurroundings({ pages, byId, children }: Props) {
  const parentOf = useMemo(() => new Map((pages ?? []).flatMap((p) => (p.parentId ? [[p.id, p.parentId] as [string, string]] : []))), [pages]);
  const host = useMemo<PageHost>(
    () => ({
      pages: pages ?? [],
      listed: (id) => byId.get(id),
      above: ({ parentId }) => (parentId ? [parentId, ...ancestors(parentOf, parentId)] : []).flatMap((id) => byId.get(id) ?? []).reverse(),
      databaseOf: ({ parentId }) => (parentId && byId.get(parentId)?.type === 'collection' ? parentId : undefined),
    }),
    [pages, byId, parentOf],
  );
  return <PageHostProvider value={host}>{children}</PageHostProvider>;
}
