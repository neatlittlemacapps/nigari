import { useEffect, useMemo, useState } from 'react';
import type { PageMeta } from '../api';
import { t } from '../i18n';
import { formatRelative } from '../format';
import { SearchBox, type SearchRow } from '../ui/SearchBox';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Button } from '../ui/Button';
import { MenuIcon } from '../editor/menuIcons';
import { DatabaseIcon } from '../editor/icons';
import { PageIcon } from './icons';

// The trash (spec 034, T028; mockup C4): the workspace's pages in the trash,
// newest first, in SearchBox's list form, with Restore and Delete forever on
// each. A chunk of its own, loaded the first time it opens.
//
// A page that went to the trash with its parent is not listed apart: it comes
// back with the parent, so its row would be a second way to the same thing.
// One trashed on its own before its parent keeps its own row (the server
// restores what went together, server/pages.go restoreTree). The list is
// derived from the pages the shell keeps current (T009), so a page trashed in
// another tab or by an agent shows here at once. A template is listed too
// (spec 037, T027): left out, one in the trash could not be had back.

export type TrashProps = {
  open: boolean;
  onClose: () => void;
  pages: PageMeta[];
  workspace: string;
  /** Not a reader: Restore and Delete forever change the workspace, and a
   *  reader is offered nothing that does (FR-006, code review). */
  canWrite: boolean;
  touch: boolean;
  /** Whether it went: a refusal closes the trash to be read. */
  onRestore: (id: string) => Promise<boolean>;
  onDeleteForever: (id: string) => Promise<boolean>;
};

/** The trash's rows: each page that went on its own, newest first. */
export function trashRows(pages: PageMeta[], workspace: string): PageMeta[] {
  const byId = new Map(pages.map((p) => [p.id, p]));
  return pages
    .filter((p) => {
      if (!p.trashed || p.workspaceId !== workspace) return false;
      const parent = p.parentId ? byId.get(p.parentId) : undefined;
      return !(parent?.trashed && parent.trashedAt && parent.trashedAt === p.trashedAt);
    })
    // Times, not words: compared as the server writes them (RFC 3339).
    .sort((a, b) => ((a.trashedAt ?? '') < (b.trashedAt ?? '') ? 1 : (a.trashedAt ?? '') > (b.trashedAt ?? '') ? -1 : 0));
}

function deleted(p: PageMeta): string {
  if (!p.trashedBy) return t('Deleted');
  return p.trashedByAgent ? t('Deleted by the agent {name}', { name: p.trashedBy }) : t('Deleted by {name}', { name: p.trashedBy });
}

export default function Trash({ open, onClose, pages, workspace, canWrite, touch, onRestore, onDeleteForever }: TrashProps) {
  const [query, setQuery] = useState('');
  const [doomed, setDoomed] = useState<SearchRow | null>(null);
  // Each opening starts unfiltered: a search left from last time would hide
  // what was trashed since, and say "no page matches" of a full trash.
  useEffect(() => {
    if (open) setQuery('');
  }, [open]);
  const all = useMemo(() => trashRows(pages, workspace), [pages, workspace]);
  const q = query.trim().toLowerCase();
  const rows: SearchRow[] = all
    .filter((p) => !q || (p.title || t('Untitled')).toLowerCase().includes(q))
    .map((p) => ({ id: p.id, title: p.title || t('Untitled'), icon: p.type === 'collection' ? <DatabaseIcon /> : <PageIcon />, hint: deleted(p), time: formatRelative(p.trashedAt) }));
  const size = touch ? 'finger' : 'sm';
  const done = (ok: boolean) => {
    if (!ok) onClose();
  };
  return (
    <>
      <SearchBox
        open={open}
        onClose={onClose}
        label={t('Trash')}
        placeholder={t('Search the trash…')}
        query={query}
        onQueryChange={setQuery}
        rows={rows}
        // Picking a row restores nothing by itself: the row's own buttons say
        // what they do. It goes to Restore, the one that can be undone.
        onPick={(id) => document.getElementById(`trash-restore-${id}`)?.focus()}
        empty={all.length ? t('No page in the trash matches') : t('The trash is empty')}
        touch={touch}
        actions={(row) =>
          canWrite && (
          <>
            <Button id={`trash-restore-${row.id}`} emphasis="low" size={size} icon={<MenuIcon fn="restore" />} label={t('Restore “{title}”', { title: row.title })} onClick={() => onRestore(row.id).then(done)} />
            <Button emphasis="low" tone="destructive" size={size} icon={<MenuIcon fn="deleteForever" />} label={t('Delete “{title}” forever', { title: row.title })} onClick={() => setDoomed(row)} />
          </>
          )
        }
      />
      <ConfirmDialog
        open={doomed !== null}
        touch={touch}
        title={t('Delete “{title}” forever?', { title: doomed?.title ?? '' })}
        body={t('It and the pages inside it cannot be restored.')}
        confirmLabel={t('Delete forever')}
        cancelLabel={t('Cancel')}
        destructive
        onCancel={() => setDoomed(null)}
        onConfirm={() => {
          const id = doomed!.id;
          setDoomed(null);
          void onDeleteForever(id).then(done);
        }}
      />
    </>
  );
}
