import { useEffect, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react';
import { setOn } from '../setOn';
import { useReadOnly, type PlateElementProps } from 'platejs/react';
import type { TElement } from 'platejs';
import { api, type CollectionConfig, type PropDef, type Row, type RowFilter } from '../../api';
import { formatDay, formatNumber } from '../../format';
import { plural, t } from '../../i18n';
import { follow, pagePath } from '../../router';
import { Button } from '../../ui/Button';
import { ChipPopover } from '../../ui/ChipPopover';
import { DataTable } from '../../ui/DataTable';
import { Field } from '../../ui/Field';
import { OptionList, optionId } from '../../ui/OptionList';
import { SymbolGlyph } from '../../ui/IconPicker';
import { Tabs } from '../../ui/Tabs';
import { DatabaseIcon } from '../icons';
import { usePages } from './pageContext';
import { encodeEmbedLocal, readEmbedLocal, withOpenView } from '../../../../web/src/embedViews';
import type { ViewDef } from '../../../../web/src/types';
import { summarizeFilters, toggleChoice } from './databaseFilters';

// A database inside a document (spec 033, T050; mockup D3). The block stores
// `collectionId` and the embed's own views in `local` (spec 014), the fields
// web/'s block has and the server reads (server/embedviews.go): its views are
// the embed's, so a tab or a filter changed here never changes the
// database's. The local shape is read and written by web/'s embedViews.ts,
// the module the server's cases check, so the two editors cannot disagree.
//
// This slice draws a table view: the columns the view shows, its rows under
// its filters and sort, and a filter of choice properties. Every other kind
// of view comes with the database screens (step 5, #1211) and says so.
//
// A reader may look at another tab and filter, as in web/: it stays with
// them (`mine`, never written) and the chip says "only for you". A writer's
// change is written to the block. web/ also keeps a writer's filter as their
// own until they save it for everyone (spec 013, personal view state); that
// layer comes with the database screens, which own the personal routes.

type DatabaseElement = TElement & { collectionId?: string; local?: string };

/** How many rows an embed shows; the count below says how many there are. */
const ROW_LIMIT = 50;

export function DatabaseEmbed({ attributes, children, element, editor }: PlateElementProps) {
  const readOnly = useReadOnly();
  const { collectionId = '', local: stored = '' } = element as DatabaseElement;
  const pages = usePages();
  // A reader's own tab and filter: shown, never stored.
  const [mine, setMine] = useState<string | null>(null);
  const local = mine ?? stored;
  const write = (fields: Partial<DatabaseElement>) => setOn(editor, element, fields);

  let body: ReactNode;
  if (!collectionId) {
    body = readOnly ? (
      <p className="text-sm text-text-muted">{t('No database chosen yet.')}</p>
    ) : (
      <DatabasePicker id={`${element.id as string}-pick`} pages={pages} onPick={(id) => write({ collectionId: id, local: '' })} />
    );
  } else if (!pages) {
    body = null;
  } else {
    const db = pages.find((p) => p.id === collectionId && p.type === 'collection' && !p.trashed);
    body = db ? (
      <Embed
        collectionId={collectionId}
        title={db.title || t('Untitled')}
        icon={db.icon}
        local={local}
        stored={stored}
        readOnly={readOnly}
        onLocal={(next) => (readOnly ? setMine(next) : write({ local: next }))}
      />
    ) : (
      // Deleted, or in a workspace this reader may not see: a note, as web/.
      <p className="text-sm text-text-muted">{t('This collection is no longer available.')}</p>
    );
  }
  return (
    <div {...attributes} className="my-150">
      <div contentEditable={false}>{body}</div>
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

type EmbedProps = {
  collectionId: string;
  title: string;
  icon: string;
  local: string;
  stored: string;
  readOnly: boolean;
  onLocal: (next: string) => void;
};

function Embed({ collectionId, title, icon, local, stored, readOnly, onLocal }: EmbedProps) {
  const [config, setConfig] = useState<CollectionConfig | null>(null);
  const [failed, setFailed] = useState('');
  useEffect(() => {
    let live = true;
    setConfig(null);
    setFailed('');
    api.collection(collectionId).then(
      (c) => live && setConfig(c),
      (e: Error) => live && setFailed(e.message),
    );
    return () => {
      live = false;
    };
  }, [collectionId]);

  const dbViews = config?.views ?? [];
  const embed = useMemo(() => readEmbedLocal(local, dbViews, t('Table')), [local, dbViews]);
  const open = embed.views.find((v) => v.id === embed.viewId) ?? embed.views[0];
  const filters = (open.filters ?? []) as RowFilter[];
  // A reader's filter that differs from what is stored is theirs alone.
  const storedOpen = useMemo(() => readEmbedLocal(stored, dbViews, t('Table')).views.find((v) => v.id === open.id), [stored, dbViews, open.id]);
  const onlyMine = readOnly && JSON.stringify(storedOpen?.filters ?? []) !== JSON.stringify(open.filters ?? []);

  const setFilters = (next: RowFilter[]) =>
    onLocal(encodeEmbedLocal(embed.viewId, embed.views.map((v) => (v.id === open.id ? ({ ...v, filters: next } as ViewDef) : v))));

  const schema = config?.schema ?? [];
  const summary = chipWords(filters, schema);
  const chipText = onlyMine ? t('{filter} · only for you', { filter: summary }) : summary;

  return (
    <section aria-label={title} className="flex flex-col gap-100">
      <div className="flex flex-wrap items-center justify-between gap-100">
        <a
          href={pagePath(collectionId)}
          onClick={follow}
          className="inline-flex items-center gap-100 rounded-sm text-md text-text-default hover:underline focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus"
        >
          <span aria-hidden="true" className="flex text-text-muted">
            {icon ? <SymbolGlyph value={icon} /> : <DatabaseIcon />}
          </span>
          {title}
        </a>
        {config && open.type === 'table' && (
          <ChipPopover look={filters.length ? 'set' : 'unset'} icon={<FilterGlyph />} text={chipText} panelLabel={t('Filter')}>
            <FilterPanel schema={schema} filters={filters} onChange={setFilters} />
          </ChipPopover>
        )}
      </div>
      {failed ? (
        <p role="alert" className="text-sm text-text-muted">
          {t('This database could not be read: {reason}', { reason: failed })}
        </p>
      ) : !config ? null : (
        <Tabs
          label={t('Views of {name}', { name: title })}
          items={embed.views.map((v) => ({ value: v.id, label: v.name || t('Untitled') }))}
          value={open.id}
          onValueChange={(id) => onLocal(withOpenView(local, dbViews, id, t('Table')))}
        >
          {open.type === 'table' ? (
            <TableView collectionId={collectionId} title={title} view={open} schema={schema} filters={filters} />
          ) : (
            <p className="px-150 py-150 text-sm text-text-muted">
              {t('This kind of view comes to the new editor with the database screens. Open the database to see it.')}
            </p>
          )}
        </Tabs>
      )}
    </section>
  );
}

function TableView({ collectionId, title, view, schema, filters }: { collectionId: string; title: string; view: ViewDef; schema: PropDef[]; filters: RowFilter[] }) {
  const [rows, setRows] = useState<{ list: Row[]; total: number } | null>(null);
  const [failed, setFailed] = useState('');
  const key = JSON.stringify([filters, view.sort ?? null]);
  useEffect(() => {
    let live = true;
    setFailed('');
    api.rows(collectionId, filters, view.sort, ROW_LIMIT).then(
      (r) => live && setRows({ list: r.rows, total: r.total }),
      (e: Error) => live && setFailed(e.message),
    );
    return () => {
      live = false;
    };
    // `key` stands for filters and sort, which are new objects every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collectionId, key]);

  const columns = shownProps(schema, view);
  if (failed) {
    return (
      <p role="alert" className="text-sm text-text-muted">
        {t('The rows could not be read: {reason}', { reason: failed })}
      </p>
    );
  }
  if (!rows) return null;
  return (
    <DataTable
      label={title}
      columns={[{ key: '__title', label: t('Name') }, ...columns.map((p) => ({ key: p.id, label: p.name }))]}
      rows={rows.list.map((r) => ({
        key: r.id,
        cells: [
          <a key="title" href={pagePath(r.id)} onClick={follow} className="rounded-sm text-text-default hover:underline focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus">
            {r.title || t('Untitled')}
          </a>,
          ...columns.map((p) => cellText(p, r.props[p.id])),
        ],
      }))}
      footer={plural(rows.total, '{n} row', '{n} rows', { n: formatNumber(rows.total) })}
      empty={t('No rows')}
    />
  );
}

/** The view's columns: the schema in the view's order, without those it
 *  hides (web/'s table: colOrder first, the rest in schema order). */
function shownProps(schema: PropDef[], view: ViewDef): PropDef[] {
  const hidden = new Set(view.hidden ?? []);
  const order = view.colOrder ?? [];
  const rank = (p: PropDef) => {
    const i = order.indexOf(p.id);
    return i < 0 ? order.length + schema.indexOf(p) : i;
  };
  return schema.filter((p) => !hidden.has(p.id)).sort((a, b) => rank(a) - rank(b));
}

/** A cell as text. The kinds of property a table shows most are worded here;
 *  people, relations, files and computed values come with the database
 *  screens' cells (#1211), until then a plain value or nothing. */
function cellText(prop: PropDef, value: unknown): string {
  if (value === undefined || value === null || value === '') return '';
  const option = (id: unknown) => prop.options?.find((o) => o.id === id)?.name ?? String(id);
  switch (prop.type) {
    case 'select':
    case 'status':
      return option(value);
    case 'multiselect':
      return Array.isArray(value) ? value.map(option).join(', ') : option(value);
    case 'date':
      return typeof value === 'string' ? formatDay(value) : '';
    case 'number':
      return typeof value === 'number' ? formatNumber(value) : String(value);
    case 'checkbox':
      return value === true ? t('Yes') : '';
    default:
      return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  }
}

/** Choices to filter by: each choice property's options, pressed when the
 *  filter holds them. Other kinds of condition stay as the view has them
 *  and are cleared only by "Clear filters". */
function FilterPanel({ schema, filters, onChange }: { schema: PropDef[]; filters: RowFilter[]; onChange: (next: RowFilter[]) => void }) {
  const choices = schema.filter((p) => (p.type === 'select' || p.type === 'status' || p.type === 'multiselect') && p.options?.length);
  return (
    <div className="flex max-h-popover-list-height flex-col gap-150 overflow-y-auto p-50">
      {choices.length === 0 && <p className="text-sm text-text-muted">{t('Only choice properties can be filtered here for now.')}</p>}
      {choices.map((p) => {
        const set = filters.find((f) => f.property === p.id && (f.op ?? 'is') === 'is');
        const values = set ? (set.values?.length ? set.values : set.value ? [set.value] : []) : [];
        return (
          <div key={p.id} role="group" aria-label={p.name} className="flex flex-col gap-50">
            <span aria-hidden="true" className="text-xs text-text-muted">
              {p.name}
            </span>
            <div className="flex flex-wrap gap-50">
              {p.options!.map((o) => (
                <Button key={o.id} emphasis="low" size="sm" pressed={values.includes(o.id)} onClick={() => onChange(toggleChoice(filters, p.id, o.id))}>
                  {o.name}
                </Button>
              ))}
            </div>
          </div>
        );
      })}
      {filters.length > 0 && (
        <Button emphasis="low" size="sm" onClick={() => onChange([])}>
          {t('Clear filters')}
        </Button>
      )}
    </div>
  );
}

/** The chip's words for the open view's filters. */
function chipWords(filters: RowFilter[], schema: PropDef[]): string {
  const s = summarizeFilters(filters, schema);
  if (s.kind === 'none') return t('Filter');
  if (s.kind === 'many') return plural(s.count, '{n} filter', '{n} filters');
  const vars = { property: s.property, value: s.values.join(', ') };
  return s.negated ? t('{property} is not {value}', vars) : t('{property} is {value}', vars);
}

const FilterGlyph = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 5h18l-7 8v6l-4-2v-4z" />
  </svg>
);
