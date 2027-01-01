import { createContext, useContext } from 'react';
import type { PageMeta } from '../api';

// What a page's head asks of the app around it (spec 037, T004, T005): where
// the page is, what the page list says of it, and the tags of its workspace.
// A page stands on its own screen, beside a database or beside a document,
// and only the shell knows these.

export type Placed = { id: string; parentId?: string };

/** A link made here, and what it was made with. */
export type MadeLink = { url: string; days: string; password: string };

export type PageHost = {
  /** Every page the list holds, for the tags in use. */
  pages: readonly PageMeta[];
  /** A page as the list has it now; undefined for a database's row, which the
   *  list leaves out. */
  listed: (id: string) => PageMeta | undefined;
  /** The pages above it, the top one first. */
  above: (page: Placed) => PageMeta[];
  /** The database it is a row of. */
  databaseOf: (page: Placed) => string | undefined;
  /** May make it private, or open again: its owner and the admins of its
   *  workspace, to whom a private page stays open (#1693). */
  mayHide: (page: PageMeta) => boolean;
  /** Whether a public link is live, where this tab knows it newer than the
   *  list or the page has it: nothing tells of a link made or ended, and a
   *  row is in no list. */
  sharedNow: (id: string) => boolean | undefined;
  /** A link was made or ended here, or the server just said how it is. */
  onShared: (id: string, shared: boolean) => void;
  /** The public link this tab made for a page: the server gives an address
   *  once. One for every panel, or a row's menu offers the address that the
   *  row's own page just replaced. */
  linkMade: (id: string) => MadeLink | undefined;
  onLinkMade: (id: string, link: MadeLink | undefined) => void;
  /** This person's favourite pages. */
  favorites: readonly string[];
  /** Makes it a favourite, or no longer. What goes wrong is said by the page
   *  itself (`say`), which may stand over the shell's own messages. */
  onFavourite: (id: string, say: (error: string) => void) => void;
  /** To the trash; answers whether it went. The page on screen gives way to
   *  the one above it. */
  onTrash: (page: Placed, say: (error: string) => void) => Promise<boolean>;
};

const Host = createContext<PageHost | null>(null);
export const PageHostProvider = Host.Provider;

export function usePageHost(): PageHost {
  const host = useContext(Host);
  if (!host) throw new Error('A page is drawn outside PageHostProvider');
  return host;
}
