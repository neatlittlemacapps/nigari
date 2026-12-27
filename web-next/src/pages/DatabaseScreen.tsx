import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { readViewId, setUiAccount, writeViewId } from '../../../web/src/pageUiState';
import { rowOpenAction } from '../../../web/src/peek';
import type { PropDef, ViewDef } from '../../../web/src/types';
import { moveColumn, moveToGap, orderedColumns, storedOrder } from '../../../web/src/columnOrder';
import { withLead } from '../../../web/src/tableLead';
import { viewScope, withPersonalEdit } from '../../../web/src/viewState';
import { api, type Me, type Row } from '../api';
import { EditableValue, isEditable } from '../database/EditableValue';
import { amend, reason, TITLE } from '../database/unsent';
import { RowProperties } from '../database/RowProperties';
import { useCalculations } from '../database/useCalculations';
import { useConfig, useRows } from '../database/useDatabase';
import { useFilterBar } from '../database/useFilterBar';
import { useGroups, type Groups } from '../database/useGroups';
import { useNames } from '../database/useNames';
import { useProperties } from '../database/useProperties';
import { usePersonal } from '../database/usePersonal';
import { useRowMenu, type RowPlace } from '../database/useRowMenu';
import { useRowMoves } from '../database/useRowMoves';
import { subItemProps, useViews } from '../database/useViews';
import { childIds, keyOf, treeOf, type DrawnRow } from '../database/rowOrder';
import { hasValue, isLong } from '../database/Value';
import { inOrder, tableColumns, viewQuery } from '../database/viewQuery';
import { t } from '../i18n';
import { closePeek, follow, navigate, openPeek, pagePath, useNarrow, usePeek, usePhone } from '../router';
import { LineEditor } from '../ui/ValueEditor';
import { TopBar } from '../shell/TopBar';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Peek } from '../ui/Peek';
import { SymbolGlyph } from '../ui/SymbolGlyph';
import { LEAD, NAME, Table, type RowNaming, type TableColumn } from '../ui/Table';
import { Tabs } from '../ui/Tabs';
import { PageScreen } from './PageScreen';

// A database's own screen (spec 035, slice 3, T012, T016, T017): its views,
// and the open one as a table whose values are edited in place. Its own
// chunk (Shell.tsx): reading a document never loads it (SC-006).
//
// The view is drawn as this person sees it: their own filters and sort laid
// over the shared ones, changed in the filter bar (useFilterBar.tsx), in its
// groups (useGroups.tsx) with their figures (useCalculations.tsx), its
// sub-items under their rows (rowOrder.ts). Views are changed from their tabs
// (useViews.tsx), columns from their headings, rows from their menu
// (useRowMenu.tsx) or by dragging them (useRowMoves.ts). Other types of view
// say that they come later, and nothing of theirs is changed (FR-014).

const Plus = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="size-button-icon-size-sm">
    <path d="M12 5v14M5 12h14" />
  </svg>
);

export type DatabaseScreenProps = {
  id: string;
  title: string;
  /** Whose memory the last open view is, and who writes in a row's page. */
  me: NonNullable<Me['user']>;
  /** This account opens rows in a new tab, in views that say nothing else. */
  rowsInNewTab: boolean;
  canEdit: boolean;
  lead?: ReactNode;
  onOpenInNewTab: (id: string) => void;
  /** This person's favourite pages, for a row's menu. */
  favorites: readonly string[];
  onFavorite: (id: string) => void;
  /** Just made, with no row in the tree to type its name in: the heading is
   *  the field. `onNamed`: what was typed, or null when it was left. */
  naming?: boolean;
  onNamed?: (title: string | null) => void;
};

/** `note`: something was done, and can be undone. */
type Said = { text: string; note?: boolean; action?: { label: string; run: () => void } };

export default function DatabaseScreen({ id, title, me, rowsInNewTab, canEdit, lead, onOpenInNewTab, favorites, onFavorite, naming: titling, onNamed }: DatabaseScreenProps) {
  const phone = usePhone();
  const narrow = useNarrow();
  const [said, setSaid] = useState<Said | null>(null);
  const refuse = useCallback((text: string) => setSaid({ text }), []);
  const { config, personal: loaded, failed, reload: reloadConfig, addOption, changeSchema, changeView, changeViews, lockViews } = useConfig(id);
  const personal = usePersonal(id, loaded, () => refuse(t('Your change to this view was not saved')));
  const [chosen, setChosen] = useState(() => {
    setUiAccount(me.id);
    return readViewId(id);
  });
  const views = config?.views;
  const view = views?.find((v) => v.id === chosen) ?? views?.[0];
  const schema = config?.schema;
  const isTable = view?.type === 'table';
  const query = useMemo(() => (view && schema && isTable ? viewQuery(view, schema, personal.states[viewScope(view.id)]) : null), [view, schema, isTable, personal.states]);
  const data = useRows(id, view?.id, query, refuse);
  const names = useNames(schema ?? NONE);
  const maySave = canEdit && !config?.viewsLocked;
  const { buttons: filterButtons, bar: filterBar } = useFilterBar({
    id,
    view: isTable ? view : undefined,
    schema: schema ?? NONE,
    personal,
    names,
    me: me.id,
    phone,
    maySave,
    changeView,
    onSay: refuse,
  });
  const name = title || t('Untitled');

  useEffect(() => {
    // The tab's title is the database's while it is open.
    const before = document.title;
    document.title = name;
    return () => void (document.title = before);
  }, [name]);

  const rows = useMemo(() => data.rows && inOrder(data.rows, query?.sort ?? null, schema ?? NONE), [data.rows, query, schema]);
  // The rows under their rows, when the view draws a relation of the database
  // to itself so. Folding them away is this screen's, and a wide one's.
  const subProp = isTable && schema ? subItemProps(id, schema).find((p) => p.id === view.subItemProp)?.id : undefined;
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
  const columns = useMemo<TableColumn[]>(
    () => props.map((p) => ({ key: p.id, label: p.name, width: view?.colWidths?.[p.id], align: p.type === 'number' ? 'end' : 'start' })),
    [props, view],
  );

  // The properties as they are now, for an editor that outlived its own.
  const known = useRef(schema);
  known.current = schema;
  const { set } = data;
  const change = useCallback(
    (row: string, prop: string, value: unknown) => {
      if (known.current?.some((p) => p.id === prop)) set(row, prop, value);
      else refuse(t('This property is no longer there.'));
    },
    [set, refuse],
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
  const [editing, setEditing] = useState<{ row: string; key: string; shown: Set<string>; long: Set<string> } | null>(null);
  // The groups' (below): a cell is the same function whatever they do.
  const groupsNow = useRef<Groups | null>(null);
  const cell = useCallback(
    (row: Row, key: string) => {
      const prop = props.find((p) => p.id === key);
      if (!prop) return null;
      const value = row.props[key];
      if (phone && !(editing?.row === row.id ? editing.shown.has(key) : hasValue(prop, value))) return null;
      return (
        <EditableValue
          place={`${row.id} ${key}`}
          prop={prop}
          value={value}
          names={names}
          onChange={canEdit && isEditable(prop) ? (next) => change(row.id, key, next) : undefined}
          onAmend={(next) => amendValue(row.id, key, next)}
          onNewOption={addOption}
          onError={refuse}
          line={!phone}
          finger={phone}
          align={!phone && prop.type === 'number' ? 'end' : 'start'}
          onEditing={(open) => {
            groupsNow.current?.onEditing(row, key, open);
            if (!phone) return;
            const ids = (test: (p: PropDef) => boolean) => new Set(props.filter(test).map((p) => p.id));
            // From the row's menu it is drawn for this already, empty as it is.
            if (open) setEditing((cur) => (cur?.row === row.id && cur.key === key ? cur : { row: row.id, key, shown: ids((p) => hasValue(p, row.props[p.id])), long: ids((p) => isLong(p, row.props[p.id])) }));
            else setEditing((cur) => (cur?.row === row.id && cur.key === key ? null : cur));
          }}
        />
      );
    },
    [props, phone, editing, names, canEdit, change, amendValue, addOption, refuse],
  );
  const viewId = view?.id;
  const rowName = useCallback(
    (r: DrawnRow) => ({
      title: r.title || t('Untitled'),
      href: pagePath(r.id),
      icon: r.icon ? <SymbolGlyph value={r.icon} /> : undefined,
      depth: r.depth,
      partOf: r.under && t('Part of {name}', { name: r.under.row.title || t('Untitled') }),
      fold: r.kids && !phone ? { open: r.kids === 'open', label: t('Sub-items of {name}', { name: r.title || t('Untitled') }), toggle: () => fold(viewId!, keyOf(r), r.kids === 'open') } : undefined,
    }),
    [phone, fold, viewId],
  );
  const long = useCallback((r: Row, key: string) => (editing?.row === r.id ? editing.long.has(key) : isLong(props.find((p) => p.id === key)!, r.props[key])), [props, editing]);
  const leadBox = useMemo(
    () =>
      leading && {
        heading: leading.name,
        label: (r: Row) => `${leading.name}: ${r.title || t('Untitled')}`,
        checked: (r: Row) => r.props[leading.id] === true,
        onChange: canEdit ? (r: Row, on: boolean) => change(r.id, leading.id, on) : undefined,
      },
    [leading, canEdit, change],
  );
  // Where a row opens is the view's choice, by web/'s rule (peek.ts).
  const openIn = view?.openIn;
  const openRow = (row: string, where?: RowPlace) => {
    const how = where ?? rowOpenAction({}, openIn, rowsInNewTab, !narrow);
    if (how === 'tab' || how === 'new_tab') onOpenInNewTab(row);
    else if (how === 'side' || how === 'center') openPeek(id, { id: row, mode: how });
    else navigate(pagePath(row));
  };
  const onOpen = useCallback(
    (r: Row, e: MouseEvent<HTMLAnchorElement>) => {
      // A new tab or window by the click itself is the browser's.
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const how = rowOpenAction({}, openIn, rowsInNewTab, !narrow);
      if (how === 'navigate') return follow(e);
      e.preventDefault();
      if (how === 'new_tab') onOpenInNewTab(r.id);
      else openPeek(id, { id: r.id, mode: how });
    },
    [id, openIn, rowsInNewTab, narrow, onOpenInNewTab],
  );

  // ---- A row beside or over the table (T023, T024) ----
  // The address says which: a filter that hides the row leaves it open.
  const peek = usePeek();
  const peeked = peek?.id;
  // Under several rows it is drawn several times.
  const peekedAt = useMemo(() => (peeked ? [...new Set([peeked, ...(drawnRows ?? []).filter((r) => r.id === peeked).map(keyOf)])] : undefined), [peeked, drawnRows]);
  // Commenting on a row opens it with its comments.
  const [commenting, setCommenting] = useState<string | null>(null);
  const lastPeeked = useRef(peeked);
  if (peeked) lastPeeked.current = peeked;
  const peekBox = peek && (
    <Peek
      key="peek"
      form={narrow ? 'full' : peek.mode}
      label={t('Page preview')}
      shows={peek.id}
      onClose={closePeek}
      returnTo={() => {
        // Closed because another page opened: the focus is that page's.
        if (location.pathname !== pagePath(id)) return null;
        // The row, or, when a filter took it away, the table.
        const last = CSS.escape(lastPeeked.current ?? '');
        const link = document.querySelector<HTMLElement>(`[data-row="${last}"] a, [data-row$="/${last}"] a`);
        return link?.closest<HTMLElement>('[data-line]') ?? link ?? document.querySelector<HTMLElement>('main table [tabindex="0"], main button');
      }}
    >
      <PageScreen
        key={peek.id}
        id={peek.id}
        me={me}
        commenting={commenting === peek.id}
        onCommenting={() => setCommenting(null)}
        peek={{ onClose: closePeek, onOpenFull: () => navigate(pagePath(peek.id)), wide: !narrow && peek.mode === 'center' }}
        properties={(page, canEditRow, onTitle) =>
          // The table's own properties and names: nothing is asked twice.
          page.parentId === id && schema && <RowProperties page={page} canEdit={canEditRow} schema={schema} names={names} addOption={addOption} database={{ title: name, canEdit, changeSchema }} onTitle={onTitle} />
        }
      />
    </Peek>
  );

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
      const row = await api.addRow(id, view.id, values, after);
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
      else {
        const made = { id: row.id, title: row.title ?? '', icon: row.icon ?? '', props: row.props ?? {}, position: row.position };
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
  /** The view's columns moved: only the ones that move (the first checkbox
   *  leads the rows), the hidden ones keeping their places. */
  const moveColumns = (move: (order: string[]) => string[]) => {
    if (!view) return;
    void changeView(
      view.id,
      (now, all) => {
        const { lead, columns } = tableColumns(now, all);
        const ids = all.map((p) => p.id);
        const shown = orderedColumns(ids, now.colOrder, now.hidden ?? []);
        return { colOrder: storedOrder(ids, now.colOrder, withLead(move(columns.map((p) => p.id)), lead?.id, shown)) };
      },
      true,
    ).catch((err) => refuse(reason(err)));
  };
  const columnAt = (prop: string) => props.findIndex((p) => p.id === prop);
  const arrange = {
    can: (prop: string, by: -1 | 1) => columnAt(prop) >= 0 && !!props[columnAt(prop) + by],
    move: (prop: string, by: -1 | 1) => moveColumns((order) => moveColumn(order, prop, by)),
    hide: (prop: string) => view && void changeView(view.id, (now) => ({ hidden: [...(now.hidden ?? []).filter((x) => x !== prop), prop] }), true).catch((err) => refuse(reason(err))),
  };
  const properties = useProperties({ id, name, schema: schema ?? NONE, names, changeSchema, place: 'heading', maySave, calculations: calculations.choices, arrange, finger: phone, onSay: refuse });
  const { complete } = data;
  const { foot: figures } = calculations;
  // Until every row is here a figure would be a wrong one.
  const footOf = useCallback((of: readonly Row[], groupedBy?: PropDef) => (complete && of.length ? figures(of, groupedBy) : undefined), [complete, figures]);
  const foot = useMemo(() => (rows ? footOf(rows) : undefined), [rows, footOf]);
  const groups = useGroups({
    view: isTable ? view : undefined,
    schema: schema ?? NONE,
    query,
    rows,
    trees,
    names,
    personal,
    phone,
    canEdit,
    maySave,
    foot: footOf,
    addRow: (values) => void addRow(values),
    addOption,
    changeView,
    onSay: refuse,
  });
  groupsNow.current = groups;

  // ---- Moving a row, and its menu ----
  const scope = view && viewScope(view.id);
  const moves = useRowMoves({
    rows: drawnRows,
    groups: groups.table?.groups,
    subProp,
    sorted: !!query?.sort,
    dropSort: () => view && scope && personal.set(scope, withPersonalEdit(view, personal.states[scope], { sort: null })),
    patch: groups.patch,
    change,
    place: data.place,
  });
  const rowMenu = useRowMenu({
    canEdit,
    tree: !!subProp,
    phone,
    narrow,
    props,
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
          const own = at.isConnected ? at.closest('[data-row]') : document.querySelector(`[data-row="${CSS.escape(keyOf(row))}"]`);
          const does = t('Edit {name}', { name: prop.name });
          const control = [...(own?.querySelectorAll<HTMLElement>('button') ?? [])].find((b) => b.getAttribute('aria-label') === does || b.getAttribute('aria-description') === does);
          control?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
          control?.focus();
          control?.click();
        };
        if (!phone || hasValue(prop, row.props[prop.id])) return press();
        // A phone's row leaves an empty value out: it is drawn first.
        const shown = new Set(props.filter((p) => p.id === prop.id || hasValue(p, row.props[p.id])).map((p) => p.id));
        setEditing({ row: row.id, key: prop.id, shown, long: new Set(props.filter((p) => isLong(p, row.props[p.id])).map((p) => p.id)) });
        requestAnimationFrame(press);
      },
      comment: (row) => {
        setCommenting(row.id);
        openPeek(id, { id: row.id, mode: narrow || openIn === 'center_peek' ? 'center' : 'side' });
      },
      addBelow: (row, group) => void (row.under ? addRow(undefined, { under: row.under, behind: row.id }) : addRow(group ? groups.valuesIn(group) : undefined, { after: row.id })),
      addSubItem: (row) => void addRow(undefined, { under: { path: keyOf(row), row } }),
      move: moves.step,
      favorite: (row) => onFavorite(row.id),
      copyFailed: () => refuse(t('The link could not be copied.')),
      duplicate: (row) => void api.duplicatePage(row.id).then(data.reload, (err) => refuse(reason(err))),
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
  const toolbar = isTable && (
    <span className="flex shrink-0 items-center gap-50">
      {filterButtons}
      {groups.button}
      {canEdit && properties.button}
      {canEdit && (
        <Button emphasis="high" tone="primary" size={phone ? 'finger' : 'sm'} icon={<Plus />} disabled={adding} focusableWhenDisabled onClick={() => void addRow()}>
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
    setChosen(next);
    writeViewId(id, next);
    setRenaming(null);
  };
  const viewsUi = useViews({ id, views: views ?? NO_VIEWS, view, schema: schema ?? NONE, lock: config?.viewsLocked ?? null, canEdit, phone, config: { changeView, changeViews, lockViews }, onPick: pickView, onSay: refuse });

  const filtered = !!query?.filters.length;
  const empty = groups.allHidden
    ? t('Every group is hidden. Show one from the Group menu.')
    : filtered
    ? t('No rows match the filters. Change or remove one to see more rows.')
    : !canEdit
      ? t('No rows yet.')
      : schema?.length
        ? t('No rows yet. Press New to add the first one.')
        : t('No rows and no properties yet. Press New to add a row; its text is written on its own page.');
  const headingMenu = {
    label: (column: string) => t('{name}: property actions', { name: (column === LEAD ? leading : props.find((p) => p.id === column))?.name ?? '' }),
    // The checkbox before the names has a heading too, by its place.
    open: (column: string, at: HTMLElement) => properties.menu.open(column === LEAD ? leading!.id : column, at),
  };
  const columnsBy = {
    hint: t('Drag to resize, double-click for the usual width'),
    move: (column: string, gap: number) => moveColumns((order) => moveToGap(order, column, gap)),
    resize: (widths: Readonly<Record<string, number | null>>) => {
      if (!view) return;
      const change = (now: ViewDef) => {
        const colWidths = { ...now.colWidths };
        for (const [key, width] of Object.entries(widths)) {
          const stored = key === NAME ? '__title' : key;
          if (width === null) delete colWidths[stored];
          else colWidths[stored] = width;
        }
        return { colWidths };
      };
      void changeView(view.id, change, true).catch((err) => refuse(reason(err)));
    },
  };
  const body = !view ? null : !isTable ? (
    <p className="m-0 px-400 py-300 text-md text-text-muted">{t('This view opens in a later version of the new frontend. Its settings are kept.')}</p>
  ) : !drawnRows ? (
    !data.failed && (
      <p role="status" className="m-0 px-400 py-300 text-sm text-text-muted">
        {t('Loading…')}
      </p>
    )
  ) : (
    <Table<DrawnRow>
      // Each view its own: a cell in use or a scroll belongs to one of them.
      key={view.id}
      label={`${name}: ${view.name}`}
      nameLabel={t('Name')}
      nameWidth={view.colWidths?.__title}
      columns={columns}
      rows={drawnRows}
      {...groups.table}
      rowKey={keyOf}
      name={rowName}
      cell={cell}
      long={long}
      lead={leadBox}
      onOpen={onOpen}
      menu={rowMenu.menu}
      moveRow={canEdit && !phone ? moves.table : undefined}
      tree={!!subProp}
      arrange={maySave && !phone ? columnsBy : undefined}
      naming={naming}
      foot={foot}
      {...(complete ? calculations.table : undefined)}
      columnMenu={canEdit && !phone ? headingMenu : undefined}
      addColumn={canEdit && !phone ? { label: t('New property'), open: properties.add } : undefined}
      empty={empty}
      stacked={phone}
      keep={peekedAt}
      openRow={peekedAt}
    />
  );

  const heading = titling && onNamed && <LineEditor kind="name" label={t('Title')} value={title} finger={phone} onSave={onNamed} onClose={() => onNamed(null)} />;
  const boxes = (
    <>
      {rowMenu.box}
      {viewsUi.boxes}
      {isTable && calculations.box}
      {canEdit && properties.boxes}
      {groups.boxes}
      {peekBox}
    </>
  );
  if (phone) {
    return (
      <>
        <TopBar lead={lead} title={name} field={heading || undefined} />
        {messages && <div className="sticky top-comments-panel-top z-(--layer-sticky) px-400">{messages}</div>}
        <main className="flex flex-col gap-200 py-200">
          <div className="flex items-center justify-between gap-200 px-400">
            {viewsUi.button}
            {toolbar}
          </div>
          {filterBar}
          {body}
        </main>
        {boxes}
      </>
    );
  }
  return (
    <>
      <main className="flex flex-col gap-300 px-400 py-400">
        <div className="flex items-center gap-200">
          {lead}
          {heading || <h1 className="m-0 min-w-0 truncate font-mono text-xl font-button text-text-default">{name}</h1>}
        </div>
        {messages && <div className="sticky top-0 z-(--layer-sticky)">{messages}</div>}
        {views && view && (
          <Tabs label={t('Views')} items={views.map((v) => ({ value: v.id, label: v.name }))} value={view.id} onValueChange={pickView} {...viewsUi.tabs} end={toolbar}>
            <div className="flex flex-col gap-100">
              {filterBar}
              {body}
            </div>
          </Tabs>
        )}
      </main>
      {boxes}
    </>
  );
}

const NONE: PropDef[] = [];
const NO_VIEWS: ViewDef[] = [];
const NO_FOLDS: ReadonlySet<string> = new Set();
