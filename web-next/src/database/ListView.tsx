import { useCallback, useMemo, type MouseEvent, type MutableRefObject } from 'react';
import type { PropDef, ViewDef } from '../../../web/src/types';
import type { Row } from '../api';
import { t } from '../i18n';
import { pagePath } from '../router';
import { SymbolGlyph } from '../ui/SymbolGlyph';
import { Table, type RowNaming, type TableColumn, type TableProps } from '../ui/Table';
import { tagsOf } from './cardContent';
import { EditableValue, isEditable } from './EditableValue';
import { keyOf, type DrawnRow } from './rowOrder';
import type { Config } from './useDatabase';
import type { Groups } from './useGroups';
import type { LoadedNames } from './useNames';

// A view as a list (spec 036, T024): its own chunk. The table without its
// headings (ui/Table, `quiet`): each row its name, its tags and the first
// three properties that show, led by the first checkbox, as in web/. On a
// phone a row stays one line and the list scrolls sideways (#906).

export type ListViewProps = {
  /** The database's name. */
  name: string;
  view: ViewDef;
  /** The checkbox before the names, and the properties behind them. */
  leading: PropDef | undefined;
  props: PropDef[];
  names: LoadedNames;
  rows: readonly DrawnRow[];
  groups: Groups;
  /** The groups a document draws, where it draws not all. */
  shownGroups: NonNullable<Groups['table']>['groups'];
  /** Some row of the view has tags, drawn or not. */
  tagged: boolean;
  phone: boolean;
  /** In a document. */
  flush: boolean;
  canEdit: boolean;
  groupsNow: MutableRefObject<Groups | null>;
  change: (row: string, prop: string, value: unknown) => void;
  amend: (row: string, prop: string, next: (current: unknown) => unknown) => void;
  addOption: Config['addOption'];
  onSay: (text: string) => void;
  onOpen: (row: Row, e: MouseEvent<HTMLAnchorElement>) => void;
  menu: TableProps<DrawnRow>['menu'];
  moveRow: TableProps<DrawnRow>['moveRow'];
  naming: RowNaming | undefined;
  empty: string;
  /** The row that is open beside or over it, by its keys. */
  peeked: readonly string[] | undefined;
};

/** The tags' column: no property's id has a space in it. */
const TAGS = ' tags';
// The same in every row, so the values stand under each other.
const WIDTHS: Partial<Record<PropDef['type'], number>> = { number: 96, date: 120 };

export default function ListView({ name, view, leading, props, names, rows, groups, shownGroups, tagged, phone, flush, canEdit, groupsNow, change, amend, addOption, onSay, onOpen, menu, moveRow, naming, empty, peeked }: ListViewProps) {
  const columns = useMemo<TableColumn[]>(
    () => [...(tagged ? [{ key: TAGS, label: t('Tags') }] : []), ...props.map((p): TableColumn => ({ key: p.id, label: p.name, width: WIDTHS[p.type], align: p.type === 'number' ? 'end' : 'start' }))],
    [props, tagged],
  );
  const cell = useCallback(
    (row: Row, key: string) => {
      if (key === TAGS) return tagsOf(row).map((tag) => <span key={tag.key} className="flex min-w-0 pr-100">{tag.value}</span>);
      const prop = props.find((p) => p.id === key);
      if (!prop) return null;
      return (
        <EditableValue
          place={`${row.id} ${key}`}
          prop={prop}
          value={row.props[key]}
          names={names}
          onChange={canEdit && isEditable(prop) ? (next) => change(row.id, key, next) : undefined}
          onAmend={(next) => amend(row.id, key, next)}
          onNewOption={addOption}
          onError={onSay}
          line
          finger={phone}
          align={prop.type === 'number' ? 'end' : 'start'}
          onEditing={(open) => groupsNow.current?.onEditing(row, key, open)}
        />
      );
    },
    [props, names, canEdit, change, amend, addOption, onSay, phone, groupsNow],
  );
  const lead = useMemo(
    () =>
      leading && {
        heading: leading.name,
        label: (r: Row) => `${leading.name}: ${r.title || t('Untitled')}`,
        checked: (r: Row) => r.props[leading.id] === true,
        onChange: canEdit ? (r: Row, on: boolean) => change(r.id, leading.id, on) : undefined,
      },
    [leading, canEdit, change],
  );
  return (
    <Table<DrawnRow>
      // Each view its own: a cell in use or a scroll belongs to one of them.
      key={view.id}
      quiet
      label={`${name}: ${view.name}`}
      nameLabel={t('Name')}
      columns={columns}
      rows={rows}
      {...groups.table}
      {...(shownGroups && { groups: shownGroups })}
      rowKey={keyOf}
      name={rowName}
      cell={cell}
      lead={lead}
      onOpen={onOpen}
      menu={menu}
      moveRow={moveRow}
      naming={naming}
      empty={empty}
      finger={phone}
      flush={flush}
      keep={peeked}
      openRow={peeked}
    />
  );
}

const rowName = (r: DrawnRow) => ({ title: r.title || t('Untitled'), href: pagePath(r.id), icon: r.icon ? <SymbolGlyph value={r.icon} /> : undefined });
