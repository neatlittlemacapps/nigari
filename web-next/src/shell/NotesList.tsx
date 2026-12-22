import { useId, useMemo } from 'react';
import type { PageMeta } from '../api';
import { formatNumber, formatRelative } from '../format';
import { t } from '../i18n';
import { pagePath } from '../router';
import { Button } from '../ui/Button';
import { NoteList } from '../ui/NoteList';
import { notesOf } from './notes';
import { pageGlyph } from './pageGlyph';

// Notes mode's list (spec 034, US9, T040; mockup C3): a workspace's
// documents, newest first, each with its title, first line and when it last
// changed; with a tag picked in the sidebar's Tags, the notes carrying it,
// and Clear filter beside the tag. A column between sidebar and page on a
// wide screen; in the drawer, above the tree, on a phone (Shell). Which
// pages are notes is notes.ts's.

export function NotesList({
  pages,
  workspace,
  current,
  tag,
  onClearTag,
  onOpen,
  touch,
}: {
  pages: PageMeta[];
  workspace: string;
  current?: string;
  tag: string | null;
  onClearTag: () => void;
  onOpen: (id: string) => void;
  touch: boolean;
}) {
  const heading = useId();
  const notes = useMemo(() => notesOf(pages, workspace, tag), [pages, workspace, tag]);
  const now = Date.now();
  return (
    <section aria-labelledby={heading} className="flex flex-col gap-50">
      {/* Headed as the sidebar's sections are (Tags above it in the drawer,
          beside it in the column), so the same thing looks the same. */}
      <div className="flex min-h-button-height-sm items-center gap-100 px-100">
        <h2 id={heading} className="m-0 shrink-0 font-mono text-xs tracking-label text-text-muted uppercase">
          {t('Notes')}
          <span> · {formatNumber(notes.length)}</span>
        </h2>
        {tag && (
          <span className="ml-auto flex min-w-0 items-center gap-50">
            <span className="truncate text-sm text-text-muted">#{tag}</span>
            <Button emphasis="low" size={touch ? 'finger' : 'sm'} onClick={onClearTag}>
              {t('Clear filter')}
            </Button>
          </span>
        )}
      </div>
      <NoteList
        label={t('Notes')}
        notes={notes.map((n) => ({
          id: n.id,
          title: n.title || t('Untitled'),
          icon: n.icon ? pageGlyph(n) : undefined,
          line: n.snippet || undefined,
          when: formatRelative(n.updatedAt, now),
        }))}
        current={current}
        href={pagePath}
        onOpen={onOpen}
        empty={tag ? t('No notes tagged #{tag}.', { tag }) : t('No notes yet. Write the first one.')}
        touch={touch}
      />
    </section>
  );
}
