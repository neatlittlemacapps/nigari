import { useCallback, useMemo, type Dispatch, type MouseEvent, type MutableRefObject, type SetStateAction } from 'react';
import { moveToGap } from '../../../web/src/columnOrder';
import type { PropDef, ViewDef } from '../../../web/src/types';
import type { Row } from '../api';
import { t } from '../i18n';
import { pagePath } from '../router';
import { SymbolGlyph } from '../ui/SymbolGlyph';
import { LEAD, NAME, Table, type RowNaming, type TableColumn, type TableFoot, type TableProps } from '../ui/Table';
import { EditableValue, isEditable } from './EditableValue';
import { keyOf, type DrawnRow } from './rowOrder';
import type { Calculations } from './useCalculations';
import type { Config } from './useDatabase';
import type { Groups } from './useGroups';
import type { LoadedNames } from './useNames';
import type { Properties } from './useProperties';
import { hasValue, isLong } from './Value';

// A view as a table (spec 035; its own chunk since spec 036, T011): what the
// table is given of all that useDatabaseTable.tsx knows. What a view does
// whatever draws it stays there.

/** A phone's row whose value is being edited: what it showed and which of it
 *  wide, as it stood when the editor opened. */
export type Editing = { row: string; key: string; shown: Set<string>; long: Set<string> };

export type TableViewProps = {
  /** The database's name. */
  name: string;
  view: ViewDef;
  /** The checkbox before the names, and the columns. */
  leading: PropDef | undefined;
  props: PropDef[];
  names: LoadedNames;
  rows: readonly DrawnRow[];
  groups: Groups;
  /** The groups a document draws, where it draws not all. */
  shownGroups: NonNullable<Groups['table']>['groups'];
  /** The view draws sub-items. */
  tree: boolean;
  phone: boolean;
  /** In a document. */
  flush: boolean;
  canEdit: boolean;
  maySave: boolean;
  maySchema: boolean;
  editing: Editing | null;
  setEditing: Dispatch<SetStateAction<Editing | null>>;
  groupsNow: MutableRefObject<Groups | null>;
  change: (row: string, prop: string, value: unknown) => void;
  amend: (row: string, prop: string, next: (current: unknown) => unknown) => void;
  addOption: Config['addOption'];
  onSay: (text: string) => void;
  fold: (viewId: string, path: string, on: boolean) => void;
  onOpen: (row: Row, e: MouseEvent<HTMLAnchorElement>) => void;
  menu: TableProps<DrawnRow>['menu'];
  moveRow: TableProps<DrawnRow>['moveRow'];
  naming: RowNaming | undefined;
  foot: TableFoot | undefined;
  /** Not until every row is here. */
  calculate: Calculations['table'] | undefined;
  properties: Properties;
  moveColumns: (move: (order: string[]) => string[]) => void;
  save: (change: (now: ViewDef) => Partial<ViewDef>) => void;
  empty: string;
  /** The row that is open beside or over it, by its keys. */
  peeked: readonly string[] | undefined;
};

export default function TableView({ name, view, leading, props, names, rows, groups, shownGroups, tree, phone, flush, canEdit, maySave, maySchema, editing, setEditing, groupsNow, change, amend, addOption, onSay, fold, onOpen, menu, moveRow, naming, foot, calculate, properties, moveColumns, save, empty, peeked }: TableViewProps) {
  const columns = useMemo<TableColumn[]>(
    () => props.map((p) => ({ key: p.id, label: p.name, width: view.colWidths?.[p.id], align: p.type === 'number' ? 'end' : 'start' })),
    [props, view],
  );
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
          onAmend={(next) => amend(row.id, key, next)}
          onNewOption={addOption}
          onError={onSay}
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
    [props, phone, editing, setEditing, names, canEdit, change, amend, addOption, onSay, groupsNow],
  );
  const viewId = view.id;
  const rowName = useCallback(
    (r: DrawnRow) => ({
      title: r.title || t('Untitled'),
      href: pagePath(r.id),
      icon: r.icon ? <SymbolGlyph value={r.icon} /> : undefined,
      depth: r.depth,
      partOf: r.under && t('Part of {name}', { name: r.under.row.title || t('Untitled') }),
      fold: r.kids && !phone ? { open: r.kids === 'open', label: t('Sub-items of {name}', { name: r.title || t('Untitled') }), toggle: () => fold(viewId, keyOf(r), r.kids === 'open') } : undefined,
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
  const headingMenu = {
    label: (column: string) => t('{name}: property actions', { name: (column === LEAD ? leading : props.find((p) => p.id === column))?.name ?? '' }),
    // The checkbox before the names has a heading too, by its place.
    open: (column: string, at: HTMLElement) => properties.menu.open(column === LEAD ? leading!.id : column, at),
  };
  const columnsBy = {
    hint: t('Drag to resize, double-click for the usual width'),
    move: (column: string, gap: number) => moveColumns((order) => moveToGap(order, column, gap)),
    resize: (widths: Readonly<Record<string, number | null>>) =>
      save((now) => {
        const colWidths = { ...now.colWidths };
        for (const [key, width] of Object.entries(widths)) {
          const stored = key === NAME ? '__title' : key;
          if (width === null) delete colWidths[stored];
          else colWidths[stored] = width;
        }
        return { colWidths };
      }),
  };
  return (
    <Table<DrawnRow>
      // Each view its own: a cell in use or a scroll belongs to one of them.
      key={view.id}
      label={`${name}: ${view.name}`}
      nameLabel={t('Name')}
      nameWidth={view.colWidths?.__title}
      columns={columns}
      rows={rows}
      {...groups.table}
      {...(shownGroups && { groups: shownGroups })}
      rowKey={keyOf}
      name={rowName}
      cell={cell}
      long={long}
      lead={leadBox}
      onOpen={onOpen}
      menu={menu}
      moveRow={moveRow}
      tree={tree}
      arrange={maySave && !phone ? columnsBy : undefined}
      naming={naming}
      foot={foot}
      {...calculate}
      columnMenu={maySchema && !phone ? headingMenu : undefined}
      addColumn={maySchema && !phone ? { label: t('New property'), open: properties.add } : undefined}
      empty={empty}
      stacked={phone}
      flush={flush}
      keep={peeked}
      openRow={peeked}
    />
  );
}
