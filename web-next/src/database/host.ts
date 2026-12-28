import { createContext, useContext, type ReactNode, type RefObject } from 'react';
import type { Peek } from '../../../web/src/peekHistory';
import type { Me, Page } from '../api';

// What a database asks of the app around it (spec 035, T051). A database's own
// screen and one inside a document both stand far from the shell that knows
// these, the second inside an editor that must not know them at all. In the
// first load, so nothing but this is in here.

export type DatabaseHost = {
  /** Whose changes these are. */
  me: NonNullable<Me['user']>;
  /** This account opens rows in a new tab, in views that say nothing else. */
  rowsInNewTab: boolean;
  onOpenInNewTab: (id: string) => void;
  /** This person's favourite pages, for a row's menu. */
  favorites: readonly string[];
  onFavorite: (id: string) => void;
  /** A row beside or over what is on the screen, with its comments when
   *  somebody is about to write one. `from`: the embed it stands in, one of
   *  several in a document, where the focus goes back to. */
  openPeek: (row: Peek, comment?: boolean, from?: HTMLElement | null) => void;
  peekFrom: RefObject<HTMLElement | null>;
  /** The row to comment on, until its page took it up. */
  commenting: string | null;
  onCommenting: () => void;
  /** May this person change what is in this database. */
  mayWrite: (databaseId: string) => boolean;
  /** The workspace a database is in, for what is read of all its pages at
   *  once; undefined while that is not known. */
  workspaceOf: (databaseId: string) => string | undefined;
  /** The properties of a page that is a row, read by itself. */
  properties: (page: Page, canEdit: boolean, onTitle: (title: string) => void) => ReactNode;
};

const Host = createContext<DatabaseHost | null>(null);
export const DatabaseHostProvider = Host.Provider;

export function useDatabaseHost(): DatabaseHost {
  const host = useContext(Host);
  if (!host) throw new Error('A database is drawn outside DatabaseHostProvider');
  return host;
}
