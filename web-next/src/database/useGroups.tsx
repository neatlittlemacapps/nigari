import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { subGroupProps } from '../../../web/src/quickFilters';
import { FORGET_GROUPS, GROUP_ORDER_TYPES, groupAcceptsDrops, groupDropPatch, groupRows, NO_VALUE, ROW_GROUP_TYPES, type GroupProp, type GroupSettings } from '../../../web/src/rowGroups';
import { STATUS_GROUPS } from '../../../web/src/statusPick';
import { guessStatusGroup } from '../../../web/src/statusRules';
import { isOptionType, type PropDef, type StatusGroup, type ViewDef } from '../../../web/src/types';
import { withFoldedGroups, withFoldedLane } from '../../../web/src/viewState';
import { COLUMN_ACTIONS, groupMenu, type ColumnAction, type GroupAction } from '../actions/group';
import type { Row } from '../api';
import { MenuIcon } from '../editor/menuIcons';
import { formatNumber } from '../format';
import { plural, t } from '../i18n';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Menu, MenuItem, MenuSeparator, MenuSubmenu } from '../ui/Menu';
import type { BoardProps } from '../ui/Board';
import { PanelSection, PanelStep } from '../ui/PanelParts';
import { SortList } from '../ui/SortList';
import type { TableFoot, TableGroup, TableProps } from '../ui/Table';
import { ChoiceEditor, EditorPanel } from '../ui/ValueEditor';
import { groupName } from './EditableValue';
import { BOARD_TYPES, columnsIn, columnsMoved, laneKeys, lanesIn, withStored, type Columns } from './board';
import { withAsked } from './filters';
import { groupLabel, numberKeys } from './groupLabel';
import { selectLabels, sortLabels } from './PropertySettings';
import type { Config } from './useDatabase';
import { reason } from './unsent';
import type { DrawnRow } from './rowOrder';
import { useMenu } from './useMenu';
import type { LoadedNames } from './useNames';
import type { Personal } from './usePersonal';
import type { ViewQuery } from './viewQuery';

// A table's groups (spec 035, slice 6: T032, T034, T035), on web/'s rules
// (rowGroups.ts) and the same stored settings: what the view is grouped by and
// how is everyone's, which groups are folded is the person's own. The toolbar's
// Group button, each header's menu and + New, and + New group at the end.
//
// And a board's (spec 036, T019 to T021; mockup E2 and E3): its Group button
// opens one panel with what the columns and the lanes come from and the list
// of columns, in the view's own order, each shown or hidden. A table has that
// same list, from its menu.

export type GroupsOptions = {
  view: ViewDef | undefined;
  /** What a board makes its columns from; it has no groups of a table's kind. */
  boardBy: PropDef | undefined;
  /** Its columns, once they are known, and what its lanes come from. */
  columns: Columns | null;
  lane: PropDef | undefined;
  /** Under what this person's own changes to the view are kept. */
  scope: string;
  schema: PropDef[];
  query: ViewQuery | null;
  /** In the view's order; null until they are here. */
  rows: readonly Row[] | null;
  /** Each row with the rows under it, when the view draws sub-items: a group
   *  holds whole trees, by the value of the row at the top (as web/). */
  trees: readonly Tree[] | null;
  names: LoadedNames;
  personal: Personal;
  phone: boolean;
  canEdit: boolean;
  /** May change the view for everyone: writes here, and it is not locked. */
  maySave: boolean;
  /** May change the database's properties: + New group adds an option. */
  mayChange: boolean;
  /** Asked before + New group opens, where that is due (a document). */
  askFirst?: () => Promise<boolean>;
  /** The figures under a group's rows. */
  foot: (rows: readonly DrawnRow[], groupedBy: PropDef) => TableFoot | undefined;
  addRow: (props: Record<string, unknown>) => void;
  addOption: Config['addOption'];
  changeView: Config['changeView'];
  onSay: (text: string) => void;
};

/** A row at the top with those under it: as drawn, and with nothing folded,
 *  which is what a figure is about. */
export type Tree = { drawn: readonly DrawnRow[]; whole: readonly DrawnRow[] };

export type Groups = {
  /** The toolbar's button; null when there is nothing it could do. */
  button: ReactNode;
  /** Its menus and panels, wherever the screen draws such. */
  boxes: ReactNode;
  /** What the table is given; undefined while the view is not grouped. */
  table?: Pick<TableProps<DrawnRow>, 'groups' | 'onToggleGroup' | 'addToGroup' | 'groupMenu' | 'newGroup'>;
  /** What a board is given: only for who may change the view. */
  board?: Pick<BoardProps<Row>, 'columnMenu' | 'moveColumn'> & { showHidden: () => void };
  /** Folds or unfolds a lane, for this person. */
  foldLane: (lane: string, on: boolean) => void;
  /** There are rows, and every group they are in is hidden. */
  allHidden: boolean;
  /** An empty group this person just added. */
  isNew: (key: string) => boolean;
  /** A value's editor opened or closed: until it closes, its row stays in the
   *  groups it was in, and the editor with it. */
  onEditing: (row: Row, prop: string, open: boolean) => void;
  /** Unfolds the group a new row is in; false when that one is hidden. */
  reveal: (row: Row) => boolean;
  /** What a new row is given to stand in the group; none where that cannot be
   *  written. */
  valuesIn: (key: string) => Record<string, unknown> | undefined;
  /** The values that put a row of the group `from` into `to`; null where that
   *  cannot be written. */
  patch: (row: Row, from: string, to: string) => Record<string, unknown> | null;
};

const NO_KEYS: readonly string[] = [];
/** As many as the server keeps in an order (server/viewgrouporder.go). A
 *  relation may have more groups than that; the rest keep their own order. */
const MOST = 500;

export function useGroups({ view, boardBy, columns, lane, scope, schema, query, rows, trees, names, personal, phone, canEdit, maySave, mayChange, askFirst, foot, addRow, addOption, changeView, onSay }: GroupsOptions): Groups {
  const board = view?.type === 'board';
  // A gallery is one run of cards, as in web/, and a calendar's and a
  // timeline's rows stand by their dates; the groups are kept for when it is a
  // table or a list again. A chart's groups are what it draws, and its own
  // settings are where they are chosen.
  const flat = view?.type === 'gallery' || view?.type === 'calendar' || view?.type === 'timeline' || view?.type === 'chart';
  const prop = view?.grouped && !board && !flat ? schema.find((p) => p.id === view.groupBy && ROW_GROUP_TYPES.includes(p.type)) : undefined;
  const folded = personal.states[scope]?.foldedGroups ?? NO_KEYS;
  const settings = useMemo<GroupSettings>(
    () => ({ period: view?.groupPeriod, statusGroups: view?.statusGroups, reverse: view?.groupReverse, showEmpty: view?.showEmptyGroups, hidden: view?.hiddenGroups, order: view?.groupOrder }),
    [view],
  );

  // The empty groups this person added, shown until they leave the screen
  // (R5): turning Show empty groups on would change the view for everyone.
  const [added, setAdded] = useState<ReadonlySet<string>>(new Set());
  const [held, setHeld] = useState<Row | null>(null);
  const gone = !!held && !!rows && !rows.some((r) => r.id === held.id);
  useEffect(() => {
    if (gone) setHeld(null);
  }, [gone]);
  // An editor that goes with its table (another view, a window made narrow)
  // does not say that it closed.
  useEffect(() => setHeld(null), [view?.id, prop?.id, phone]);

  const found = useMemo(() => {
    if (!prop || !rows) return null;
    const valueOf = ({ drawn: [r] }: Tree) => (held?.id === r.id ? held : r).props[prop.id];
    const alone = (r: Row): Tree => {
      const own = [r];
      return { drawn: own, whole: own };
    };
    return groupRows<Tree>(trees ? [...trees] : rows.map(alone), valueOf, prop as GroupProp, { ...settings, showEmpty: true })
      .map((g) => ({
        key: g.key,
        rows: g.rows.flatMap((x) => x.drawn),
        // As web/ counts: the rows at the top.
        count: g.rows.length,
        // A sub-item under two of them is one row in a total.
        whole: trees ? [...new Map(g.rows.flatMap((x) => x.whole).map((r) => [r.id, r])).values()] : g.rows.map((x) => x.drawn[0]),
      }))
      .filter((g) => g.rows.length > 0 || settings.showEmpty || added.has(`${prop.id} ${g.key}`));
  }, [rows, trees, prop, settings, added, held]);

  const numbers = useMemo(() => prop && numberKeys(prop, rows), [rows, prop]);

  const groups = useMemo<TableGroup<DrawnRow>[] | undefined>(
    () =>
      found?.map((g) => {
        const { words, heading } = groupLabel(g.key, prop!, settings, names, numbers);
        const open = !folded.includes(g.key);
        return {
          key: g.key,
          label: words,
          heading,
          count: formatNumber(g.count),
          countLabel: plural(g.count, '{n} row', '{n} rows'),
          rows: g.rows,
          open,
          toggleLabel: t('Rows of {name}', { name: words }),
          foot: open && g.rows.length ? foot(g.whole, prop!) : undefined,
        };
      }),
    [found, prop, settings, names, numbers, folded, foot],
  );

  const button = useRef<HTMLButtonElement>(null);
  const main = useMenu<true>();
  const one = useMenu<string>();
  const column = useMenu<string>();
  const [panel, setPanel] = useState<'property' | 'groups' | 'board' | null>(null);
  // A board's panel: which step it shows, and which was just left.
  const [step, setStep] = useState<Step>('main');
  const [left, setLeft] = useState<Step>('main');
  const go = (to: Step) => {
    setLeft(step);
    setStep(to);
  };
  const [adding, setAdding] = useState(false);
  const newButton = useRef<HTMLElement | null>(null);

  const fold = (keys: readonly string[], on: boolean) => personal.set(scope, withFoldedGroups(personal.states[scope], keys, on));
  const save = (change: (now: ViewDef) => Partial<ViewDef>, atOnce = false) => {
    if (view) return changeView(view.id, change, atOnce).catch((err) => onSay(reason(err)));
  };
  // A table grouped by a status's three groups keeps their keys when it is
  // made a board, where they are no columns (columnsOf): the first order or
  // hidden column set on the board ends them, as on the server.
  const own = (now: ViewDef) => !(board && now.statusGroups);
  const hide = (key: string, on: boolean, atOnce = true) =>
    save((now) => {
      const rest = (own(now) ? now.hiddenGroups ?? [] : []).filter((k) => k !== key);
      const hiddenGroups = on ? [...rest, key] : rest;
      return { ...(own(now) ? {} : FORGET_STATUS), hiddenGroups: hiddenGroups.length ? hiddenGroups : undefined };
    }, atOnce);
  /** The order as it is on the screen, with one moved: so Reverse, which
   *  turned the old one round, is off (plan R3). */
  const order = (keys: readonly string[], moved: string) => {
    const next = (now: ViewDef) => withStored(keys.filter((k) => k !== NO_VALUE), own(now) ? asDrawn(now.groupOrder, !board && !!now.groupReverse) : undefined, MOST);
    if (view && next(view).indexOf(moved) >= MOST) return onSay(t('Only the first {n} groups can be put in an order.', { n: formatNumber(MOST) }));
    void save((now) => ({ ...(own(now) ? {} : FORGET_STATUS), groupOrder: next(now).slice(0, MOST), groupReverse: undefined }), true);
  };
  const group = (id: string) =>
    // Another property's groups are not this one's: what was hidden, the
    // period and status groups mean nothing there, as in web/.
    save((now) => ({
      ...(board ? {} : { grouped: true }),
      groupBy: id,
      // A board that names none is grouped by its default (boardProp).
      ...(id === (now.groupBy || boardBy?.id) ? {} : { ...FORGET_GROUPS, groupPeriod: undefined, statusGroups: undefined }),
      // Columns and lanes of one property would be one line of cells.
      ...(board && now.subGroupBy === id ? { subGroupBy: undefined } : {}),
    }));
  const run: Record<GroupAction['id'], (key: string) => void> = {
    hideGroup: (key) =>
      void hide(key, true, false)?.then(() =>
        // Its header, which had the focus, is gone; a table's own keyboard
        // finds the next line, a phone's list has none.
        requestAnimationFrame(() => document.activeElement === document.body && button.current?.focus()),
      ),
    collapseAll: () => fold(found?.map((g) => g.key) ?? [], true),
    expandAll: () => fold(folded, false),
  };

  /** What a new row is given to stand in a group; null where that cannot be
   *  written (FR-015). */
  const propsFor = (key: string): Record<string, unknown> | null => {
    if (!prop) return null;
    // The server gives a new row its first status, so one without cannot be
    // made (server/status.go, fillStatusDefaults).
    if (prop.type === 'status' && key === NO_VALUE) return null;
    const patch = groupDropPatch(prop.id, prop as GroupProp, '\u0000', key, undefined, settings);
    return patch && { ...patch, [prop.id]: withAsked(prop.id, patch[prop.id], query?.filters) };
  };

  const by = prop ?? boardBy;
  const labelOf = (key: string) => groupLabel(key, by!, board ? {} : settings, names, numbers);

  // ---- Every group in its order, the hidden ones too ----
  const listed = panel === 'groups' || panel === 'board';
  const all = useMemo(() => {
    if (!listed) return NO_KEYS;
    if (board || !prop || !rows) return columns?.all ?? NO_KEYS;
    const keys = groupRows([...rows], (r) => r.props[prop.id], prop as GroupProp, { ...settings, hidden: undefined, showEmpty: true }).map((g) => g.key);
    // One hidden while its rows are filtered away can still be shown again; of
    // an option that is gone nothing is left to show.
    const away = isOptionType(prop.type) || prop.type === 'checkbox' ? [] : (settings.hidden ?? []).filter((k) => !keys.includes(k));
    const listing = new Set([...keys, ...away]);
    const placed = withStored(keys.filter((k) => k !== NO_VALUE), asDrawn(settings.order, !!settings.reverse)).filter((k) => listing.has(k));
    return [...placed, ...away.filter((k) => !placed.includes(k)), ...keys.filter((k) => k === NO_VALUE)];
  }, [listed, board, prop, rows, settings, columns]);
  const hidden = new Set(board ? columns?.hidden : settings.hidden);
  const moves = !!by && GROUP_ORDER_TYPES.includes(by.type);
  // Hidden ones are always listed: nothing else shows them again.
  const entries = all.filter((k, i) => i < MOST || k === NO_VALUE || hidden.has(k));
  const list = by && all.length > 0 && (
    <PanelSection>
      <SortList
        label={t('Groups')}
        finger={phone}
        labels={sortLabels()}
        groups={[
          {
            key: 'groups',
            label: moves ? t('Order, for everyone') : t('Shown, for everyone'),
            entries: entries.map((key) => {
              const { words: name, heading } = labelOf(key);
              const on = !hidden.has(key);
              return { key, name, content: heading, fixed: !moves || key === NO_VALUE, eye: { on, label: on ? t('Hide {name}', { name }) : t('Show {name}', { name }) } };
            }),
          },
        ]}
        onEye={(key) => void hide(key, !hidden.has(key))}
        onMove={(key, _group, index) => {
          const next = all.filter((k) => k !== key);
          next.splice(index, 0, key);
          order(next, key);
        }}
      />
      {entries.length < all.length && <p className="m-0 px-150 text-xs text-text-muted">{t('{n} more are not in this list. Each has a menu at its own heading.', { n: formatNumber(all.length - entries.length) })}</p>}
    </PanelSection>
  );

  // ---- A board's columns ----
  const shown = columns?.shown.filter((k) => k !== NO_VALUE) ?? [];
  const moveColumn = (key: string, gap: number) => columns && order(columnsMoved(columns, key, gap), key);
  const runColumn: Record<ColumnAction['id'], (key: string) => void> = {
    moveLeft: (key) => moveColumn(key, shown.indexOf(key) - 1),
    moveRight: (key) => moveColumn(key, shown.indexOf(key) + 2),
    hideColumn: (key) => {
      // Its heading, which has the focus, goes.
      button.current?.focus();
      void hide(key, true);
    },
  };

  const words = (key: string) => (by ? labelOf(key).words : key);
  const offers = mayChange && prop && (prop.type === 'select' || prop.type === 'multiselect' || (prop.type === 'status' && !settings.statusGroups));

  const table: Groups['table'] = prop && {
    groups,
    onToggleGroup: (key) => fold([key], !folded.includes(key)),
    addToGroup: canEdit
      ? {
          text: t('New'),
          label: (g) => (propsFor(g.key) ? t('New in {name}', { name: g.label }) : null),
          add: (key) => addRow(propsFor(key)!),
        }
      : undefined,
    groupMenu: { label: (g) => `${t('Group actions')}: ${g.label}`, open: one.show },
    newGroup: offers
      ? {
          text: t('New group'),
          open: (at) => {
            newButton.current = at;
            if (!askFirst) setAdding(true);
            else void askFirst().then((yes) => yes && setAdding(true));
          },
        }
      : undefined,
  };

  const size = phone ? 'finger' : 'sm';
  const types = board ? BOARD_TYPES : ROW_GROUP_TYPES;
  const openMain = () => {
    if (prop) return main.show(true, button.current!);
    // Without columns there is one thing to choose.
    setStep(by ? 'main' : 'columns');
    setLeft('main');
    setPanel(board ? 'board' : 'property');
  };
  const toggle = view && !flat && (maySave || prop) && (
    <Button
      ref={button}
      emphasis="low"
      tone={prop ? 'primary' : 'neutral'}
      size={size}
      icon={<MenuIcon fn="groupBy" />}
      label={by ? t('Group: {name}', { name: by.name }) : t('Group')}
      aria-haspopup={prop ? 'menu' : 'dialog'}
      aria-expanded={main.menu.open || panel !== null}
      onClick={openMain}
    />
  );

  const { more, search: searchLabel } = selectLabels();
  const choice = { finger: phone, more, searchLabel, multiple: false };
  const choiceOf = (p: PropDef, now: PropDef | undefined) => ({ key: p.id, text: p.name, checked: p.id === now?.id, content: <span className="truncate">{p.name}</span> });
  const propertyChoice = (onPick: (id: string) => void) => (
    <ChoiceEditor {...choice} label={board ? t('Columns') : t('Group by')} empty={t('No properties that can group')} groups={[{ choices: schema.filter((p) => types.includes(p.type)).map((p) => choiceOf(p, by)) }]} onPick={onPick} />
  );
  const act = (does: () => void) => () => main.close(() => {
    button.current?.focus();
    does();
  });
  const foldItems = (['expandAll', 'collapseAll'] as const).map((id) => <MenuItem key={id} icon={<MenuIcon fn={id} />} label={LABELS[id]()} onClick={act(() => run[id](''))} />);
  const boxes = view && (
    <>
      <Menu {...main.menu} sheet={phone} label={t('Group')} backLabel={t('Back')}>
        {maySave && prop && (
          <>
            <MenuItem icon={<MenuIcon fn="groupBy" />} label={t('Group by: {name}', { name: prop.name })} onClick={act(() => setPanel('property'))} />
            {prop.type === 'date' && (
              <MenuSubmenu id="period" icon={<MenuIcon fn="period" />} label={t('Period')}>
                {PERIODS.map((p) => (
                  <MenuItem
                    key={p}
                    icon={null}
                    label={PERIOD_LABELS[p]()}
                    checked={(settings.period ?? 'month') === p}
                    // Another period makes other groups: what was hidden by
                    // the old one goes, as in web/.
                    onClick={act(() => void save(() => ({ groupPeriod: p, hiddenGroups: undefined })))}
                  />
                ))}
              </MenuSubmenu>
            )}
            <MenuItem icon={<MenuIcon fn="hiddenGroups" />} label={hidden.size ? t('Groups ({n} hidden)', { n: formatNumber(hidden.size) }) : t('Groups')} onClick={act(() => setPanel('groups'))} />
            <MenuSeparator />
            {prop.type === 'status' && (
              <MenuItem icon={null} label={t('Use status groups')} multiple checked={!!settings.statusGroups} onClick={act(() => void save((now) => ({ statusGroups: now.statusGroups ? undefined : true, ...FORGET_GROUPS })))} />
            )}
            <MenuItem icon={null} label={t('Reverse order')} multiple checked={!!settings.reverse} onClick={act(() => void save((now) => ({ groupReverse: now.groupReverse ? undefined : true })))} />
            <MenuItem icon={null} label={t('Show empty groups')} multiple checked={!!settings.showEmpty} onClick={act(() => void save((now) => ({ showEmptyGroups: now.showEmptyGroups ? undefined : true })))} />
            <MenuSeparator />
          </>
        )}
        {foldItems}
        {maySave && prop && (
          <>
            <MenuSeparator />
            <MenuItem icon={<MenuIcon fn="ungroup" />} label={t('Remove grouping')} onClick={act(() => void save(() => ({ grouped: false })))} />
          </>
        )}
      </Menu>
      <Menu {...one.menu} sheet={phone} label={t('Group actions')} title={one.for === null ? undefined : words(one.for)} backLabel={t('Back')}>
        {groupMenu(maySave).map((section, i) => [
          i > 0 && <MenuSeparator key={`line ${i}`} />,
          ...section.map((a) => (
            <MenuItem
              key={a.id}
              icon={<MenuIcon fn={a.fn} />}
              label={LABELS[a.id]()}
              onClick={() => {
                one.close();
                run[a.id](one.for!);
              }}
            />
          )),
        ])}
      </Menu>
      <EditorPanel open={panel === 'property'} onClose={() => setPanel(null)} from={button} sheet={phone} label={t('Group by')} doneLabel={t('Done')}>
        {propertyChoice((id) => {
          setPanel(null);
          void group(id);
        })}
      </EditorPanel>
      <EditorPanel open={panel === 'groups'} onClose={() => setPanel(null)} from={button} sheet={phone} label={t('Groups')} doneLabel={t('Done')} head={{ detail: prop?.name }}>
        {list}
      </EditorPanel>
      {board && (
        <EditorPanel
          open={panel === 'board'}
          onClose={() => setPanel(null)}
          from={button}
          sheet={phone}
          label={step === 'main' ? t('Group') : step === 'columns' ? t('Columns') : t('Sub-group')}
          doneLabel={t('Done')}
          step={step}
          head={{ back: step === 'main' ? undefined : { label: t('Back'), onBack: () => go('main') } }}
        >
          {step === 'main' ? (
            <>
              <PanelSection>
                <PanelStep label={t('Columns')} value={by?.name ?? t('None')} finger={phone} returned={left === 'columns'} onClick={() => go('columns')} />
                {by && <PanelStep label={t('Sub-group')} value={lane?.name ?? t('None')} finger={phone} returned={left === 'lanes'} onClick={() => go('lanes')} />}
              </PanelSection>
              {list}
            </>
          ) : step === 'columns' ? (
            propertyChoice((id) => {
              go('main');
              void group(id);
            })
          ) : (
            <ChoiceEditor
              {...choice}
              label={t('Sub-group')}
              empty={t('No properties that can group')}
              groups={[{ choices: [{ key: '', text: t('None'), checked: !lane, content: t('None') }, ...(by ? subGroupProps(schema, by.id) : []).map((p) => choiceOf(p, lane))] }]}
              onPick={(id) => {
                go('main');
                void save(() => ({ subGroupBy: id || undefined }), true);
              }}
            />
          )}
        </EditorPanel>
      )}
      {board && (
        <Menu {...column.menu} sheet={phone} label={t('Column actions')} title={column.for === null ? undefined : words(column.for)} backLabel={t('Back')}>
          {COLUMN_ACTIONS.filter((a) => !a.by || (column.for !== null && shown.includes(column.for) && shown[shown.indexOf(column.for) + a.by] !== undefined)).map((a) => (
            <MenuItem
              key={a.id}
              icon={<MenuIcon fn={a.fn} />}
              label={COLUMN_LABELS[a.id]()}
              onClick={() =>
                column.close((at) => {
                  // First: the board keeps the focus on a heading that moves.
                  at.focus();
                  runColumn[a.id](column.for!);
                })
              }
            />
          ))}
        </Menu>
      )}
      {offers && (
        <EditorPanel open={adding} onClose={() => setAdding(false)} from={newButton} sheet={phone} label={t('New group')} doneLabel={t('Cancel')}>
          <NewGroup
            status={prop.type === 'status'}
            phone={phone}
            onAdd={async (name, part) => {
              const id = await addOption(prop.id, name, part);
              setAdded((cur) => new Set(cur).add(`${prop.id} ${id}`));
              if (hidden.has(id)) onSay(t('“{name}” is a hidden group of this view. Show it from the Group menu.', { name }));
              setAdding(false);
            }}
          />
        </EditorPanel>
      )}
    </>
  );

  return {
    button: toggle || null,
    boxes,
    table,
    board:
      board && maySave
        ? {
            columnMenu: { label: (c) => `${t('Column actions')}: ${c.label}`, open: column.show },
            moveColumn,
            showHidden: () => {
              // The line it was pressed in goes.
              button.current?.focus();
              void save((now) => ({ ...(own(now) ? {} : FORGET_STATUS), hiddenGroups: undefined }), true);
            },
          }
        : undefined,
    foldLane: (key, on) => personal.set(scope, withFoldedLane(personal.states[scope], key, on)),
    allHidden: !!prop && !!rows?.length && found?.length === 0,
    isNew: (key) => !!prop && added.has(`${prop.id} ${key}`),
    reveal: (row) => {
      if (board && boardBy && columns) {
        const known = new Set(columns.all.filter((k) => k !== NO_VALUE));
        if (!columnsIn(row.props[boardBy.id], known).some((k) => columns.shown.includes(k))) return false;
        if (lane) {
          const lanes = lanesIn(row, lane, laneKeys([row], lane));
          const away = personal.states[scope]?.foldedLanes ?? NO_KEYS;
          if (lanes.every((k) => away.includes(k))) personal.set(scope, withFoldedLane(personal.states[scope], lanes[0], false));
        }
        return true;
      }
      if (!prop) return true;
      const keys = groupRows([row], (r) => r.props[prop.id], prop as GroupProp, settings).filter((g) => g.rows.length > 0).map((g) => g.key);
      if (keys.length > 0 && keys.every((k) => folded.includes(k))) fold(keys.slice(0, 1), false);
      return keys.length > 0;
    },
    valuesIn: (key) => propsFor(key) ?? undefined,
    patch: (row, from, to) => (prop && groupAcceptsDrops(prop as GroupProp, settings) ? groupDropPatch(prop.id, prop as GroupProp, from, to, row.props[prop.id], settings) : null),
    onEditing: (row, id, open) => {
      if (id === prop?.id) setHeld(open ? row : null);
    },
  };
}

/** A stored order the way round it is drawn. */
const asDrawn = (order: readonly string[] | undefined, reversed: boolean) => (reversed && order ? [...order].reverse() : order);

type Step = 'main' | 'columns' | 'lanes';
const FORGET_STATUS = { ...FORGET_GROUPS, statusGroups: undefined } as const;
const COLUMN_LABELS: Record<ColumnAction['id'], () => string> = {
  moveLeft: () => t('Move left'),
  moveRight: () => t('Move right'),
  hideColumn: () => t('Hide column'),
};
const PERIODS = ['day', 'week', 'month', 'year'] as const;
const PERIOD_LABELS: Record<(typeof PERIODS)[number], () => string> = { day: () => t('Day'), week: () => t('Week'), month: () => t('Month'), year: () => t('Year') };
const LABELS: Record<GroupAction['id'], () => string> = {
  hideGroup: () => t('Hide group'),
  collapseAll: () => t('Collapse all groups'),
  expandAll: () => t('Expand all groups'),
};

/** The name of a new group, which is a new option for everyone; for a status
 *  also which of its three groups it belongs to: the one its name suggests
 *  until the person says otherwise. */
function NewGroup({ status, phone, onAdd }: { status: boolean; phone: boolean; onAdd: (name: string, part?: StatusGroup) => Promise<void> }) {
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<StatusGroup | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const part = picked ?? guessStatusGroup(name);
  const size = phone ? 'finger' : 'sm';
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      await onAdd(name.trim(), status ? part : undefined);
    } catch (err) {
      setError(reason(err));
      setBusy(false);
    }
  };
  return (
    <form className="flex flex-col gap-200 p-100" onSubmit={(e) => void submit(e)}>
      <Field name="group" label={t('Name')} data-first="" autoComplete="off" value={name} error={error || undefined} onChange={(e) => setName(e.target.value)} />
      {status && (
        <div role="group" aria-label={t('Status group')} className="flex flex-wrap gap-100">
          {STATUS_GROUPS.map((g) => (
            <Button key={g} type="button" emphasis="low" size={size} pressed={part === g} onClick={() => setPicked(g)}>
              {groupName(g)}
            </Button>
          ))}
        </div>
      )}
      <span className="flex justify-end">
        <Button type="submit" emphasis="high" tone="primary" size={size} disabled={!name.trim() || busy} focusableWhenDisabled>
          {t('Add')}
        </Button>
      </span>
    </form>
  );
}
