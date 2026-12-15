import { send, type CommentVersion } from '../api';

// What the comments panel sends (spec 017's routes), beside api.ts rather
// than in it: only the panel's own chunk needs these, and api.ts is part of
// every first load (the bundle cap). The list is api.comments, which the page
// loads at once for the marks.
export const commentApi = {
  addComment: (pageId: string, body: string, blockId: string) =>
    send<{ id: string }>('POST', `/api/pages/${encodeURIComponent(pageId)}/comments`, { body, blockId }),
  resolveComment: (id: string, resolved: boolean) => send<unknown>('POST', `/api/comments/${encodeURIComponent(id)}/resolve`, { resolved }),
  editComment: (id: string, body: string) => send<unknown>('PATCH', `/api/comments/${encodeURIComponent(id)}`, { body }),
  deleteComment: (id: string) => send<unknown>('DELETE', `/api/comments/${encodeURIComponent(id)}`),
  commentVersions: (id: string) => send<CommentVersion[]>('GET', `/api/comments/${encodeURIComponent(id)}/versions`),
  /** PUT and DELETE, not a toggle, as web/ sends them: a retried request
   *  lands where it was meant to instead of undoing itself. */
  setReaction: (id: string, reaction: string, on: boolean) =>
    send<unknown>(on ? 'PUT' : 'DELETE', `/api/comments/${encodeURIComponent(id)}/reactions/${encodeURIComponent(reaction)}`),
};
