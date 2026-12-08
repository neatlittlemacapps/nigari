import type { MouseEvent } from 'react';
import { useEditorSelector, type PlateElementProps } from 'platejs/react';
import { cva } from 'class-variance-authority';
import { t } from '../../i18n';
import { tocEntries } from './toc';

// A table of contents (spec 033, T047): the page's headings, kept current as
// they are typed, each a link that scrolls to its heading. A void block: it
// stores nothing but its type (data-model.md). The level is told by size and
// colour, not by pushing a line right (the look checklist: no indent ladders).

const entry = cva('block w-fit rounded-button text-left hover:underline focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus', {
  variants: {
    level: {
      1: 'text-md text-text-default',
      2: 'text-md text-text-muted',
      3: 'text-sm text-text-muted',
    },
  },
});

export function Toc({ attributes, children, editor }: PlateElementProps) {
  // Only re-drawn when the headings change, not on every key.
  const entries = useEditorSelector((ed) => tocEntries(ed.children), [], {
    equalityFn: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  });
  const go = (e: MouseEvent, id: string) => {
    e.preventDefault();
    const node = editor.api.node({ at: [], match: { id } });
    const dom = node && editor.api.toDOMNode(node[0]);
    dom?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  return (
    <div {...attributes} className="my-150">
      <nav contentEditable={false} aria-label={t('Contents')} className="flex select-none flex-col gap-50 rounded-lg border-(length:--border-width-hairline) border-border-default px-200 py-150">
        <span className="text-xs text-text-muted">{t('Contents')}</span>
        {entries.length === 0 ? (
          <span className="text-sm text-text-muted">{t('No headings yet. A heading added to the page appears here.')}</span>
        ) : (
          entries.map((e) => (
            <a key={e.id} href={`#${e.id}`} className={entry({ level: e.level })} onClick={(ev) => go(ev, e.id)}>
              {e.text || t('Untitled heading')}
            </a>
          ))
        )}
      </nav>
      {children}
    </div>
  );
}
