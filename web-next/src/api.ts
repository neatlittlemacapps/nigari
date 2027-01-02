import { serverMessage } from './serverErrors';
import type { AggResult } from '../../web/src/chartLayout';
import type { CollectionConfig, PropDef, ViewDef, ViewsLock } from '../../web/src/types';
import type { PersonalViewState } from '../../web/src/viewState';
import { formatNumber } from './format';
import { t } from './i18n';

// The existing routes the new frontend uses: the shell's three (spec 031,
// FR-005), and since spec 033 the page list, a page, its workspaces, the
// editor's autosave and a database embed's config and rows, and since slice 6
// a page's comments (spec 017's routes). No route is added for it.

export type Me = {
  setupRequired: boolean;
  authenticated: boolean;
  user: { id: string; name: string; email: string; color: string; avatar: string } | null;
  /** The account's preferences (GET /api/me), the whole set: a PUT replaces
   *  it, so a change sends the others back as they were. */
  prefs: Prefs;
  version: string;
};

/** The account's preferences. Only the language is read here; the rest
 *  (region, time zone, clock, …) are kept as the server gave them. */
export type Prefs = { language?: string; timeZone?: string; clock?: string; weekStart?: string } & Record<string, unknown>;

/** A refused request: the reader's sentence, the server's code and the
 *  HTTP status (a gone page is told from an unreachable server by it). */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly status = 0,
  ) {
    super(message);
  }
}

/** A page as the list gives it: what the page list shows. */
export type PageMeta = {
  id: string;
  title: string;
  icon: string;
  /** An uploaded picture's address, or "gradient:…"; empty for none. */
  cover?: string;
  /** A line under the title. */
  description?: string;
  updatedAt: string;
  trashed: boolean;
  type: 'doc' | 'collection';
  workspaceId: string;
  /** Who made it. */
  ownerId?: string;
  /** 'private': only its owner and the workspace's admins see it. */
  visibility?: 'workspace' | 'private';
  /** A row's values, and what a page keeps of its looks (`_fullWidth`). */
  props?: Record<string, unknown>;
  isTemplate: boolean;
  /** The page it sits under; empty at the top of a workspace. */
  parentId?: string;
  /** Its place among its siblings. */
  position?: number;
  /** A public link is live: the tree marks it "Shared". */
  shared?: boolean;
  /** When it went to the trash, and who sent it, as far as the activity log
   *  can tell (server/trash.go): empty when it cannot. */
  trashedAt?: string;
  trashedBy?: string;
  trashedByAgent?: boolean;
  /** Its tags, as written (Notes mode filters by them, case aside). */
  tags?: string[];
  /** Its text's start, plain (the server's, for the notes list). */
  snippet?: string;
};

/** What stands at the head of a page and is changed there. */
export type HeadPatch = { title?: string; icon?: string; cover?: string; description?: string; tags?: string[] };

/** A page with its body. On a converted instance the body is the new
 *  shape, {"format":"plate","blocks":[…]}; elsewhere BlockNote's array
 *  (spec 033, data-model.md), which this editor does not open. */
export type Page = PageMeta & {
  content: unknown;
  docGen?: number;
};

/** A database's properties and views (GET /api/collections/{id}), in the
 *  stored shape both frontends read. */
export type { CollectionConfig, PropDef };
export type Row = { id: string; title: string; icon: string; props: Record<string, unknown>; tags?: string[]; /** Its place in the database's own order. */ position?: number; /** Its page's cover: an address, or "gradient:…". */ cover?: string; /** The first picture in its text. */ firstImage?: string };
/** Beside which row, and on which side of it. */
export type RowSpot = { anchor: string; side: 'after' | 'before' };
export type RowFilter = { property: string; op?: string; value: string; values?: string[]; value2?: string };
/** What a chart asks for. `groupBy` empty: one number for all rows. The last
 *  three are for Each row alone: the bars drawn, their order, those hidden. */
export type ChartRequest = { groupBy: string; period?: string; aggregate: string; aggregateProp?: string; filters: RowFilter[]; statusGroups?: boolean; today: string; limit?: number; sort?: string; hidden?: string[] };

/** A comment as GET /api/pages/{id}/comments gives it (server/comments.go,
 *  commentJSON). blockId is empty for a comment on the whole page. */
export type Comment = {
  id: string;
  blockId: string;
  authorId: string;
  authorName: string;
  authorAvatar?: string;
  body: string;
  createdAt: string;
  resolvedAt: string | null;
  editedAt: string | null;
  reactions: { reaction: string; count: number; users: { id: string; name: string }[]; mine: boolean }[];
};
export type CommentVersion = { body: string; replacedAt: string };

export type Workspace = {
  id: string;
  name: string;
  role: 'admin' | 'member' | 'viewer';
  /** Its symbol, as a page icon is stored; '' for none. */
  icon?: string;
  /** 'mixed' files documents and databases in one tree; anything else is
   *  web/'s default, Documents and Collections apart. */
  treeMode?: string;
};

/** The query an editor's autosave carries, as web/src/api.ts writes it: the
 *  server holds the save to the document generation it descends from and
 *  answers doc_replaced once that document has been replaced from outside
 *  the editor; replaced=1 sends a last copy only to be kept in the history
 *  (server/docgen.go). */
export function materializeQuery(gen: number | null, replaced: boolean): string {
  if (gen == null) return '?materialize=1';
  return `?materialize=1&gen=${gen}${replaced ? '&replaced=1' : ''}`;
}

export async function send<T>(method: string, url: string, body?: unknown, keepalive = false): Promise<T> {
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
    let data: Record<string, unknown> = {};
    try {
      const b = (await res.json()) as { error?: string; code?: string } & Record<string, unknown>;
      msg = b.error ?? '';
      code = b.code ?? '';
      data = b;
    } catch {
      // Not JSON: a proxy's page. The generic sentence follows.
    }
    throw new ApiError(serverMessage(code, res.status, msg, data), code, res.status);
  }
  return (await res.json()) as T;
}

/** Everyone in a workspace, whom a person property can name. */
export type Member = { userId: string; name: string; role: string; avatar?: string };

/** What a file may weigh (the server's cap, server/files.go). */
export const UPLOAD_MAX = 50 << 20;

/** A file the server has: its address and, sent with a public form, the claim
 *  that goes along with the answers (server/form_uploads.go). */
export type Uploaded = { url: string; name?: string; claim?: string };

/** Sends one file and answers where it is. XHR, not fetch, which tells no
 *  upload progress. No page is named: the server records which row holds the
 *  file when the value is stored (server/filesprop.go). */
function sendFile(path: string, file: File, onProgress: (share: number) => void): Promise<Uploaded> {
  return new Promise((resolve, reject) => {
    if (file.size > UPLOAD_MAX) return reject(new ApiError(t('File too large ({size}), 50 MB max.', { size: `${formatNumber(Math.ceil(file.size / (1 << 20)))} MB` }), 'file_too_large', 413));
    const xhr = new XMLHttpRequest();
    xhr.open('POST', path);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      let body: Partial<Uploaded> & { error?: string; code?: string } = {};
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        /* a proxy's page: the sentence below */
      }
      if (xhr.status >= 200 && xhr.status < 300 && body.url) return resolve({ url: body.url, name: body.name, claim: body.claim });
      const said = xhr.status === 413 ? t('The file is too large for this instance.') : (body.error ?? t('Upload failed'));
      reject(new ApiError(body.code ? serverMessage(body.code, xhr.status, said) : said, body.code ?? '', xhr.status));
    };
    xhr.onerror = () => reject(new ApiError(t('Upload failed: no connection to the server.'), '', 0));
    const form = new FormData();
    form.append('file', file);
    xhr.send(form);
  });
}

/** What a visitor gets of a shared form (GET /api/public/form/{token}): what
 *  it says and the fields it asks for, and nothing else of the database. */
export type PublicForm = { title: string; icon: string; formTitle?: string; formDesc?: string; formSubmit?: string; schema: PropDef[] };

/** A kept version of a page (GET /api/pages/{id}/revisions). `authorName` is
 *  the account it was saved as: an agent's is the person's it belongs to.
 *  `current`: the page's text has not changed since. */
export type Revision = { id: string; createdAt: string; authorId: string; authorName: string; title: string; by: 'human' | 'agent' | 'unknown'; current?: boolean };

/** A page found by its text (GET /api/search). */
export type SearchResult = { id: string; title: string; icon: string; snippet: string };

export const api = {
  me: () => send<Me>('GET', '/api/me'),
  login: (email: string, password: string, code?: string) =>
    send<unknown>('POST', '/api/login', code ? { email, password, code } : { email, password }),
  logout: () => send<unknown>('POST', '/api/logout'),
  /** Replaces the account's preferences; answers with what was stored. */
  putPrefs: (prefs: Prefs) => send<Prefs>('PUT', '/api/me/prefs', prefs),
  pages: () => send<PageMeta[]>('GET', '/api/pages'),
  page: (id: string) => send<Page>('GET', `/api/pages/${encodeURIComponent(id)}`),
  workspaces: () => send<Workspace[]>('GET', '/api/workspaces'),
  /** The person's favourite pages, in their order (ids). */
  favorites: () => send<string[]>('GET', '/api/favorites'),
  /** A new page at the top of a workspace: the page-link menu's "Create". */
  createPage: (workspaceId: string, title: string, parentId: string | null = null, type: 'doc' | 'collection' = 'doc') =>
    send<PageMeta>('POST', '/api/pages', { workspaceId, title, parentId, type }),
  /** Its head (rename among them), or a move: a new parent (null for the top
   *  level) and a place among its pages. */
  updatePage: (id: string, patch: HeadPatch & { parentId?: string | null; position?: number }) =>
    send<PageMeta>('PATCH', `/api/pages/${encodeURIComponent(id)}`, patch),
  setVisibility: (id: string, visibility: 'workspace' | 'private') => send<unknown>('PATCH', `/api/pages/${encodeURIComponent(id)}`, { visibility }),
  /** To the top of another workspace, with every page under it. */
  moveToWorkspace: (id: string, workspaceId: string) => send<unknown>('PATCH', `/api/pages/${encodeURIComponent(id)}`, { workspaceId }),
  /** The colours chosen for a workspace's tags, by the tag in lower case. */
  tagColours: (workspaceId: string) => send<Record<string, string>>('GET', `/api/tag-colors?workspace=${encodeURIComponent(workspaceId)}`),
  /** 'default': back to the colour every tag has by itself. */
  setTagColour: (workspaceId: string, tag: string, color: string) => send<unknown>('PUT', '/api/tag-colors', { workspaceId, tag, color }),
  duplicatePage: (id: string) => send<{ id: string }>('POST', `/api/pages/${encodeURIComponent(id)}/duplicate`),
  /** The templates of this person's workspaces: none is in the page list. */
  templates: () => send<PageMeta[]>('GET', '/api/templates'),
  /** A copy of the page, which becomes the template. */
  saveAsTemplate: (id: string) => send<{ id: string }>('POST', `/api/pages/${encodeURIComponent(id)}/duplicate?asTemplate=1`),
  /** A page made from a template, beside it and with its title. */
  pageFromTemplate: (id: string) => send<{ id: string }>('POST', `/api/pages/${encodeURIComponent(id)}/duplicate?fromTemplate=1`),
  /** An ordinary page again, where it was. */
  removeTemplateFlag: (id: string) => send<unknown>('PATCH', `/api/pages/${encodeURIComponent(id)}`, { isTemplate: false }),
  /** What a page holds, as its Markdown export; of a database its first rows. */
  exportText: async (id: string, rows: number): Promise<string> => {
    const res = await fetch(`/api/export/${encodeURIComponent(id)}?rows=${rows}`, { credentials: 'same-origin' });
    if (!res.ok) throw new ApiError(serverMessage('', res.status, '', {}), '', res.status);
    return res.text();
  },
  /** To the trash, with every page under it. */
  trashPage: (id: string) => send<{ ok: boolean }>('DELETE', `/api/pages/${encodeURIComponent(id)}`),
  restorePage: (id: string) => send<{ ok: boolean }>('POST', `/api/pages/${encodeURIComponent(id)}/restore`),
  deleteForever: (id: string) => send<{ ok: boolean }>('DELETE', `/api/pages/${encodeURIComponent(id)}?permanent=1`),
  /** Pages matching the text across the person's workspaces, best first:
   *  the passage that matched, its matches between \u0001 and \u0002. */
  search: (q: string) => send<SearchResult[]>('GET', `/api/search?q=${encodeURIComponent(q)}`),
  favourite: (id: string, on: boolean) => send<unknown>(on ? 'POST' : 'DELETE', `/api/favorites/${encodeURIComponent(id)}`),
  /** A database embed's columns and views, and its rows under the open
   *  view's filters and sort, sent as web/src/api.ts sends them. */
  collection: (id: string) => send<CollectionConfig>('GET', `/api/collections/${encodeURIComponent(id)}`),
  rows: (id: string, filters: RowFilter[], sort: { property: string; dir: 'asc' | 'desc' } | null | undefined, limit: number, more: { offset?: number; today?: string } = {}) => {
    const p = new URLSearchParams({ limit: String(limit) });
    if (more.offset) p.set('offset', String(more.offset));
    // The reader's day: "today" in a filter is theirs, not the server's.
    if (more.today) p.set('today', more.today);
    for (const f of filters) {
      if (f.values?.length || f.value2) p.append('filter', JSON.stringify(f));
      else p.append('filter', `${f.property}:${f.op ?? ''}:${f.value}`);
    }
    if (sort) p.set('sort', `${sort.property}:${sort.dir}`);
    return send<{ rows: Row[]; total: number }>('GET', `/api/collections/${encodeURIComponent(id)}/rows?${p}`);
  },
  /** A chart's numbers: one for each group of the rows these filters let
   *  through, computed on the server. */
  aggregate: (id: string, ask: ChartRequest) => send<AggResult>('POST', `/api/collections/${encodeURIComponent(id)}/aggregate`, ask),
  /** Replaces a database's properties; its views stay as they are, unless
   *  they change with them (a property they use is deleted). */
  putSchema: (id: string, schema: PropDef[], views?: ViewDef[]) => send<unknown>('PUT', `/api/collections/${encodeURIComponent(id)}`, { schema, views }),
  /** What this person changed in a database's views for themselves. */
  personal: (id: string) => send<{ states: Record<string, PersonalViewState> }>('GET', `/api/collections/${encodeURIComponent(id)}/personal`),
  /** null: nothing of their own is left there. keepalive as for saveBody. */
  putPersonal: (id: string, scope: string, state: PersonalViewState | null, keepalive = false) =>
    send<unknown>(state ? 'PUT' : 'DELETE', `/api/collections/${encodeURIComponent(id)}/personal/${encodeURIComponent(scope)}`, state ?? undefined, keepalive),
  /** Replaces a database's views; its properties stay as they are. */
  putViews: (id: string, views: ViewDef[]) => send<unknown>('PUT', `/api/collections/${encodeURIComponent(id)}`, { views }),
  /** One value of a row, the others left alone. */
  setValue: (rowId: string, prop: string, value: unknown) => send<unknown>('PATCH', `/api/pages/${encodeURIComponent(rowId)}`, { propsPatch: { [prop]: value } }),
  /** Several values of a row, saved together or not at all. */
  setValues: (rowId: string, propsPatch: Readonly<Record<string, unknown>>) => send<unknown>('PATCH', `/api/pages/${encodeURIComponent(rowId)}`, { propsPatch }),
  /** A row made in a view: the server gives it the values the view's filters
   *  ask for, under `props`, and says whether the view shows it. A document's
   *  own view is not the server's to look up: its filters go along instead. */
  addRow: (collectionId: string, view: { viewId: string } | { viewFilters: RowFilter[] }, props: Record<string, unknown> = {}, after?: string) =>
    send<Row & { matchesView?: boolean }>('POST', '/api/pages', { parentId: collectionId, title: '', type: 'doc', props, ...view, after }),
  /** A row put beside another in the database's own order. */
  /** With `propsPatch`, values that go with the move (another group's), or not
   *  at all when it is refused. */
  placeRow: (rowId: string, { anchor, side }: RowSpot, propsPatch?: Record<string, unknown>) => send<{ position: number }>('POST', `/api/pages/${encodeURIComponent(rowId)}/place`, { [side]: anchor, propsPatch }),
  /** Keeps a database's views as they are, for everyone, until somebody
   *  unlocks them. */
  lockViews: (id: string, on: boolean) => send<{ viewsLocked: ViewsLock | null }>(on ? 'PUT' : 'DELETE', `/api/collections/${encodeURIComponent(id)}/lock`),
  members: (workspaceId: string) => send<Member[]>('GET', `/api/workspaces/${encodeURIComponent(workspaceId)}/members`),
  upload: (file: File, onProgress: (share: number) => void) => sendFile('/api/upload', file, onProgress),
  /** A row made with a form, inside: its name and its values at once. */
  answerForm: (collectionId: string, title: string, props: Record<string, unknown>) => send<unknown>('POST', '/api/pages', { parentId: collectionId, title, type: 'doc', props }),
  /** Whether a form's public link is live; which one, the server cannot say
   *  (it keeps a hash). Sharing makes a new one and ends the last. */
  formShared: (collectionId: string) => send<{ shared: boolean }>('GET', `/api/collections/${encodeURIComponent(collectionId)}/form-share`),
  shareForm: (collectionId: string) => send<{ url: string }>('POST', `/api/collections/${encodeURIComponent(collectionId)}/form-share`, {}),
  revokeForm: (collectionId: string) => send<unknown>('DELETE', `/api/collections/${encodeURIComponent(collectionId)}/form-share`),
  /** A page's public link: a new one, and the last ends (spec 037). The
   *  address is absolute where the instance has one of its own; the server
   *  keeps a hash of it, so it is given this once. */
  sharePage: (id: string, expiresInDays: number, password: string) => send<{ url: string }>('POST', `/api/pages/${encodeURIComponent(id)}/share`, { expiresInDays, password }),
  /** Whether a page's address still opens something, asked as a visitor: a
   *  link replaced elsewhere leaves the page shared, and this address dead. */
  linkOpens: (url: string) => fetch(`/api/public/${encodeURIComponent(url.split('/').pop()!)}`, { method: 'HEAD' }).then((res) => res.status !== 404),
  unsharePage: (id: string) => send<unknown>('DELETE', `/api/pages/${encodeURIComponent(id)}/share`),
  /** The visitor's side of it, without an account. */
  publicForm: (token: string) => send<PublicForm>('GET', `/api/public/form/${encodeURIComponent(token)}`),
  answerPublicForm: (token: string, title: string, props: Record<string, unknown>) => send<unknown>('POST', `/api/public/form/${encodeURIComponent(token)}/submit`, { title, props }),
  uploadToPublicForm: (token: string, file: File, onProgress: (share: number) => void) => sendFile(`/api/public/form/${encodeURIComponent(token)}/upload`, file, onProgress),
  /** A page's versions, newest first, without their text. */
  revisions: (pageId: string) => send<Revision[]>('GET', `/api/pages/${encodeURIComponent(pageId)}/revisions`),
  /** One of them with its text, in the shape the page's own has. */
  revision: (pageId: string, id: string) => send<{ title: string; content: unknown }>('GET', `/api/pages/${encodeURIComponent(pageId)}/revisions/${encodeURIComponent(id)}`),
  /** Puts its text back; what is there now is kept as a version first. */
  restoreRevision: (pageId: string, id: string) => send<unknown>('POST', `/api/pages/${encodeURIComponent(pageId)}/revisions/${encodeURIComponent(id)}/restore`),
  comments: (pageId: string) => send<Comment[]>('GET', `/api/pages/${encodeURIComponent(pageId)}/comments`),
  /** How many open ones each page of a workspace has; none is not listed. */
  commentCounts: (workspaceId: string) => send<{ [pageId: string]: number }>('GET', `/api/comment-counts?workspaceId=${encodeURIComponent(workspaceId)}`),
  /** The editor's autosave. keepalive for the one sent as the page closes,
   *  which a normal request would lose. */
  saveBody: (id: string, content: unknown, gen: number | null, replaced: boolean, keepalive = false) =>
    send<unknown>('PATCH', `/api/pages/${encodeURIComponent(id)}${materializeQuery(gen, replaced)}`, { content }, keepalive),
};
