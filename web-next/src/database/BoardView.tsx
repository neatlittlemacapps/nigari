import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { cva } from 'class-variance-authority';
import { NO_VALUE } from '../../../web/src/rowGroups';
import type { PropDef, Sort, ViewDef } from '../../../web/src/types';
import { api, type Row } from '../api';
import { formatNumber } from '../format';
import { plural, t } from '../i18n';
import { Board, type BoardCell, type BoardColumn, type BoardLane, type BoardProps } from '../ui/Board';
import type { RowNaming } from '../ui/Table';
import { cardsBy, cellAt, landing, laneCells, movePatch, NO_LANE, type Columns } from './board';
import { contentOf } from './cardContent';
import { groupLabel, numberKeys } from './groupLabel';
import type { Groups } from './useGroups';
import type { LoadedNames } from './useNames';

// A view as a board (spec 036, T012 and T013; mockup Main, E1 and E2): its own
// chunk, asked for when a board is opened. The columns and what a drop does are
// board.ts's; what a card shows is cardContent.tsx's.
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
  const card = useCallback((row: Row) => contentOf(row, shown, names, { comments: comments[row.id] }), [shown, names, comments]);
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
