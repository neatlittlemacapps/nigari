import { compareText } from '../format';

// What Notes mode lists (spec 034, US9, T040), as web/'s NotesList and its
// sidebar's Tags section decide it (web/src/components/NotesList.tsx,
// Sidebar.tsx tagCounts): pure, so scripts/check-notes.mjs holds the new
// frontend to the same notes. Kept apart because each rule hides a page
// quietly when wrong: a row of a database listed as a note, or a tag
// spelled "Work" and "work" filtering half of them.

type Note = {
  id: string;
  type: string;
  trashed: boolean;
  isTemplate: boolean;
  workspaceId: string;
  parentId?: string;
  updatedAt: string;
  tags?: string[];
};

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** The notes of a workspace, newest first: its documents, not in the trash,
 *  not templates, not a database's rows; with a tag, those carrying it. */
export function notesOf<P extends Note>(pages: P[], workspace: string, tag: string | null): P[] {
  const byId = new Map(pages.map((p) => [p.id, p]));
  return pages
    .filter((p) => {
      if (p.trashed || p.isTemplate || p.type !== 'doc' || p.workspaceId !== workspace) return false;
      if (p.parentId && byId.get(p.parentId)?.type === 'collection') return false;
      return !tag || (p.tags ?? []).some((t) => same(t, tag));
    })
    .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0));
}

/** A workspace's tags with how many of its notes carry each, most used
 *  first: one entry for "Work" and "work", spelled as first seen. Counted
 *  over the notes, not every page as web/'s sidebar does: the Tags here
 *  filter the notes, and a count the list then does not show read as notes
 *  missing (code review). */
export function tagsOf(pages: Note[], workspace: string): { tag: string; count: number }[] {
  const count = new Map<string, number>();
  const spelled = new Map<string, string>();
  for (const p of notesOf(pages, workspace, null)) {
    for (const t of new Set((p.tags ?? []).map((x) => x.toLowerCase()))) count.set(t, (count.get(t) ?? 0) + 1);
    for (const t of p.tags ?? []) if (!spelled.has(t.toLowerCase())) spelled.set(t.toLowerCase(), t);
  }
  return [...count.entries()]
    .map(([k, n]) => ({ tag: spelled.get(k) ?? k, count: n }))
    .sort((a, b) => b.count - a.count || compareText(a.tag, b.tag));
}
