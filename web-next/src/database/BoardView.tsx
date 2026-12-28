import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { cva } from 'class-variance-authority';
import { contactKind, isBlank, needsLabel, planCard, type ContactKind } from '../../../web/src/cardLayout';
import { idList, linkTarget } from '../../../web/src/cellValue';
import { fileListItems, readFiles } from '../../../web/src/filesValue';
import { dayOf, NO_VALUE } from '../../../web/src/rowGroups';
import type { PropDef, Sort, ViewDef } from '../../../web/src/types';
import { api, type Row } from '../api';
import { daysUntil, formatDay, formatMoment, formatNumber } from '../format';
import { plural, t } from '../i18n';
import { pagePath } from '../router';
import { Board, type BoardCell, type BoardColumn, type BoardLane, type BoardProps } from '../ui/Board';
import type { CardContent, CardValue } from '../ui/Card';
import { OptionChip } from '../ui/OptionChip';
import { SymbolGlyph } from '../ui/SymbolGlyph';
import type { RowNaming } from '../ui/Table';
import { cardsBy, cellAt, landing, laneCells, movePatch, NO_LANE, type Columns } from './board';
import { groupLabel, numberKeys } from './groupLabel';
import type { Groups } from './useGroups';
import type { LoadedNames } from './useNames';
import { hasValue, Value } from './Value';

// A view as a board (spec 036, T012 and T013; mockup Main, E1 and E2): its own
// chunk, asked for when a board is opened. The columns and what a drop does are
// board.ts's; what a card shows, and in which order, web/'s cardLayout.ts: by
// what a property is, not by its place in the schema.
//
// A card changes nothing in place: all of it is the link to its row. So its
// values are drawn as something to read, a link or a file by its name.

export type BoardViewProps = {
  /** The database's name. */
  name: string;
  view: ViewDef;
  schema: readonly PropDef[];
  /** What the columns come from; undefined: nothing, and `missing` says what
   *  to do about it. */
  by: PropDef | undefined;
  missing: string;
  /** In the view's order; null until they are known. */
  columns: Columns | null;
  /** What the lanes come from, and their keys in order. */
  lane: PropDef | undefined;
  lanes: readonly string[] | undefined;
  foldedLanes: readonly string[] | undefined;
  foldLane: (lane: string, on: boolean) => void;
  /** Moving and hiding columns; undefined for who may not change the view. */
  arrange: Groups['board'];
  names: LoadedNames;
  /** In the view's order. */
  rows: readonly Row[];
  sort: Sort | null;
  /** Where each row stands when the sort does not tell two apart. */
  order: readonly Row[];
  workspace: string | undefined;
  phone: boolean;
  /** In a document. */
  flush: boolean;
  onOpen: (row: Row, e: MouseEvent<HTMLAnchorElement>) => void;
  menu: BoardProps<Row>['menu'];
  naming: RowNaming | undefined;
  /** The row that is open beside it. */
  current: string | undefined;
  /** Whether a row can be made so that it stands there. */
  mayAdd: (cell: BoardCell) => boolean;
  /** Undefined for a reader. */
  onAdd: ((cell: BoardCell) => void) | undefined;
  onMove: ((row: string, from: BoardCell, to: BoardCell) => void) | undefined;
  /** Said over the columns while there is no card. */
  empty: string;
};

const NO_ROWS: readonly Row[] = [];
const NO_COUNTS: Readonly<Record<string, number>> = {};

export default function BoardView({ name, view, schema, by, missing, columns: all, lane, lanes: laneKeys, foldedLanes, foldLane, arrange, names, rows, sort, order, workspace, phone, flush, onOpen, menu, naming, current, mayAdd, onAdd, onMove, empty }: BoardViewProps) {
  const comments = useCommentCounts(workspace);
  const before = useRef<{ columns?: ReadonlyMap<string, readonly Row[]>; lanes?: ReadonlyMap<string, readonly Row[]> }>({});
  // The hidden ones too: a card of theirs is not one without a value.
  const byColumn = useMemo(() => (by && all ? cardsBy(rows, by, all.all, before.current.columns) : null), [rows, by, all]);
  const byLane = useMemo(() => {
    if (!lane || !laneKeys || !byColumn || !all) return null;
    return laneCells(new Map(all.shown.map((k) => [k, byColumn.get(k) ?? NO_ROWS])), lane, laneKeys, before.current.lanes);
  }, [lane, laneKeys, byColumn, all]);
  useEffect(() => {
    before.current = { columns: byColumn ?? undefined, lanes: byLane ?? undefined };
  }, [byColumn, byLane]);
  const columns = useMemo<BoardColumn[]>(
    () =>
      (all?.shown ?? []).map((key) => {
        const { words, heading } = groupLabel(key, by!, {}, names);
        return { key, label: words, heading, ...counted(byColumn?.get(key)?.length ?? 0), fixed: key === NO_VALUE };
      }),
    [all, by, names, byColumn],
  );
  const lanes = useMemo<BoardLane[] | undefined>(() => {
    if (!lane || !laneKeys || !byLane || !all) return undefined;
    const numbers = numberKeys(lane, rows);
    return laneKeys.map((key) => {
      const { words, heading } = groupLabel(key === NO_LANE ? NO_VALUE : key, lane, {}, names, numbers);
      // One in several of its columns is one card of the lane.
      const n = distinct(all.shown.map((c) => byLane.get(cellAt(key, c)) ?? NO_ROWS));
      return { key, label: words, heading, ...counted(n), open: !foldedLanes?.includes(key), toggleLabel: t('Cards of {name}', { name: words }) };
    });
  }, [lane, laneKeys, byLane, all, names, rows, foldedLanes]);
  const cards = useCallback<BoardProps<Row>['cards']>(({ column, lane }) => (byLane ? byLane.get(cellAt(lane ?? NO_LANE, column)) : byColumn?.get(column)) ?? NO_ROWS, [byLane, byColumn]);
  const hiddenText = useMemo(() => {
    if (!all?.hidden.length) return undefined;
    const named = all.hidden.slice(0, NAMED).map((key) => groupLabel(key, by!, {}, names).words);
    const others = all.hidden.length - named.length;
    const n = distinct(all.hidden.map((k) => byColumn?.get(k) ?? NO_ROWS));
    return plural(all.hidden.length, '{n} column is hidden: {names}, {cards}.', '{n} columns are hidden: {names}, {cards}.', {
      names: [...named,...(others > 0 ? [t('+{n} more', { n: formatNumber(others) })] : [])].join(', '),
      cards: plural(n, '{n} card', '{n} cards'),
    });
  }, [all, by, names, byColumn]);

  const hidden = view.hidden;
  const shown = useMemo(() => schema.filter((p) => p.id !== by?.id && !hidden?.includes(p.id)), [schema, by, hidden]);
  const card = useCallback((row: Row) => contentOf(row, shown, names, comments[row.id] ?? 0), [shown, names, comments]);
  const places = useMemo(() => new Map(order.map((r, i) => [r.id, i])), [order]);

  const said = (text: string, status?: boolean) => (
    <p role={status ? 'status' : undefined} className={note({ flush: flush || !phone })}>
      {text}
    </p>
  );
  if (!by) return said(missing);
  if (!all && names.failed(by.relationCollection ?? '')) return said(t('This view could not be loaded. Reload the page and try again.'), true);
  if (!all) return said(t('Loading…'), true);
  return (
    <div className={box({ inset: phone && !flush })}>
      {rows.length === 0 && <p className={note({ flush: true })}>{empty}</p>}
      <Board<Row>
        // Each view its own: a card in use or a scroll belongs to one of them.
        key={view.id}
        label={`${name}: ${view.name}`}
        columns={columns}
        columnMenu={arrange?.columnMenu}
        moveColumn={arrange?.moveColumn}
        lanes={lanes}
        onToggleLane={(key) => foldLane(key, !foldedLanes?.includes(key))}
        hidden={hiddenText ? { text: hiddenText, show: arrange && { text: t('Show'), onClick: arrange.showHidden } } : undefined}
        cards={cards}
        cardKey={idOf}
        card={card}
        onOpen={onOpen}
        menu={menu}
        naming={naming && { card: naming.row, label: naming.label, value: naming.value, onSave: naming.onSave, onClose: naming.onClose }}
        current={current}
        add={
          onAdd && {
            label: (c, l) => (!mayAdd({ column: c.key, lane: l?.key }) ? null : l ? t('New in {column}, {lane}', { column: c.label, lane: l.label }) : t('New in {name}', { name: c.label })),
            add: onAdd,
          }
        }
        move={
          onMove && {
            place: (row, from, to) => {
              const patch = movePatch(row, by, lane, from, to);
              return patch && landing(cards(to), row, patch, sort, (id) => places.get(id) ?? 0, schema);
            },
            move: (row, from, to) => onMove(row.id, from, to),
          }
        }
        finger={phone}
      />
    </div>
  );
}

/** How many hidden columns are named before the rest are counted. */
const NAMED = 5;
const counted = (n: number) => ({ count: formatNumber(n), countLabel: plural(n, '{n} card', '{n} cards') });
/** How many cards these lists hold, each counted once. */
const distinct = (lists: readonly (readonly Row[])[]) => (lists.length === 1 ? lists[0].length : new Set(lists.flat()).size);
const idOf = (r: Row) => r.id;
const note = cva('m-0 py-300 text-sm text-text-muted', { variants: { flush: { true: '', false: 'px-400' } } });
// On a phone the board runs to the screen's right edge: the next column shows.
const box = cva('flex min-w-0 flex-col pt-100', { variants: { inset: { true: 'pl-400', false: '' } } });

/** How many open comments each page of the workspace has, as web/ reads them:
 *  once, when the board opens. Without an answer the cards say nothing. */
function useCommentCounts(workspace: string | undefined): Readonly<Record<string, number>> {
  const [counts, setCounts] = useState(NO_COUNTS);
  useEffect(() => {
    if (!workspace) return;
    let alive = true;
    api.commentCounts(workspace).then(
      (found) => alive && setCounts(found),
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [workspace]);
  return counts;
}

function contentOf(row: Row, shown: readonly PropDef[], names: LoadedNames, comments: number): CardContent {
  const filled = shown.filter((p) => !isBlank(row.props[p.id]) && hasValue(p, row.props[p.id]));
  const plan = planCard(filled, (p) => ({ def: p, value: row.props[p.id] }));
  const value = (p: PropDef, named: boolean): CardValue => ({ key: p.id, label: p.name, value: read(p, row.props[p.id], names), named });
  const facts: CardValue[] = [
    ...plan.facts.map((p) => value(p, needsLabel(p, plan.facts.length))),
    ...plan.notes.map((p) => value(p, false)),
    ...plan.people.map((p) => value(p, false)),
    ...plan.contacts.map((p) => contact(p, row.props[p.id])),
  ];
  if (comments > 0) {
    const label = plural(comments, '{n} open comment', '{n} open comments');
    facts.push({ key: ' comments', label, value: <Sign d={BUBBLE} label={label} text={formatNumber(comments)} /> });
  }
  return {
    name: row.title || t('Untitled'),
    href: pagePath(row.id),
    icon: row.icon ? <SymbolGlyph value={row.icon} /> : undefined,
    chips: [
      ...plan.chips.flatMap((p) => chipsOf(p, row.props[p.id], names)),
      ...(row.tags ?? []).map((tag): CardValue => ({ key: ` tag ${tag}`, label: t('Tags'), value: <OptionChip kind="option" hue="gray" label={`#${tag}`} /> })),
    ],
    facts,
    rest: plan.overflow.length
      ? {
          more: t('+{n} more', { n: formatNumber(plan.overflow.length) }),
          less: t('less'),
          values: plan.overflow.map((p) => value(p, true)),
        }
      : undefined,
  };
}

/** One for each option or row, so that they wrap on the card. */
function chipsOf(p: PropDef, value: unknown, names: LoadedNames): CardValue[] {
  const one = (part: unknown, id: string): CardValue => ({ key: `${p.id} ${id}`, label: p.name, value: <Value prop={p} value={part} names={names} line /> });
  if (p.type !== 'multiselect' && p.type !== 'relation') return [one(value, '')];
  return [...new Set(idList(value))].map((id) => one([id], id));
}

const day = cva('truncate', { variants: { tone: { plain: '', late: 'text-danger', soon: 'text-data-orange-strong' } } });

/** A value to be read on a card, in its small text. */
function read(p: PropDef, value: unknown, names: LoadedNames): ReactNode {
  switch (p.type) {
    case 'person':
    case 'checklist':
      return <Value prop={p} value={value} names={names} line />;
    case 'checkbox':
      return value === true ? t('Checked') : t('Unchecked');
    case 'date': {
      const on = dayOf(value);
      if (typeof value !== 'string' || !on) return on ? formatDay(on) : String(value);
      const left = daysUntil(on);
      return <span className={day({ tone: left === null || left > 1 ? 'plain' : left < 0 ? 'late' : 'soon' })}>{formatDay(value)}</span>;
    }
    case 'files': {
      const [first, ...others] = fileListItems(readFiles(value));
      return others.length ? `${first.name} ${t('+{count}', { count: others.length })}` : first.name;
    }
    case 'lastActivity': {
      const { at = '', by } = value as { at?: string; by?: string };
      return by ? `${formatMoment(at)} · ${by}` : formatMoment(at);
    }
    case 'number':
    case 'rollup':
    case 'formula':
      if (p.numberDisplay === 'bar' || p.numberDisplay === 'ring') return <Value prop={p} value={value} names={names} line />;
      return typeof value === 'number' ? formatNumber(value) : String(value);
    default:
      return String(value);
  }
}

const BUBBLE = 'M4 5h16v11H10l-4 4v-4H4z';
const CONTACTS: Record<ContactKind, string> = {
  mail: 'M3 6h18v12H3zM3 7l9 7 9-7',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2',
  address: 'M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11zM12 7.5v5M9.5 10h5',
  link: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1',
};

/** A sign that something is there; what, is its name. */
const Sign = ({ d, label, text }: { d: string; label: string; text?: string }) => (
  <span role="img" aria-label={label} className="flex items-center gap-50">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-button-icon-size-sm">
      <path d={d} />
    </svg>
    {text}
  </span>
);

function contact(p: PropDef, value: unknown): CardValue {
  const words = p.type === 'url' ? linkTarget(String(value).trim()).label || String(value) : String(value);
  const label = `${p.name}: ${words}`;
  return { key: p.id, label, value: <Sign d={CONTACTS[contactKind(p, value)]} label={label} /> };
}
