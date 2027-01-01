import { useMemo, useRef, type ReactNode } from 'react';
import type { PeekMode } from '../../../web/src/peek';
import type { PropDef } from '../../../web/src/types';
import { ROW_ACTIONS, rowMenu, type RowAction } from '../actions/row';
import type { DrawnKind } from '../actions/view';
import { chordLabel } from '../editor/chord';
import { MenuIcon, type MenuFunction } from '../editor/menuIcons';
import { t } from '../i18n';
import { pagePath } from '../router';
import { Menu, MenuItem, MenuSeparator, MenuSubmenu } from '../ui/Menu';
import type { TableProps } from '../ui/Table';
import { isEditable } from './EditableValue';
import { TypeIcon } from './propertyTypes';
import type { DrawnRow } from './rowOrder';
import { useMenu } from './useMenu';

// A row's menu (spec 035, T047), drawn from actions/row.ts: the ⋯, a right
// click and Shift+F10. What each does is the screen's (DatabaseScreen.tsx);
// here is what is offered, in which words, and where the focus goes.

export type RowPlace = 'full' | PeekMode | 'tab';

export type RowMenuOptions = {
  canEdit: boolean;
  /** What draws the rows. */
  kind: DrawnKind;
  /** A board's columns that a card is not in. */
  columns: (row: DrawnRow) => { key: string; name: string }[];
  /** Its lanes that a card is not in; none where a drop could not set one. */
  lanes: (row: DrawnRow) => { key: string; name: string }[];
  /** Its bars have an end. */
  ends: boolean;
  /** The view draws sub-items. */
  tree: boolean;
  phone: boolean;
  /** Too narrow for a row beside the table. */
  narrow: boolean;
  /** The properties drawn, in order. */
  props: readonly PropDef[];
  favorites: readonly string[];
  /** Its row stands in `group` ('' without groups). */
  canMove: (row: DrawnRow, group: string, by: -1 | 1) => boolean;
  /** `at`: the row's place in the table, for the focus. */
  do: {
    open: (row: DrawnRow, where?: RowPlace) => void;
    rename: (row: DrawnRow) => void;
    edit: (row: DrawnRow, prop: PropDef, at: HTMLElement) => void;
    comment: (row: DrawnRow) => void;
    addBelow: (row: DrawnRow, group: string) => void;
    addSubItem: (row: DrawnRow) => void;
    move: (row: DrawnRow, group: string, by: -1 | 1) => void;
    moveToColumn: (row: DrawnRow, column: string) => void;
    /** `from`: the lane of the card the menu was opened on. */
    moveToLane: (row: DrawnRow, from: string, lane: string) => void;
    /** Asks for the day. */
    moveToDate: (row: DrawnRow, at: HTMLElement) => void;
    /** For both. */
    changeEnds: (row: DrawnRow, at: HTMLElement) => void;
    favorite: (row: DrawnRow) => void;
    /** The browser would not take the link. */
    copyFailed: () => void;
    duplicate: (row: DrawnRow) => void;
    /** How it is shared to the web. */
    share: (row: DrawnRow, at: HTMLElement) => void;
    history: (row: DrawnRow, at: HTMLElement) => void;
    trash: (row: DrawnRow, at: HTMLElement) => void;
  };
};

export function useRowMenu(options: RowMenuOptions): { menu: TableProps<DrawnRow>['menu']; box: ReactNode } {
  const { canEdit, kind, columns, lanes, ends, tree, phone, narrow, props, favorites, canMove, do: act } = options;
  const target = useMenu<{ row: DrawnRow; at: HTMLElement }>();
  const show = useRef(target.show);
  show.current = target.show;
  // The same object on each draw, or every block of rows is drawn anew.
  const menu = useMemo(
    () => ({
      label: (r: DrawnRow) => `${t('Row actions')}: ${r.title || t('Untitled')}`,
      open: (row: DrawnRow, at: HTMLElement) => show.current({ row, at }, at),
    }),
    [],
  );

  const items = (row: DrawnRow, at: HTMLElement) => {
    const group = at.closest<HTMLElement>('[data-in]')?.dataset.in ?? '';
    const run: Partial<Record<RowAction['id'], () => void>> = {
      open: () => target.close(() => act.open(row)),
      rename: () => target.close(() => act.rename(row)),
      comment: () => target.close(() => act.comment(row)),
      addRowBelow: () => target.close(() => act.addBelow(row, group)),
      addSubItem: () => target.close(() => act.addSubItem(row)),
      moveToDate: () => target.close(() => act.moveToDate(row, at)),
      changeEnds: () => target.close(() => act.changeEnds(row, at)),
      favorite: () => {
        target.close();
        act.favorite(row);
      },
      copyLink: () => {
        target.close();
        // No clipboard on a plain http address (a LAN instance): say so.
        if (!navigator.clipboard) act.copyFailed();
        else navigator.clipboard.writeText(`${location.origin}${pagePath(row.id)}`).catch(act.copyFailed);
      },
      duplicate: () => {
        target.close();
        act.duplicate(row);
      },
      share: () => target.close(() => act.share(row, at)),
      history: () => target.close(() => act.history(row, at)),
      moveToTrash: () => target.close(() => act.trash(row, at)),
    };
    const label = (a: RowAction) => (a.id === 'favorite' && favorites.includes(row.id) ? t('Remove from favourites') : LABELS[a.id]());
    const choices: Partial<Record<RowAction['id'], () => ReactNode[]>> = {
      openIn: () =>
        PLACES.filter((p) => p.where !== 'side' || !narrow).map((p) => (
          <MenuItem key={p.where} icon={<MenuIcon fn={p.fn} />} label={p.label()} onClick={() => target.close(() => act.open(row, p.where))} />
        )),
      editProperty: () =>
        // A checkbox is ticked here; the others open their editor.
        props.filter(isEditable).map((p) => <MenuItem key={p.id} icon={<TypeIcon type={p.type} />} label={p.name} {...(p.type === 'checkbox' ? { checked: row.props[p.id] === true, multiple: true } : {})} onClick={() => target.close(() => act.edit(row, p, at))} />),
      move: () =>
        ([-1, 1] as const).map((by) => (
          <MenuItem
            key={by}
            icon={<MenuIcon fn={by < 0 ? 'moveUp' : 'moveDown'} />}
            label={by < 0 ? t('Move up') : t('Move down')}
            hint={by < 0 ? chordLabel('mod+shift+ArrowUp') : chordLabel('mod+shift+ArrowDown')}
            disabled={!canMove(row, group, by)}
            onClick={() => {
              target.close();
              act.move(row, group, by);
            }}
          />
        )),
      moveToColumn: () => columns(row).map((c) => <MenuItem key={c.key} icon={null} label={c.name} onClick={() => target.close(() => act.moveToColumn(row, c.key))} />),
      moveToLane: () => lanes(row).map((l) => <MenuItem key={l.key} icon={null} label={l.name} onClick={() => target.close(() => act.moveToLane(row, group, l.key))} />),
    };
    return rowMenu(canEdit, tree, kind).map((section, i) => [
      i > 0 && <MenuSeparator key={`line ${i}`} />,
      ...section.filter((a) => ends || a.id !== 'changeEnds').map((a) => {
        const list = choices[a.id]?.();
        if (!list) return <MenuItem key={a.id} icon={<MenuIcon fn={a.fn} />} label={label(a)} danger={a.id === 'moveToTrash'} onClick={run[a.id]!} />;
        // Nothing to choose from (no property yet): not shown dead.
        return list.length ? (
          <MenuSubmenu key={a.id} id={a.id} icon={<MenuIcon fn={a.fn} />} label={label(a)} long={a.id === 'editProperty' || a.id === 'moveToColumn' || a.id === 'moveToLane'}>
            {list}
          </MenuSubmenu>
        ) : null;
      }),
    ]);
  };

  const box = (
    <Menu {...target.menu} sheet={phone} label={t('Row actions')} title={target.for ? target.for.row.title || t('Untitled') : undefined} backLabel={t('Back')}>
      {target.for && items(target.for.row, target.for.at)}
    </Menu>
  );
  return { menu, box };
}

const PLACES: { where: RowPlace; fn: MenuFunction; label: () => string }[] = [
  { where: 'full', fn: 'openInFullPage', label: () => t('Full page') },
  { where: 'side', fn: 'openInSidePeek', label: () => t('Side peek') },
  { where: 'center', fn: 'openInCenterPeek', label: () => t('Center peek') },
  { where: 'tab', fn: 'openInNewTab', label: () => t('New tab') },
];

const LABELS: Record<(typeof ROW_ACTIONS)[number]['id'], () => string> = {
  open: () => t('Open'),
  openIn: () => t('Open in'),
  rename: () => t('Rename'),
  editProperty: () => t('Edit property'),
  comment: () => t('Comment'),
  addRowBelow: () => t('Add row below'),
  addSubItem: () => t('Add sub-item'),
  move: () => t('Move'),
  moveToColumn: () => t('Move to'),
  moveToLane: () => t('Move to lane'),
  moveToDate: () => t('Move to a date'),
  changeEnds: () => t('Change start and end'),
  favorite: () => t('Add to favourites'),
  copyLink: () => t('Copy link'),
  duplicate: () => t('Duplicate'),
  share: () => t('Share to web (read-only link)'),
  history: () => t('Version history'),
  moveToTrash: () => t('Move to trash'),
};
