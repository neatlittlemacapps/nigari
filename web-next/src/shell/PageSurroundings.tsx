import { useMemo, useRef, useState, type ReactNode } from 'react';
import type { PageMeta, Workspace } from '../api';
import { PageHostProvider, type MadeLink, type PageHost } from '../pages/pageHost';
import { ancestors } from './pageTree';
import type { PageCommands } from './usePageCommands';

// What a page's head asks of the app (spec 037, pages/pageHost.ts), from the
// shell's page list.

type Props = {
  /** Who is signed in. */
  me: string;
  workspaces: readonly Workspace[];
  pages: PageMeta[] | null;
  /** Which reading of the list this is (useShelf.ts). */
  read: number;
  byId: ReadonlyMap<string, PageMeta>;
  favorites: readonly string[];
  commands: PageCommands;
  children: ReactNode;
};

export function PageSurroundings({ me, workspaces, pages, read, byId, favorites, commands, children }: Props) {
  // The commands are new on every draw of the shell; a page is drawn anew only
  // for what it shows.
  const now = useRef(commands);
  now.current = commands;
  // `of`: the reading of the list it was newer than. The next one knows it
  // itself. Not the list, which is another one as soon as a title is typed.
  const [sharing, setSharing] = useState<Readonly<Record<string, { on: boolean; of: number }>>>({});
  const [links, setLinks] = useState<Readonly<Record<string, MadeLink | undefined>>>({});
  const parentOf = useMemo(() => new Map((pages ?? []).flatMap((p) => (p.parentId ? [[p.id, p.parentId] as [string, string]] : []))), [pages]);
  const host = useMemo<PageHost>(
    () => ({
      pages: pages ?? [],
      listed: (id) => byId.get(id),
      above: ({ parentId }) => (parentId ? [parentId, ...ancestors(parentOf, parentId)] : []).flatMap((id) => byId.get(id) ?? []).reverse(),
      databaseOf: ({ parentId }) => (parentId && byId.get(parentId)?.type === 'collection' ? parentId : undefined),
      mayHide: (page) => page.ownerId === me || workspaces.find((w) => w.id === (byId.get(page.id) ?? page).workspaceId)?.role === 'admin',
      sharedNow: (id) => (sharing[id] && (!byId.has(id) || sharing[id].of === read) ? sharing[id].on : undefined),
      onShared: (id, on) => {
        setSharing((s) => ({ ...s, [id]: { on, of: read } }));
        // The sidebar's mark, and every place that reads the list.
        if (byId.has(id)) now.current.reload();
      },
      linkMade: (id) => links[id],
      onLinkMade: (id, link) => setLinks((all) => ({ ...all, [id]: link })),
      favorites,
      onFavourite: (id, say) => now.current.favourite(id, say),
      onTrash: (page, say) => now.current.trash(page, say),
    }),
    [pages, read, byId, parentOf, favorites, workspaces, me, sharing, links],
  );
  return <PageHostProvider value={host}>{children}</PageHostProvider>;
}
