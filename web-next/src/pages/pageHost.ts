import { createContext, useContext } from 'react';
import type { PageMeta } from '../api';

// What a page's head asks of the app around it (spec 037, T004, T005): where
// the page is, what the page list says of it, and the tags of its workspace.
// A page stands on its own screen, beside a database or beside a document,
// and only the shell knows these.

export type Placed = { id: string; parentId?: string };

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
  /** The colours chosen for the workspace's tags, by the tag in lower case. */
  tagColours: Readonly<Record<string, string>>;
  onTagColour: (tag: string, colour: string) => void;
};

const Host = createContext<PageHost | null>(null);
export const PageHostProvider = Host.Provider;

export function usePageHost(): PageHost {
  const host = useContext(Host);
  if (!host) throw new Error('A page is drawn outside PageHostProvider');
  return host;
}
