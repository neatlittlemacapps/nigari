import { serverMessage } from './serverErrors';

// The existing routes the new frontend uses: the shell's three (spec 031,
// FR-005), and since spec 033 the page list, a page, its workspaces and the
// editor's autosave. No route is added for it.

export type Me = {
  setupRequired: boolean;
  authenticated: boolean;
  user: { id: string; name: string; email: string; color: string; avatar: string } | null;
  prefs: { language?: string };
  version: string;
};

/** A refused request: the reader's sentence and the server's code. */
export class ApiError extends Error {
  constructor(message: string, readonly code: string) {
    super(message);
  }
}

/** A page as the list gives it: what the page list shows. */
export type PageMeta = {
  id: string;
  title: string;
  icon: string;
  updatedAt: string;
  trashed: boolean;
  type: 'doc' | 'collection';
  workspaceId: string;
  isTemplate: boolean;
  /** The page it sits under; empty at the top of a workspace. */
  parentId?: string;
  /** Its place among its siblings. */
  position?: number;
};

/** A page with its body. On a converted instance the body is the new
 *  shape, {"format":"plate","blocks":[…]}; elsewhere BlockNote's array
 *  (spec 033, data-model.md), which this editor does not open. */
export type Page = PageMeta & {
  content: unknown;
  docGen?: number;
};

export type Workspace = { id: string; name: string; role: 'admin' | 'member' | 'viewer' };

/** The query an editor's autosave carries, as web/src/api.ts writes it: the
 *  server holds the save to the document generation it descends from and
 *  answers doc_replaced once that document has been replaced from outside
 *  the editor; replaced=1 sends a last copy only to be kept in the history
 *  (server/docgen.go). */
export function materializeQuery(gen: number | null, replaced: boolean): string {
  if (gen == null) return '?materialize=1';
  return `?materialize=1&gen=${gen}${replaced ? '&replaced=1' : ''}`;
}

async function send<T>(method: string, url: string, body?: unknown, keepalive = false): Promise<T> {
  const res = await fetch(url, {
    method,
    keepalive,
    credentials: 'same-origin',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    let msg = '';
    let code = '';
    try {
      const b = (await res.json()) as { error?: string; code?: string };
      msg = b.error ?? '';
      code = b.code ?? '';
    } catch {
      // Not JSON: a proxy's page. The generic sentence follows.
    }
    throw new ApiError(serverMessage(code, res.status, msg), code);
  }
  return (await res.json()) as T;
}

export const api = {
  me: () => send<Me>('GET', '/api/me'),
  login: (email: string, password: string, code?: string) =>
    send<unknown>('POST', '/api/login', code ? { email, password, code } : { email, password }),
  logout: () => send<unknown>('POST', '/api/logout'),
  pages: () => send<PageMeta[]>('GET', '/api/pages'),
  page: (id: string) => send<Page>('GET', `/api/pages/${encodeURIComponent(id)}`),
  workspaces: () => send<Workspace[]>('GET', '/api/workspaces'),
  /** A new page at the top of a workspace: the page-link menu's "Create". */
  createPage: (workspaceId: string, title: string) => send<PageMeta>('POST', '/api/pages', { workspaceId, title }),
  /** The editor's autosave. keepalive for the one sent as the page closes,
   *  which a normal request would lose. */
  saveBody: (id: string, content: unknown, gen: number | null, replaced: boolean, keepalive = false) =>
    send<unknown>('PATCH', `/api/pages/${encodeURIComponent(id)}${materializeQuery(gen, replaced)}`, { content }, keepalive),
};
