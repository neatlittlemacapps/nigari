import { lazy, useCallback, useEffect, useMemo, useRef, useState, type MouseEvent, type RefObject } from 'react';
import { cva } from 'class-variance-authority';
import { EMBED_ROW_STEP, nextLimit } from '../../../web/src/embedRows';
import { rowOpenAction } from '../../../web/src/peek';
import { NO_VALUE } from '../../../web/src/rowGroups';
import { isOptionType, type Filter, type PropDef, type ViewDef } from '../../../web/src/types';
import { moveColumn, orderedColumns, storedOrder } from '../../../web/src/columnOrder';
import { withLead } from '../../../web/src/tableLead';
import { timelineProps } from '../../../web/src/timelineBars';
import { withPersonalEdit } from '../../../web/src/viewState';
import { isDrawn, type DrawnKind } from '../actions/view';
import { api, type Row } from '../api';
import type { BoardCell } from '../ui/Board';
import { boardProp, columnsIn, columnsOf, columnValue, laneKeys, laneProp, lanesIn, movePatch, NO_LANE } from './board';
import { withAsked } from './filters';
import { groupLabel, numberKeys } from './groupLabel';
import type { DatedHandle } from './dated';
import type { Editing } from './TableView';
import { amend, reason, TITLE } from './unsent';
import { limitGroups, limitTrees } from './embedLimit';
import { NO_ANSWERS, type Answers } from './formAnswers';
import { useDatabaseHost } from './host';
import { useCalculations } from './useCalculations';
import { useRows, type Config } from './useDatabase';
import { useFilterBar } from './useFilterBar';
import { useGroups, type Groups } from './useGroups';
import { useNames } from './useNames';
import { useProperties } from './useProperties';
import { usePersonal } from './usePersonal';
import { useRowMenu, type RowPlace } from './useRowMenu';
import { useRowMoves } from './useRowMoves';
import { subItemProps, useViews } from './useViews';
import { childIds, keyOf, treeOf, type DrawnRow } from './rowOrder';
import { hasValue, isLong } from './Value';
import { inOrder, tableColumns, viewQuery } from './viewQuery';
import { t } from '../i18n';
import { usePageHistory } from '../pages/usePageHistory';
import { usePageShare } from '../pages/usePageShare';
import { closePeek, follow, navigate, pagePath, useNarrow, usePeek, usePhone } from '../router';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { OnDemand } from '../ui/OnDemand';
import type { RowNaming } from '../ui/Table';

// A database's view with everything around it (spec 035, T012 to T051; spec
// 036, T011): one for the database's own screen (pages/DatabaseScreen.tsx) and
// for a document (EmbeddedDatabase.tsx), so what works in one works in the
// other. They differ in where the views come from and go to (`source`, plan
// R6), in who may change what, and in how the pieces are laid out, which is
// theirs.
//
// What every kind of view needs is here, and each kind is drawn by a component
// of its own (TableView.tsx, BoardView.tsx, ListView.tsx, GalleryView.tsx,
// CalendarView.tsx, TimelineView.tsx, ChartView.tsx, FormView.tsx), loaded once
// such a view is open: a table never loads what draws a board, nor the other
// way round (SC-005). A chart draws numbers, not rows: it asks for those itself,
// and the rows here are the ones behind a group of it, once one is chosen. A
// form shows none: no rows are asked for, and nothing about rows is offered.
//
// The view is drawn as this person sees it: their own filters and sort laid
// over the shared ones, changed in the filter bar (useFilterBar.tsx), in its
// groups (useGroups.tsx) with their figures (useCalculations.tsx), its
// sub-items under their rows (rowOrder.ts). Views are changed from their tabs
// (useViews.tsx), columns from their headings, rows from their menu
// (useRowMenu.tsx) or by dragging them (useRowMoves.ts).

const LOAD = { table: () => import('./TableView'), board: () => import('./BoardView'), list: () => import('./ListView'), gallery: () => import('./GalleryView'), calendar: () => import('./CalendarView'), timeline: () => import('./TimelineView'), chart: () => import('./ChartView'), form: () => import('./FormView') } satisfies Record<DrawnKind, () => Promise<unknown>>;
const NO_RELATED: ReadonlyMap<string, Row> = new Map();
const TableView = lazy(LOAD.table);
const BoardView = lazy(LOAD.board);
const ListView = lazy(LOAD.list);
const GalleryView = lazy(LOAD.gallery);
const CalendarView = lazy(LOAD.calendar);
const TimelineView = lazy(LOAD.timeline);
const ChartView = lazy(LOAD.chart);
const FormView = lazy(LOAD.form);
/** What a list shows of a row beside its name and tags; web/'s. */
const LIST_PROPS = 3;

const Plus = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="size-button-icon-size-sm">
    <path d="M12 5v14M5 12h14" />
  </svg>
);

export type DatabaseTableOptions = {
  id: string;
  /** The database's, as it is shown. */
  name: string;
  /** The database, with the views that are drawn here: its own, or the
   *  document's. */
  source: Config;
  /** The open view; the first where that one is gone. */
  chosen: string | null;
  onPick: (viewId: string) => void;
  /** Under what this person's own changes to a view are kept. */
  scopeOf: (viewId: string) => string;
  /** May change its rows. */
  canEdit: boolean;
  /** May change where the views are kept; a lock is looked at here. */
  canEditViews: boolean;
  /** Inside a document: the first rows and a button for more (FR-019), its
   *  properties changed only after a question (FR-015a). */
  document?: {
    /** Holds the whole of it, for what looks for a part of it. */
    root: RefObject<HTMLElement>;
    /** Which embed, for whether its filter bar is shown. */
    place: string;
    /** The database's own views, to start another from. */
    copies: readonly ViewDef[];
  };
};

/** `note`: something was done, and can be undone. */
type Said = { text: string; note?: boolean; action?: { label: string; run: () => void } };

export function useDatabaseTable({ id, name, source, chosen, onPick, scopeOf, canEdit, canEditViews, document: inside }: DatabaseTableOptions) {
  const host = useDatabaseHost();
  const { rowsInNewTab, favorites } = host;
  const phone = usePhone();
  const narrow = useNarrow();
  const [said, setSaid] = useState<Said | null>(null);
  const refuse = useCallback((text: string) => setSaid({ text }), []);
  const history = usePageHistory({ canEdit, say: (text, note) => setSaid({ text, note }) });
  const share = usePageShare({ canEdit, say: refuse });
  const { config, personal: loaded, failed, reload: reloadConfig, addOption, changeSchema, changeView, changeViews, lockViews } = source;
  const personal = usePersonal(id, loaded, () => refuse(t('Your change to this view was not saved')));
  const views = config?.views;
  const view = views?.find((v) => v.id === chosen) ?? views?.[0];
  const scope = view ? scopeOf(view.id) : '';
  const schema = config?.schema;
  const kind = view && isDrawn(view.type) ? view.type : undefined;
  const isTable = kind === 'table';
  /** The view where it shows rows: what they are filtered and grouped by. */
  const rowView = kind && kind !== 'form' ? view : undefined;
  // What is typed in each form: here, above what a turned phone or another tab
  // takes off the screen.
  const [answers, setAnswers] = useState<Record<string, Answers>>({});
  // A view's id is its database's own, and this outlives a step to another.
  const formKey = `${id} ${view?.id}`;
  /** The public link made here, by database. */
  const [links, setLinks] = useState<Record<string, string>>({});
  // What draws it is asked for beside its rows, not after them. That it does
  // not come is said where it would stand (OnDemand).
  useEffect(() => {
    if (kind) LOAD[kind]().catch(() => {});
  }, [kind]);
  const query = useMemo(() => (rowView && schema ? viewQuery(rowView, schema, personal.states[scope]) : null), [rowView, schema, personal.states, scope]);
  const viewId = view?.id;
  const [behind, setBehind] = useState<{ view: string; filters: Filter[] } | null>(null);
  /** The rows behind a group of a chart: its own filters and these. */
  const showBehind = useCallback((filters: Filter[] | null) => setBehind(filters && viewId ? { view: viewId, filters } : null), [viewId]);
  const wanted = useMemo(() => {
    if (kind !== 'chart' || !query) return query;
    return behind && behind.view === viewId ? { ...query, filters: [...query.filters, ...behind.filters] } : null;
  }, [kind, query, behind, viewId]);
  // The last rows stay while the next are on their way, but not another
  // group's under this one's name.
  const rowsOf = kind === 'chart' && behind ? JSON.stringify([viewId, behind.filters]) : viewId;
  const data = useRows(id, rowsOf, wanted, refuse);
  const names = useNames(schema ?? NONE);
  const maySave = canEditViews && !config?.viewsLocked;
  // Its properties are the database's: from a document that takes both.
  const maySchema = canEdit && (!inside || canEditViews);
  const { buttons: filterButtons, bar: filterBar, on: filterState } = useFilterBar({
    id: inside?.place ?? id,
    view: rowView,
    scope,
    document: inside,
    schema: schema ?? NONE,
    personal,
    names,
    me: host.me.id,
    phone,
    maySave,
    changeView,
    onSay: refuse,
  });

  const rows = useMemo(() => data.rows && inOrder(data.rows, query?.sort ?? null, schema ?? NONE), [data.rows, query, schema]);
  // The rows under their rows, when the view draws a relation of the database
  // to itself so. Folding them away is this screen's, and a wide one's.
  const subProp = view && isTable && schema ? subItemProps(id, schema).find((p) => p.id === view.subItemProp)?.id : undefined;
  const [folds, setFolds] = useState<Record<string, ReadonlySet<string>>>({});
  const folded = (!phone && view && folds[view.id]) || NO_FOLDS;
  const fold = useCallback((viewId: string, path: string, on: boolean) => {
    setFolds((cur) => {
      const next = new Set(cur[viewId]);
      if (on) next.add(path);
      else next.delete(path);
      return { ...cur, [viewId]: next };
    });
  }, []);
  const trees = useMemo(() => {
    if (!rows || !subProp) return null;
    const whole = treeOf(rows, subProp, NO_FOLDS);
    const drawn = folded.size ? treeOf(rows, subProp, folded) : whole;
    return drawn.map((d, i) => ({ drawn: d, whole: whole[i] }));
  }, [rows, subProp, folded]);
  const drawnRows = useMemo<readonly DrawnRow[] | null>(() => (trees ? trees.flatMap((x) => x.drawn) : rows), [trees, rows]);
  const { lead: leading, columns: props } = useMemo(() => (view && schema ? tableColumns(view, schema) : { lead: undefined, columns: [] as PropDef[] }), [view, schema]);
  const listed = useMemo(() => props.slice(0, LIST_PROPS), [props]);
  const tagged = useMemo(() => (kind === 'list' || kind === 'chart') && !!rows?.some((r) => r.tags?.length), [kind, rows]);
  // A board's columns, and what they come from.
  const by = useMemo(() => (kind === 'board' && view && schema ? boardProp(view, schema) : undefined), [kind, view, schema]);
  // A relation to a database this person may not read, or to none, has no rows
  // to make columns from: every card stands under "No …", as in web/.
  const target = by?.type === 'relation' ? by.relationCollection ?? '' : undefined;
  const related = target === undefined ? null : names.rows(target) ?? (!target || names.failed(target) === 'refused' ? NO_RELATED : null);
  const columns = useMemo(() => (by && view ? columnsOf(view, by, related) : null), [view, by, related]);
  const lane = useMemo(() => (by && view && schema ? laneProp(view, schema, by) : undefined), [by, view, schema]);
  const lanes = useMemo(() => (lane && rows ? laneKeys(rows, lane) : undefined), [lane, rows]);

  // The properties as they are now, for an editor that outlived its own.
  const known = useRef(schema);
  known.current = schema;
  const { set, give } = data;
  const change = useCallback(
    (row: string, prop: string, value: unknown) => {
      if (known.current?.some((p) => p.id === prop)) set(row, prop, value);
      else refuse(t('This property is no longer there.'));
    },
    [set, refuse],
  );
  /** Several of a row's values, in one request: a card's column and lane, a
   *  bar's two dates. */
  const giveRow = useCallback(
    (row: string, values: Record<string, unknown>) => {
      if (Object.keys(values).every((prop) => known.current?.some((p) => p.id === prop))) give(row, values);
      else refuse(t('This property is no longer there.'));
    },
    [give, refuse],
  );

  const amendValue = useCallback(
    (row: string, prop: string, next: (current: unknown) => unknown) => {
      if (known.current?.some((p) => p.id === prop)) void amend(id, row, prop, next);
      else refuse(t('This property is no longer there.'));
    },
    [id, refuse],
  );

  // A phone's row lays out what has a value, and long values wide. While an
  // editor is open in a row that stays as it was: a value emptied, or grown
  // long, would otherwise move its own open sheet away.
  const [editing, setEditing] = useState<Editing | null>(null);
  // The groups' (below): a cell is the same function whatever they do.
  const groupsNow = useRef<Groups | null>(null);
  /** The calendar or the timeline that is open. */
  const dated = useRef<DatedHandle | null>(null);
  // Where a row opens is the view's choice, by web/'s rule (peek.ts).
  const openIn = view?.openIn;
  const root = inside?.root;
  const openRow = (row: string, where?: RowPlace) => {
    const how = where ?? rowOpenAction({}, openIn, rowsInNewTab, !narrow);
    if (how === 'tab' || how === 'new_tab') host.onOpenInNewTab(row);
    else if (how === 'side' || how === 'center') host.openPeek({ id: row, mode: how }, false, root?.current);
    else navigate(pagePath(row));
  };
  const { onOpenInNewTab, openPeek } = host;
  const onOpen = useCallback(
    (r: Row, e: MouseEvent<HTMLAnchorElement>) => {
      // A new tab or window by the click itself is the browser's.
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const how = rowOpenAction({}, openIn, rowsInNewTab, !narrow);
      if (how === 'navigate') return follow(e);
      e.preventDefault();
      if (how === 'new_tab') onOpenInNewTab(r.id);
      else openPeek({ id: r.id, mode: how }, false, root?.current);
    },
    [openPeek, openIn, rowsInNewTab, narrow, onOpenInNewTab, root],
  );

  // The row that is open beside or over the table (pages/RowPeek.tsx).
  const peeked = usePeek()?.id;
  // Under several rows it is drawn several times.
  const peekedAt = useMemo(() => (peeked ? [...new Set([peeked, ...(drawnRows ?? []).filter((r) => r.id === peeked).map(keyOf)])] : undefined), [peeked, drawnRows]);

  // ---- A row's name as a field, and new rows ----
  const [renaming, setRenaming] = useState<string | null>(null);
  const renamed = drawnRows?.find((r) => keyOf(r) === renaming);
  const naming = useMemo<RowNaming | undefined>(
    () =>
      renamed && {
        row: keyOf(renamed),
        label: t('Name'),
        value: renamed.title,
        onSave: (next) => set(renamed.id, TITLE, next),
        onClose: () => setRenaming((cur) => (cur === keyOf(renamed) ? null : cur)),
      },
    [renamed, set],
  );
  // Past the first rows of a document, a row somebody here just made or moved
  // is drawn all the same: it would vanish the moment it is made.
  const [limits, setLimits] = useState<Readonly<Record<string, number>>>({});
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(NO_FOLDS);
  const reveal = (row: string) => inside && setRevealed((cur) => new Set(cur).add(row));
  const [adding, setAdding] = useState(false);
  const current = useRef(data.key);
  current.current = data.key;
  /** `values`: those of the group it is made in. `after`: right below that
   *  row. `under`: a sub-item of that one, behind another of its own or last. */
  const addRow = async (values?: Record<string, unknown>, { after, under, behind }: { after?: string; under?: { path: string; row: Row }; behind?: string } = {}) => {
    if (!view || adding) return;
    setAdding(true);
    setSaid(null);
    const to = data.key;
    try {
      // The server gives the row what the view's filters ask for (FR-009),
      // as this person has them: a change still on its way goes first.
      await personal.flush();
      const row = await api.addRow(id, inside ? { viewFilters: query?.filters ?? [] } : { viewId: view.id }, values, after);
      reveal(row.id);
      if (under && subProp) {
        // First, or it would stand among the rows at the top for a moment.
        const linked = await amend(id, under.row.id, subProp, (current) => {
          const ids = childIds({ ...under.row, props: { [subProp]: current } }, subProp);
          const at = behind === undefined ? -1 : ids.indexOf(behind);
          return at < 0 ? [...ids, row.id] : [...ids.slice(0, at + 1), row.id, ...ids.slice(at + 1)];
        });
        if (!linked) {
          // Not left behind among the rows at the top; the reason is said.
          await api.trashPage(row.id).catch(() => {});
          data.reload();
          return setAdding(false);
        }
        fold(view.id, under.path, false);
      }
      const action = { label: t('Open'), run: () => navigate(pagePath(row.id)) };
      if (row.matchesView === false) setSaid({ text: t("The new row doesn't match this view's filters, so it isn't shown here."), action });
      // No row of a chart is there to name; its numbers follow.
      else if (kind === 'chart') setSaid({ text: t('A row was added.'), note: true, action });
      else {
        const made = { id: row.id, title: row.title ?? '', icon: row.icon ?? '', props: row.props ?? {}, position: row.position, cover: row.cover };
        data.add(made, to);
        // Another view may be open by now, where the row need not belong.
        if (current.current !== to) return setAdding(false);
        if (!under && groupsNow.current?.reveal(made) === false) setSaid({ text: t("The new row is in a hidden group, so it isn't shown here."), action });
        else setRenaming(under ? `${under.path}/${row.id}` : row.id);
      }
    } catch (err) {
      refuse(reason(err));
    }
    setAdding(false);
  };

  // ---- Figures and groups ----
  const calculations = useCalculations({ view, lead: leading, columns: props, phone, maySave, changeView, onSay: refuse });
  /** Changes the view for everyone, shown at once. */
  const saveView = (change: Parameters<Config['changeView']>[1]) => view && void changeView(view.id, change, true).catch((err) => refuse(reason(err)));
  /** The view's columns moved: only the ones that move (the first checkbox
   *  leads the rows), the hidden ones keeping their places. */
  const moveColumns = (move: (order: string[]) => string[]) =>
    saveView((now, all) => {
      const { lead, columns } = tableColumns(now, all);
      const ids = all.map((p) => p.id);
      const shown = orderedColumns(ids, now.colOrder, now.hidden ?? []);
      return { colOrder: storedOrder(ids, now.colOrder, withLead(move(columns.map((p) => p.id)), lead?.id, shown)) };
    });
  const columnAt = (prop: string) => props.findIndex((p) => p.id === prop);
  const arrange = {
    can: (prop: string, by: -1 | 1) => columnAt(prop) >= 0 && !!props[columnAt(prop) + by],
    move: (prop: string, by: -1 | 1) => moveColumns((order) => moveColumn(order, prop, by)),
    hide: (prop: string) => saveView((now) => ({ hidden: [...(now.hidden ?? []).filter((x) => x !== prop), prop] })),
  };
  const properties = useProperties({ id, name, schema: schema ?? NONE, names, changeSchema, place: 'heading', maySave, confirmFirst: !!inside, calculations: calculations.choices, arrange, finger: phone, onSay: refuse });
  const { complete } = data;
  const { foot: figures } = calculations;
  // Until every row is here a figure would be a wrong one. Only a table has
  // them.
  const footOf = useCallback((of: readonly Row[], groupedBy?: PropDef) => (isTable && complete && of.length ? figures(of, groupedBy) : undefined), [isTable, complete, figures]);
  const foot = useMemo(() => (rows ? footOf(rows) : undefined), [rows, footOf]);
  const groups = useGroups({
    view: rowView,
    boardBy: by,
    columns,
    lane,
    scope,
    schema: schema ?? NONE,
    query,
    rows,
    trees,
    names,
    personal,
    phone,
    canEdit,
    maySave,
    mayChange: maySchema,
    askFirst: inside && properties.askFirst,
    foot: footOf,
    addRow: (values) => void addRow(values),
    addOption,
    changeView,
    onSay: refuse,
  });
  groupsNow.current = groups;

  // ---- A document's first rows ----
  const limit = (inside && view && limits[view.id]) || EMBED_ROW_STEP;
  const { groups: allGroups } = groups.table ?? {};
  const { isNew } = groups;
  const part = useMemo(() => {
    // A board stands whole: its columns scroll sideways, and a limit would
    // hide cards of the last ones (FR-006). So do a calendar and a timeline: a
    // day would look free that is not.
    if (!inside || !kind || kind === 'board' || kind === 'calendar' || kind === 'timeline') return null;
    const isRevealed = (r: DrawnRow) => revealed.has(r.id);
    return allGroups ? { rows: drawnRows, ...limitGroups(allGroups, limit, isRevealed, isNew) } : { groups: undefined, ...limitTrees(drawnRows, limit, isRevealed) };
    // `inside` is written anew each time; whether there is one does not change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!inside, kind, allGroups, drawnRows, limit, revealed, isNew]);

  // ---- Moving a row, and its menu ----
  const moves = useRowMoves({
    rows: drawnRows,
    groups: allGroups,
    drawn: part ?? undefined,
    onMove: (row) => reveal(row.id),
    subProp,
    sorted: !!query?.sort,
    dropSort: () => view && personal.set(scope, withPersonalEdit(view, personal.states[scope], { sort: null })),
    patch: groups.patch,
    change,
    place: data.place,
  });
  // A drop puts the column's value in the place of what was there (web/), and
  // with another lane that one's too, in one request: the card is never half
  // moved, and the row's history has one entry for it.
  const moveCard = (id: string, from: BoardCell, to: BoardCell) => {
    const row = rows?.find((r) => r.id === id);
    const patch = row && by && movePatch(row, by, lane, from, to);
    if (patch) giveRow(id, patch);
  };
  /** The columns a card is not in, for its menu: those that are shown, or it
   *  would vanish. */
  const otherColumns = (row: Row) => {
    if (!by || !columns) return [];
    const own = columnsIn(row.props[by.id], new Set(columns.all.filter((k) => k !== NO_VALUE)));
    return columns.shown.filter((k) => !own.includes(k)).map((key) => ({ key, name: groupLabel(key, by, {}, names).words }));
  };
  const laneName = (key: string) => groupLabel(key === NO_LANE ? NO_VALUE : key, lane!, {}, names, numberKeys(lane!, rows)).words;
  /** And the lanes; what a formula or rollup comes to is nobody's to choose. */
  const otherLanes = (row: Row) => {
    if (!lane || !lanes || lane.type === 'formula' || lane.type === 'rollup') return [];
    const own = lanesIn(row, lane, lanes);
    return lanes.filter((k) => !own.includes(k)).map((key) => ({ key, name: laneName(key) }));
  };
  /** After a card was moved from its menu: the one that was used is gone from
   *  there, and the focus follows it. */
  const followCard = (id: string) =>
    requestAnimationFrame(() => {
      if (document.activeElement && document.activeElement !== document.body) return;
      const card = [...(inside?.root.current ?? document).querySelectorAll<HTMLElement>('[data-stop]')].find((el) => el.dataset.stop!.endsWith(`,${JSON.stringify(id)}]`));
      card?.querySelector('a')?.focus();
    });
  const rowMenu = useRowMenu({
    canEdit,
    kind: kind ?? 'table',
    columns: otherColumns,
    lanes: otherLanes,
    ends: kind === 'timeline' && !!timelineProps(view!, schema ?? NONE).end,
    tree: !!subProp,
    phone,
    narrow,
    // Those that are changed in the row itself.
    props: kind === 'list' || kind === 'chart' ? listed : kind === 'gallery' ? props.filter((p) => isOptionType(p.type)) : props,
    favorites,
    canMove: moves.can,
    do: {
      open: (row, where) => openRow(row.id, where),
      rename: (row) => setRenaming(keyOf(row)),
      edit: (row, prop, at) => {
        if (prop.type === 'checkbox') {
          at.focus();
          const now = rows?.find((r) => r.id === row.id) ?? row;
          return change(row.id, prop.id, now.props[prop.id] !== true);
        }
        const press = () => {
          // At the copy the menu was opened from, by what its editor is called.
          const own = at.isConnected ? at.closest('[data-row]') : (inside?.root.current ?? document).querySelector(`[data-row="${CSS.escape(keyOf(row))}"]`);
          const does = t('Edit {name}', { name: prop.name });
          const control = [...(own?.querySelectorAll<HTMLElement>('button') ?? [])].find((b) => b.getAttribute('aria-label') === does || b.getAttribute('aria-description') === does);
          control?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
          control?.focus();
          control?.click();
        };
        if (!isTable || !phone || hasValue(prop, row.props[prop.id])) return press();
        // A phone's row leaves an empty value out: it is drawn first.
        const shown = new Set(props.filter((p) => p.id === prop.id || hasValue(p, row.props[p.id])).map((p) => p.id));
        setEditing({ row: row.id, key: prop.id, shown, long: new Set(props.filter((p) => isLong(p, row.props[p.id])).map((p) => p.id)) });
        requestAnimationFrame(press);
      },
      comment: (row) => {
        openPeek({ id: row.id, mode: narrow || openIn === 'center_peek' ? 'center' : 'side' }, true, root?.current);
      },
      addBelow: (row, group) => void (row.under ? addRow(undefined, { under: row.under, behind: row.id }) : addRow(group ? groups.valuesIn(group) : undefined, { after: row.id })),
      addSubItem: (row) => void addRow(undefined, { under: { path: keyOf(row), row } }),
      move: moves.step,
      moveToColumn: (row, column) => {
        if (by) giveRow(row.id, { [by.id]: columnValue(by, column) });
        followCard(row.id);
      },
      moveToLane: (row, from, to) => {
        moveCard(row.id, { column: '', lane: from }, { column: '', lane: to });
        // A folded lane would hide it, and the focus with it.
        groups.foldLane(to, false);
        followCard(row.id);
      },
      moveToDate: (row, at) => dated.current?.ask(row, at),
      changeEnds: (row, at) => dated.current?.ask(row, at, 'ends'),
      favorite: (row) => host.onFavorite(row.id),
      copyFailed: () => refuse(t('The link could not be copied.')),
      duplicate: (row) => void api.duplicatePage(row.id).then(
          ({ id }) => {
            reveal(id);
            data.reload();
          },
          (err) => refuse(reason(err)),
        ),
      share: (row, at) => share.open({ id: row.id }, at),
      history: (row, at) => history.open({ id: row.id, title: row.title }, () => (at.isConnected ? at : null)),
      trash: (row, at) => {
        // The table moves it to the line that takes this one's place.
        at.focus();
        const back = () =>
          void api.restorePage(row.id).then(
            () => {
              setSaid(null);
              data.reload();
            },
            (err) => refuse(reason(err)),
          );
        void api.trashPage(row.id).then(
          () => {
            if (peeked === row.id) closePeek();
            setSaid({ text: t('“{name}” is in the trash.', { name: row.title || t('Untitled') }), note: true, action: { label: t('Undo'), run: back } });
            data.reload();
          },
          (err) => refuse(reason(err)),
        );
      },
    },
  });

  // ---- What is on the screen ----
  const toolbar = kind && (
    <span className="flex shrink-0 items-center gap-50">
      {filterButtons}
      {groups.button}
      {maySchema && properties.button}
      {canEdit && rowView && (
        <Button emphasis="high" tone="primary" size={phone ? 'finger' : 'sm'} icon={<Plus />} disabled={adding} focusableWhenDisabled onClick={() => void addRow(dated.current?.values())}>
          {t('New')}
        </Button>
      )}
    </span>
  );
  const messages = (said || data.unsaved || failed || data.failed) && (
    <div className="flex flex-col gap-100 bg-surface-default py-100">
      {said && (
        <div className="flex items-center gap-200">
          <Alert tone={said.note ? 'note' : 'danger'}>{said.text}</Alert>
          {said.action && (
            <Button size={phone ? 'finger' : 'sm'} onClick={said.action.run}>
              {said.action.label}
            </Button>
          )}
          <Button emphasis="low" size={phone ? 'finger' : 'sm'} onClick={() => setSaid(null)}>
            {t('Dismiss')}
          </Button>
        </div>
      )}
      {data.unsaved && <Alert>{t('Not saved. It is sent again as soon as the server can be reached.')}</Alert>}
      {(failed || data.failed) && (
        <div className="flex items-center gap-200">
          <Alert>{t('This database could not be loaded.')}</Alert>
          <Button
            size={phone ? 'finger' : 'sm'}
            onClick={() => {
              reloadConfig();
              data.reload();
            }}
          >
            {t('Try again')}
          </Button>
        </div>
      )}
    </div>
  );
  const pickView = (next: string) => {
    onPick(next);
    setRenaming(null);
  };
  const viewsUi = useViews({ id, views: views ?? NO_VIEWS, view, schema: schema ?? NONE, lock: config?.viewsLocked ?? null, canEdit: canEditViews, document: inside && { root: inside.root, name, copies: inside.copies }, phone, config: { changeView, changeViews, lockViews, changeSchema }, mayChange: maySchema, onPick: pickView, onSay: refuse });

  const filtered = !!query?.filters.length;
  const empty = groups.allHidden
    ? t('Every group is hidden. Show one from the Group menu.')
    : kind === 'chart' // Of one group: the database may well have rows.
    ? t('No rows yet.')
    : filtered
    ? t('No rows match the filters. Change or remove one to see more rows.')
    : !canEdit
      ? t('No rows yet.')
      : schema?.length
        ? t('No rows yet. Press New to add the first one.')
        : t('No rows and no properties yet. Press New to add a row; its text is written on its own page.');
  /** What a new card in a cell is given. Several values: also the one a
   *  filter asks for, which the server leaves alone once a value is given. */
  const addCard = ({ column, lane: to = NO_LANE }: BoardCell) => {
    const values: Record<string, unknown> = {};
    if (by && column !== NO_VALUE) values[by.id] = withAsked(by.id, columnValue(by, column), query?.filters);
    // Null: what a formula or rollup comes to.
    const own = lane && to !== NO_LANE ? columnValue(lane, to) : null;
    if (lane && own !== null) values[lane.id] = withAsked(lane.id, own, query?.filters);
    void addRow(Object.keys(values).length ? values : undefined);
  };
  /** The server gives a new row its first status, so one without cannot be
   *  made (server/status.go, fillStatusDefaults). */
  const mayAdd = ({ column, lane: to }: BoardCell) => !(by?.type === 'status' && column === NO_VALUE) && !(lane?.type === 'status' && to === NO_LANE);
  const loading = !data.failed && (
    <p role="status" className={note({ flush: !!inside })}>
      {t('Loading…')}
    </p>
  );
  /** `flush`: it stands in something with an edge of its own. */
  const listOf = (shown: ViewDef, drawn: readonly DrawnRow[], flush: boolean, moveRow?: typeof moves.table) => (
    <ListView
      name={name}
      view={shown}
      leading={leading}
      props={listed}
      names={names}
      rows={part ? part.rows ?? [] : drawn}
      groups={groups}
      shownGroups={part?.groups}
      tagged={tagged}
      phone={phone}
      flush={flush}
      canEdit={canEdit}
      groupsNow={groupsNow}
      change={change}
      amend={amendValue}
      addOption={addOption}
      onSay={refuse}
      onOpen={onOpen}
      menu={rowMenu.menu}
      moveRow={moveRow}
      naming={naming}
      empty={empty}
      peeked={peekedAt}
    />
  );
  const unloaded = <Alert>{t('This view could not be loaded. Reload the page and try again.')}</Alert>;
  /** The one a public link opens (server/public_form.go). */
  const firstForm = views?.find((v) => v.type === 'form');
  const body = !view ? null : !kind ? (
    <p className={note({ flush: !!inside })}>{t('This view cannot be shown here. Its settings are kept.')}</p>
  ) : kind === 'form' ? (
    <OnDemand key={view.id} failed={unloaded}>
      <FormView
        id={id}
        name={name}
        view={view}
        schema={schema ?? NONE}
        phone={phone}
        canEdit={canEdit}
        change={maySave ? saveView : undefined}
        first={firstForm && firstForm.id !== view.id ? firstForm.name : undefined}
        answers={answers[formKey] ?? NO_ANSWERS}
        onAnswers={(next) => setAnswers((cur) => ({ ...cur, [formKey]: next(cur[formKey] ?? NO_ANSWERS) }))}
        link={links[id] ?? ''}
        onLink={(link) => setLinks((cur) => ({ ...cur, [id]: link }))}
        onSay={refuse}
      />
    </OnDemand>
  ) : kind === 'chart' ? (
    <OnDemand key={view.id} failed={unloaded}>
      <ChartView
        id={id}
        view={view}
        schema={schema ?? NONE}
        filters={query?.filters ?? NO_FILTERS}
        phone={phone}
        flush={!!inside || !phone}
        change={maySave ? saveView : undefined}
        onBehind={showBehind}
        list={drawnRows ? <OnDemand failed={unloaded}>{listOf(view, drawnRows, true)}</OnDemand> : loading}
        openRow={openRow}
        onSay={refuse}
        onNote={(text) => setSaid({ text, note: true })}
      />
    </OnDemand>
  ) : !drawnRows ? (
    loading
  ) : (
    <OnDemand key={kind} failed={unloaded}>
      {kind === 'table' ? (
        <TableView
          name={name}
          view={view}
          leading={leading}
          props={props}
          names={names}
          rows={part ? part.rows ?? [] : drawnRows}
          groups={groups}
          shownGroups={part?.groups}
          tree={!!subProp}
          phone={phone}
          flush={!!inside}
          canEdit={canEdit}
          maySave={maySave}
          maySchema={maySchema}
          editing={editing}
          setEditing={setEditing}
          groupsNow={groupsNow}
          change={change}
          amend={amendValue}
          addOption={addOption}
          onSay={refuse}
          fold={fold}
          onOpen={onOpen}
          menu={rowMenu.menu}
          moveRow={canEdit && !phone ? moves.table : undefined}
          naming={naming}
          foot={foot}
          calculate={complete ? calculations.table : undefined}
          properties={properties}
          moveColumns={moveColumns}
          save={saveView}
          empty={empty}
          peeked={peekedAt}
        />
      ) : kind === 'list' ? (
        listOf(view, drawnRows, !!inside, canEdit && !phone ? moves.table : undefined)
      ) : kind === 'gallery' ? (
        <GalleryView
          name={name}
          view={view}
          schema={schema ?? NONE}
          names={names}
          rows={part ? part.rows ?? [] : drawnRows}
          phone={phone}
          flush={!!inside}
          canEdit={canEdit}
          groupsNow={groupsNow}
          change={change}
          amend={amendValue}
          addOption={addOption}
          onSay={refuse}
          onOpen={onOpen}
          menu={rowMenu.menu}
          naming={naming}
          current={peeked}
          empty={empty}
        />
      ) : kind === 'calendar' ? (
        <CalendarView
          name={name}
          view={view}
          schema={schema ?? NONE}
          names={names}
          rows={drawnRows}
          complete={complete}
          phone={phone}
          flush={!!inside}
          canEdit={canEdit}
          handle={dated}
          change={change}
          onOpen={onOpen}
          menu={rowMenu.menu}
          naming={naming}
          current={peeked}
          onAdd={canEdit ? (values) => void addRow(values) : undefined}
          onAddDate={maySchema ? viewsUi.addDate : undefined}
          empty={empty}
        />
      ) : kind === 'timeline' ? (
        <TimelineView
          name={name}
          view={view}
          schema={schema ?? NONE}
          names={names}
          rows={drawnRows}
          complete={complete}
          phone={phone}
          flush={!!inside}
          canEdit={canEdit}
          handle={dated}
          give={giveRow}
          onScale={maySave ? (timelineScale) => saveView(() => ({ timelineScale })) : undefined}
          onOpen={onOpen}
          menu={rowMenu.menu}
          naming={naming}
          current={peeked}
          onAdd={canEdit ? (values) => void addRow(values) : undefined}
          onAddDate={maySchema ? viewsUi.addDate : undefined}
          empty={empty}
        />
      ) : (
        <BoardView
          name={name}
          view={view}
          schema={schema ?? NONE}
          by={by}
          missing={maySave && maySchema ? `${t('This board has no property to make columns from.')} ${t('Choose one with Group, or add a select under Properties.')}` : t('This board has no property to make columns from.')}
          columns={columns}
          lane={lane}
          lanes={lanes}
          foldedLanes={personal.states[scope]?.foldedLanes}
          foldLane={groups.foldLane}
          arrange={groups.board}
          names={names}
          rows={drawnRows}
          sort={query?.sort ?? null}
          order={query?.sort ? data.rows ?? drawnRows : drawnRows}
          workspace={host.workspaceOf(id)}
          phone={phone}
          flush={!!inside}
          onOpen={onOpen}
          menu={rowMenu.menu}
          naming={naming}
          current={peeked}
          mayAdd={mayAdd}
          onAdd={canEdit ? addCard : undefined}
          onMove={canEdit ? moveCard : undefined}
          empty={empty}
        />
      )}
    </OnDemand>
  );

  const boxes = (
    <>
      {rowMenu.box}
      {history.box}
      {share.box}
      {viewsUi.boxes}
      {isTable && calculations.box}
      {maySchema && properties.boxes}
      {groups.boxes}
    </>
  );
  return {
    views,
    view,
    names,
    phone,
    pickView,
    toolbar,
    filterBar,
    /** What the view does while its filter bar is not shown. */
    filterState,
    /** What went wrong, or was done and can be undone. */
    messages,
    body,
    /** Its menus, panels and questions. */
    boxes,
    tabs: viewsUi.tabs,
    /** On a phone, instead of the tabs. */
    viewButton: viewsUi.button,
    /** Draws more rows, where some are left out. */
    showMore: part?.more && view && drawnRows ? () => setLimits((cur) => ({ ...cur, [view.id]: nextLimit(limit) })) : undefined,
  };
}

const note = cva('m-0 py-300 text-sm text-text-muted', { variants: { flush: { true: '', false: 'px-400' } } });

const NONE: PropDef[] = [];
const NO_VIEWS: ViewDef[] = [];
const NO_FILTERS: Filter[] = [];
const NO_FOLDS: ReadonlySet<string> = new Set();
