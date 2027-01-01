import { lazy, useState, type KeyboardEvent, type ReactNode } from 'react';
import { setOn } from '../setOn';
import { useReadOnly, type PlateElementProps } from 'platejs/react';
import type { TElement } from 'platejs';
import { t } from '../../i18n';
import { Alert } from '../../ui/Alert';
import { Field } from '../../ui/Field';
import { OnDemand } from '../../ui/OnDemand';
import { OptionList, optionId } from '../../ui/OptionList';
import { SymbolGlyph } from '../../ui/IconPicker';
import { useIsVersion, usePageId, usePages } from './pageContext';
import { ownEvents } from './embedEvents';
import { defaultEmbedView, newEmbedLocal } from '../../../../web/src/embedViews';

// A database inside a document (spec 033, T050; spec 035, T051). The block
// stores `collectionId` and the embed's own views in `local` (spec 014), the
// fields web/'s block has and the server reads (server/embedviews.go): its
// views are the embed's, so a tab or a column changed here never changes the
// database's. It starts with one table (docs/decisions.md, 2026-11-03).
//
// What is drawn is the database's own table (database/EmbeddedDatabase.tsx).
// Here is what belongs to the document: which database, where its views are
// kept, and that its events are not the editor's (embedEvents.ts).
//
// A reader may look at another tab: it stays with them (`mine`, never
// written). A filter or a sort is each person's own until a writer saves it
// for everyone, as on the database's page.

type DatabaseElement = TElement & { collectionId?: string; local?: string };

// The table and all that comes with it, loaded with the first database in a
// document: the editor does not carry it.
const EmbeddedDatabase = lazy(() => import('../../database/EmbeddedDatabase'));

export function DatabaseEmbed({ attributes, children, element, editor }: PlateElementProps) {
  const readOnly = useReadOnly();
  const { collectionId = '', local: stored = '' } = element as DatabaseElement;
  const pages = usePages();
  const page = usePageId();
  const version = useIsVersion();
  // A reader's own tab: shown, never stored.
  const [mine, setMine] = useState<string | null>(null);
  const local = mine ?? stored;
  const write = (fields: Partial<DatabaseElement>) => setOn(editor, element, fields);

  let body: ReactNode;
  if (!collectionId) {
    body = readOnly ? (
      <p className="text-sm text-text-muted">{t('No database chosen yet.')}</p>
    ) : (
      <DatabasePicker id={`${element.id as string}-pick`} pages={pages} onPick={(id) => write({ collectionId: id, local: newEmbedLocal(defaultEmbedView(t('Table'))) })} />
    );
  } else if (!pages) {
    body = null;
  } else {
    const db = pages.find((p) => p.id === collectionId && p.type === 'collection' && !p.trashed);
    body = version ? (
      // Its rows are pages of their own, as they are today: drawn here they
      // would pass for how they were (spec 037, FR-006), and be edited too.
      <div className="flex flex-col gap-50 rounded-lg border-(length:--border-width-hairline) border-border-default px-200 py-150">
        {db && (
          <span className="flex items-center gap-100 text-md font-button">
            <span aria-hidden="true" className="flex">
              <SymbolGlyph value={db.icon || '🗃️'} />
            </span>
            {db.title || t('Untitled')}
          </span>
        )}
        <span className="text-sm text-text-muted">{t('A database stands here. A version does not keep what was in it.')}</span>
      </div>
    ) : db ? (
      <OnDemand failed={<Alert>{t('This database could not be loaded. Reload the page and try again.')}</Alert>}>
        <EmbeddedDatabase
          // Another database picked by somebody else: nothing of the one before.
          key={collectionId}
          id={collectionId}
          title={db.title || t('Untitled')}
          icon={db.icon}
          page={page}
          block={element.id as string}
          local={local}
          onLocal={(next) => (readOnly ? setMine(next) : write({ local: next }))}
          canEditViews={!readOnly}
        />
      </OnDemand>
    ) : (
      // Deleted, or in a workspace this reader may not see: a note, as web/.
      <p className="text-sm text-text-muted">{t('This collection is no longer available.')}</p>
    );
  }
  return (
    <div {...attributes} className="my-150">
      <div contentEditable={false} {...ownEvents}>
        {body}
      </div>
      {children}
    </div>
  );
}

/** A writer's empty embed: type to find a database, arrows and Enter or a
 *  press to pick one (the slash menu's way, OptionList). */
function DatabasePicker({ id, pages, onPick }: { id: string; pages: ReturnType<typeof usePages>; onPick: (id: string) => void }) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState<string | null>(null);
  const needle = query.trim().toLowerCase();
  const found = (pages ?? []).filter((p) => p.type === 'collection' && !p.trashed && !p.isTemplate && (p.title || '').toLowerCase().includes(needle)).slice(0, 8);
  const current = found.find((p) => p.id === active)?.id ?? found[0]?.id ?? null;
  const move = (e: KeyboardEvent<HTMLInputElement>) => {
    const at = found.findIndex((p) => p.id === current);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = found[(at + (e.key === 'ArrowDown' ? 1 : found.length - 1)) % Math.max(1, found.length)];
      if (next) setActive(next.id);
    } else if (e.key === 'Enter' && current) {
      e.preventDefault();
      onPick(current);
    }
  };
  return (
    <div className="flex flex-col gap-100 rounded-lg border-(length:--border-width-hairline) border-border-default p-150">
      <Field
        name={id}
        label={t('Choose a database')}
        placeholder={t('Search collections…')}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={move}
        role="combobox"
        aria-expanded
        aria-controls={id}
        aria-activedescendant={current ? optionId(id, current) : undefined}
      />
      <OptionList
        id={id}
        label={t('Databases')}
        groups={[{ label: t('Databases'), options: found.map((p) => ({ key: p.id, label: p.title || t('Untitled'), icon: <SymbolGlyph value={p.icon || '🗃️'} /> })) }]}
        active={current}
        onActivate={setActive}
        onPick={onPick}
        empty={pages ? t('No collection found') : t('Loading…')}
      />
    </div>
  );
}
