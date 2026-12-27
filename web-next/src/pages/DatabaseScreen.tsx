import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { readViewId, setUiAccount, writeViewId } from '../../../web/src/pageUiState';
import { rowOpenAction } from '../../../web/src/peek';
import type { PropDef } from '../../../web/src/types';
import { viewScope } from '../../../web/src/viewState';
import { ROW_ACTIONS, rowMenu } from '../actions/row';
import { api, type Me, type Row } from '../api';
import { EditableValue, isEditable } from '../database/EditableValue';
import { amend, reason, TITLE } from '../database/unsent';
import { RowProperties } from '../database/RowProperties';
import { useCalculations } from '../database/useCalculations';
import { useConfig, useRows } from '../database/useDatabase';
import { useFilterBar } from '../database/useFilterBar';
import { useGroups, type Groups } from '../database/useGroups';
import { useMenu } from '../database/useMenu';
import { useNames } from '../database/useNames';
import { useProperties } from '../database/useProperties';
import { usePersonal } from '../database/usePersonal';
import { hasValue, isLong } from '../database/Value';
import { inOrder, tableColumns, viewQuery } from '../database/viewQuery';
import { MenuIcon } from '../editor/menuIcons';
import { t } from '../i18n';
import { closePeek, follow, navigate, openPeek, pagePath, useNarrow, usePeek, usePhone } from '../router';
import { LineEditor } from '../ui/ValueEditor';
import { TopBar } from '../shell/TopBar';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Menu, MenuItem } from '../ui/Menu';
import { Peek } from '../ui/Peek';
import { SymbolGlyph } from '../ui/SymbolGlyph';
import { LEAD, Table, type RowNaming, type TableColumn } from '../ui/Table';
import { Tabs } from '../ui/Tabs';
import { PageScreen } from './PageScreen';

// A database's own screen (spec 035, slice 3, T012, T016, T017): its views,
// and the open one as a table whose values are edited in place. Its own
// chunk (Shell.tsx): reading a document never loads it (SC-006).
//
// The view is drawn as this person sees it: their own filters and sort laid
// over the shared ones, changed in the filter bar (useFilterBar.tsx), in its
// groups (useGroups.tsx) with their figures (useCalculations.tsx). Changing
// views comes in later slices; until then sub-items are drawn flat. Other
// types of view say that they come later, and nothing of theirs is changed
// (FR-014).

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
  /** Just made, with no row in the tree to type its name in: the heading is
   *  the field. `onNamed`: what was typed, or null when it was left. */
  naming?: boolean;
  onNamed?: (title: string | null) => void;
};

type Said = { text: string; open?: string };

export default function DatabaseScreen({ id, title, me, rowsInNewTab, canEdit, lead, onOpenInNewTab, naming: titling, onNamed }: DatabaseScreenProps) {
  const phone = usePhone();
  const narrow = useNarrow();
  const [said, setSaid] = useState<Said | null>(null);
  const refuse = useCallback((text: string) => setSaid({ text }), []);
  const { config, personal: loaded, failed, reload: reloadConfig, addOption, changeSchema, changeView } = useConfig(id);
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
            if (open) setEditing({ row: row.id, key, shown: ids((p) => hasValue(p, row.props[p.id])), long: ids((p) => isLong(p, row.props[p.id])) });
            else setEditing((cur) => (cur?.row === row.id && cur.key === key ? null : cur));
          }}
        />
      );
    },
    [props, phone, editing, names, canEdit, change, amendValue, addOption, refuse],
  );
  const rowName = useCallback((r: Row) => ({ title: r.title || t('Untitled'), href: pagePath(r.id), icon: r.icon ? <SymbolGlyph value={r.icon} /> : undefined }), []);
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
  const keep = useMemo(() => (peeked ? [peeked] : undefined), [peeked]);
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
        const link = document.querySelector<HTMLElement>(`[data-row="${CSS.escape(lastPeeked.current ?? '')}"] a`);
        return link?.closest<HTMLElement>('[data-line]') ?? link ?? document.querySelector<HTMLElement>('main [role="grid"] [tabindex="0"], main button');
      }}
    >
      <PageScreen
        key={peek.id}
        id={peek.id}
        me={me}
        peek={{ onClose: closePeek, onOpenFull: () => navigate(pagePath(peek.id)), wide: !narrow && peek.mode === 'center' }}
        properties={(page, canEditRow, onTitle) =>
          // The table's own properties and names: nothing is asked twice.
          page.parentId === id && schema && <RowProperties page={page} canEdit={canEditRow} schema={schema} names={names} addOption={addOption} database={{ title: name, canEdit, changeSchema }} onTitle={onTitle} />
        }
      />
    </Peek>
  );

  // ---- The row's menu, its name as a field, and new rows ----
  const rowMenuFor = useMenu<Row>();
  const showRowMenu = useRef(rowMenuFor.show);
  showRowMenu.current = rowMenuFor.show;
  // The same object on each draw, or every block of rows is drawn anew.
  const menu = useMemo(
    () => ({
      label: (r: Row) => `${t('Row actions')}: ${r.title || t('Untitled')}`,
      open: (row: Row, at: HTMLElement) => showRowMenu.current(row, at),
    }),
    [],
  );
  const [renaming, setRenaming] = useState<string | null>(null);
  const renamed = rows?.find((r) => r.id === renaming);
  const naming = useMemo<RowNaming | undefined>(
    () =>
      renamed && {
        row: renamed.id,
        label: t('Name'),
        value: renamed.title,
        onSave: (next) => set(renamed.id, TITLE, next),
        onClose: () => setRenaming((cur) => (cur === renamed.id ? null : cur)),
      },
    [renamed, set],
  );
  const [adding, setAdding] = useState(false);
  const current = useRef(data.key);
  current.current = data.key;
  /** `props`: the values of the group it is made in. */
  const addRow = async (props?: Record<string, unknown>) => {
    if (!view || adding) return;
    setAdding(true);
    setSaid(null);
    const to = data.key;
    try {
      // The server gives the row what the view's filters ask for (FR-009),
      // as this person has them: a change still on its way goes first.
      await personal.flush();
      const row = await api.addRow(id, view.id, props);
      if (row.matchesView === false) setSaid({ text: t("The new row doesn't match this view's filters, so it isn't shown here."), open: row.id });
      else {
        const made = { id: row.id, title: row.title ?? '', icon: row.icon ?? '', props: row.props ?? {} };
        data.add(made, to);
        // Another view may be open by now, where the row need not belong.
        if (current.current !== to) return setAdding(false);
        if (groupsNow.current?.reveal(made) === false) setSaid({ text: t("The new row is in a hidden group, so it isn't shown here."), open: row.id });
        else setRenaming(row.id);
      }
    } catch (err) {
      refuse(reason(err));
    }
    setAdding(false);
  };

  // ---- Figures and groups ----
  const calculations = useCalculations({ view, lead: leading, columns: props, phone, maySave, changeView, onSay: refuse });
  const properties = useProperties({ id, name, schema: schema ?? NONE, names, changeSchema, place: 'heading', maySave, calculations: calculations.choices, finger: phone, onSay: refuse });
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
          <Alert>{said.text}</Alert>
          {said.open && (
            <Button size={phone ? 'finger' : 'sm'} onClick={() => navigate(pagePath(said.open!))}>
              {t('Open')}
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
  const body = !view ? null : !isTable ? (
    <p className="m-0 px-400 py-300 text-md text-text-muted">{t('This view opens in a later version of the new frontend. Its settings are kept.')}</p>
  ) : !rows ? (
    !data.failed && (
      <p role="status" className="m-0 px-400 py-300 text-sm text-text-muted">
        {t('Loading…')}
      </p>
    )
  ) : (
    <Table<Row>
      // Each view its own: a cell in use or a scroll belongs to one of them.
      key={view.id}
      label={`${name}: ${view.name}`}
      nameLabel={t('Name')}
      nameWidth={view.colWidths?.__title}
      columns={columns}
      rows={rows}
      {...groups.table}
      rowKey={rowKey}
      name={rowName}
      cell={cell}
      long={long}
      lead={leadBox}
      onOpen={onOpen}
      menu={menu}
      naming={naming}
      foot={foot}
      {...(complete ? calculations.table : undefined)}
      columnMenu={canEdit && !phone ? headingMenu : undefined}
      addColumn={canEdit && !phone ? { label: t('New property'), open: properties.add } : undefined}
      empty={empty}
      stacked={phone}
      keep={keep}
      openRow={peeked}
    />
  );

  const rowMenuBox = (
    <Menu
      {...rowMenuFor.menu}
      sheet={phone}
      label={t('Row actions')}
      title={rowMenuFor.for ? rowMenuFor.for.title || t('Untitled') : undefined}
      backLabel={t('Back')}
    >
      {rowMenu(canEdit).map((a) => (
        <MenuItem
          key={a.id}
          icon={<MenuIcon fn={a.fn} />}
          label={ROW_LABELS[a.id]()}
          onClick={() => {
            const row = rowMenuFor.for!.id;
            rowMenuFor.close(a.id === 'rename' ? () => setRenaming(row) : () => onOpenInNewTab(row));
          }}
        />
      ))}
    </Menu>
  );

  const heading = titling && onNamed && <LineEditor kind="name" label={t('Title')} value={title} finger={phone} onSave={onNamed} onClose={() => onNamed(null)} />;
  const boxes = (
    <>
      {rowMenuBox}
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
            {views && view && <ViewButton views={views} view={view} onPick={pickView} />}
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
          <Tabs label={t('Views')} items={views.map((v) => ({ value: v.id, label: v.name }))} value={view.id} onValueChange={pickView} end={toolbar}>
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
const rowKey = (r: Row) => r.id;
const ROW_LABELS: Record<(typeof ROW_ACTIONS)[number]['id'], () => string> = {
  openInNewTab: () => t('Open in new tab'),
  rename: () => t('Rename'),
};

/** The views on a phone: one button with the open one's name, and a sheet. */
function ViewButton({ views, view, onPick }: { views: { id: string; name: string }[]; view: { id: string; name: string }; onPick: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Button ref={button} size="finger" aria-haspopup="menu" aria-expanded={open} aria-label={t('View: {name}', { name: view.name })} onClick={() => setOpen(true)}>
        {view.name}
      </Button>
      <Menu open={open} sheet label={t('Views')} title={t('Views')} backLabel={t('Back')} anchor={() => null} onClose={() => setOpen(false)} onClosed={() => button.current?.focus()}>
        {views.map((v) => (
          <MenuItem
            key={v.id}
            icon={null}
            label={v.name}
            checked={v.id === view.id}
            onClick={() => {
              setOpen(false);
              onPick(v.id);
            }}
          />
        ))}
      </Menu>
    </>
  );
}
