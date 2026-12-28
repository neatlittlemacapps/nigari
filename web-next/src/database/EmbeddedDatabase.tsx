import { useRef } from 'react';
import { cva } from 'class-variance-authority';
import { viewScope } from '../../../web/src/viewState';
import { t } from '../i18n';
import { follow, pagePath } from '../router';
import { Button } from '../ui/Button';
import { SymbolGlyph } from '../ui/SymbolGlyph';
import { Tabs } from '../ui/Tabs';
import { useDatabaseHost } from './host';
import { useDatabaseTable } from './useDatabaseTable';
import { useEmbedConfig } from './useEmbedConfig';

// A database inside a document (spec 035, T051; plan R6): the table of the
// database's own screen, with the document's own views. Its own chunk, asked
// for by the block (editor/blocks/Database.tsx): the editor does not grow by
// the database screens, and a document without one never loads them.
//
// Between lines of text its toolbar is quiet: shown under the pointer, with the
// focus inside, and always on a touch screen (T052).

export type EmbeddedDatabaseProps = {
  id: string;
  title: string;
  icon: string;
  /** The document it stands in, and the block. */
  page: string;
  block: string;
  /** Its views, as the block keeps them (web/src/embedViews.ts). */
  local: string;
  onLocal: (next: string) => void;
  /** May change the document, and with it these views. */
  canEditViews: boolean;
};

const heading = cva(
  'inline-flex min-w-0 items-center gap-100 rounded-sm text-md text-text-default hover:underline focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus',
  { variants: { finger: { true: 'min-h-button-height-finger', false: '' } } },
);

export default function EmbeddedDatabase({ id, title, icon, page, block, local, onLocal, canEditViews }: EmbeddedDatabaseProps) {
  const host = useDatabaseHost();
  const root = useRef<HTMLElement>(null);
  const source = useEmbedConfig(id, local, onLocal);
  const table = useDatabaseTable({
    id,
    name: title,
    source,
    chosen: source.viewId,
    onPick: source.open,
    scopeOf: (viewId) => viewScope(viewId, { pageId: page, blockId: block }),
    canEdit: host.mayWrite(id),
    canEditViews,
    document: { root, place: `${page} ${block}`, copies: source.copies },
  });
  const { views, view, phone, filterState } = table;
  const inside = (
    <div className="flex flex-col gap-100">
      {table.filterBar}
      {table.messages}
      {table.body}
      {table.showMore && (
        <div className="flex">
          <Button emphasis="low" size={phone ? 'finger' : 'sm'} onClick={table.showMore}>
            {t('Show more')}
          </Button>
        </div>
      )}
      {/* In here, so that a menu or a panel opened from the toolbar keeps it
          shown: React counts the focus in one as the focus in this. */}
      {table.boxes}
    </div>
  );
  const resting = (filterState.filters || filterState.sort) && (
    <span className="flex gap-150 text-xs text-text-muted">
      {filterState.filters && <span>{t('Filtered')}</span>}
      {filterState.sort && <span>{t('Sorted')}</span>}
    </span>
  );
  return (
    <section ref={root} aria-label={title} className="flex flex-col gap-100">
      <div className="flex items-center justify-between gap-200">
        <a
          href={pagePath(id)}
          onClick={follow}
          className={heading({ finger: phone })}
        >
          {icon && (
            <span aria-hidden="true" className="flex text-text-muted">
              <SymbolGlyph value={icon} />
            </span>
          )}
          {title}
        </a>
        {/* Beside the name: with the toolbar it had room for two letters. */}
        {phone && view && <span className="flex min-w-0 shrink-0">{table.viewButton}</span>}
      </div>
      {!views || !view ? (
        table.messages
      ) : phone ? (
        <>
          <div className="flex justify-end">{table.toolbar}</div>
          {inside}
        </>
      ) : (
        <Tabs label={t('Views of {name}', { name: title })} items={views.map((v) => ({ value: v.id, label: v.name || t('Untitled') }))} value={view.id} onValueChange={table.pickView} {...table.tabs} end={table.toolbar} quiet resting={resting}>
          {inside}
        </Tabs>
      )}
    </section>
  );
}
