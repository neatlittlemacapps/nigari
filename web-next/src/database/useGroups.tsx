import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { FORGET_GROUPS, groupAcceptsDrops, groupDropPatch, groupRows, NO_VALUE, ROW_GROUP_TYPES, type GroupProp, type GroupSettings } from '../../../web/src/rowGroups';
import { STATUS_GROUPS } from '../../../web/src/statusPick';
import { guessStatusGroup } from '../../../web/src/statusRules';
import type { PropDef, StatusGroup, ViewDef } from '../../../web/src/types';
import { withFoldedGroups } from '../../../web/src/viewState';
import { groupMenu, type GroupAction } from '../actions/group';
import type { Row } from '../api';
import { MenuIcon } from '../editor/menuIcons';
import { formatNumber } from '../format';
import { plural, t } from '../i18n';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Menu, MenuItem, MenuSeparator, MenuSubmenu } from '../ui/Menu';
import type { TableFoot, TableGroup, TableProps } from '../ui/Table';
import { ChoiceEditor, EditorPanel } from '../ui/ValueEditor';
import { groupName } from './EditableValue';
import { BOARD_TYPES } from './board';
import { withAsked } from './filters';
import { groupLabel } from './groupLabel';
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

export type GroupsOptions = {
  view: ViewDef | undefined;
  /** What a board makes its columns from. It has no groups of a table's kind:
   *  here is only its Group button, which chooses this. */
  boardBy: PropDef | undefined;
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

export function useGroups({ view, boardBy, scope, schema, query, rows, trees, names, personal, phone, canEdit, maySave, mayChange, askFirst, foot, addRow, addOption, changeView, onSay }: GroupsOptions): Groups {
  const board = view?.type === 'board';
  const prop = view?.grouped && !board ? schema.find((p) => p.id === view.groupBy && ROW_GROUP_TYPES.includes(p.type)) : undefined;
  const folded = personal.states[scope]?.foldedGroups ?? NO_KEYS;
  const settings = useMemo<GroupSettings>(
    () => ({ period: view?.groupPeriod, statusGroups: view?.statusGroups, reverse: view?.groupReverse, showEmpty: view?.showEmptyGroups, hidden: view?.hiddenGroups }),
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

  const numbers = useMemo(() => {
    if (!prop || (prop.type !== 'formula' && prop.type !== 'rollup')) return undefined;
    return new Set(rows?.map((r) => r.props[prop.id]).filter((v) => typeof v === 'number').map(String));
  }, [rows, prop]);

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
  const [panel, setPanel] = useState<'property' | 'hidden' | null>(null);
  const [adding, setAdding] = useState(false);
  const newButton = useRef<HTMLElement | null>(null);

  const fold = (keys: readonly string[], on: boolean) => personal.set(scope, withFoldedGroups(personal.states[scope], keys, on));
  const save = (change: (now: ViewDef) => Partial<ViewDef>) => {
    if (view) return changeView(view.id, change).catch((err) => onSay(reason(err)));
  };
  const group = (id: string) =>
    // Another property's groups are not this one's: what was hidden, the
    // period and status groups mean nothing there, as in web/.
    save((now) => ({ ...(board ? {} : { grouped: true }), groupBy: id, ...(id === now.groupBy ? {} : { ...FORGET_GROUPS, groupPeriod: undefined, statusGroups: undefined }) }));
  const run: Record<GroupAction['id'], (key: string) => void> = {
    hideGroup: (key) =>
      void save((now) => ({ hiddenGroups: [...(now.hiddenGroups ?? []).filter((k) => k !== key), key] }))?.then(() =>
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

  const words = (key: string) => (prop ? groupLabel(key, prop, settings, names, numbers).words : key);
  const hidden = view?.hiddenGroups ?? [];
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
  const by = prop ?? boardBy;
  const types = board ? BOARD_TYPES : ROW_GROUP_TYPES;
  const openMain = () => (prop ? main.show(true, button.current!) : setPanel('property'));
  const toggle = view && (maySave || prop) && (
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

  const list = { finger: phone, more: (n: number) => t('{n} more. Type to find one.', { n: formatNumber(n) }), searchLabel: t('Search…') };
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
            {hidden.length > 0 && <MenuItem icon={<MenuIcon fn="hiddenGroups" />} label={t('Hidden groups ({n})', { n: formatNumber(hidden.length) })} onClick={act(() => setPanel('hidden'))} />}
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
        <ChoiceEditor
          {...list}
          label={t('Group by')}
          multiple={false}
          empty={t('No properties that can group')}
          groups={[{ choices: schema.filter((p) => types.includes(p.type)).map((p) => ({ key: p.id, text: p.name, checked: p.id === by?.id, content: <span className="truncate">{p.name}</span> })) }]}
          onPick={(id) => {
            setPanel(null);
            void group(id);
          }}
        />
      </EditorPanel>
      <EditorPanel open={panel === 'hidden'} onClose={() => setPanel(null)} from={button} sheet={phone} label={t('Show a hidden group')} doneLabel={t('Done')}>
        <ChoiceEditor
          {...list}
          label={t('Show a hidden group')}
          multiple={false}
          empty={t('No hidden groups')}
          groups={[{ choices: hidden.map((key) => ({ key, text: words(key), checked: false, content: prop && groupLabel(key, prop, settings, names, numbers).heading })) }]}
          onPick={(key) => {
            setPanel(null);
            void save((now) => {
              const rest = (now.hiddenGroups ?? []).filter((k) => k !== key);
              return { hiddenGroups: rest.length ? rest : undefined };
            });
          }}
        />
      </EditorPanel>
      {offers && (
        <EditorPanel open={adding} onClose={() => setAdding(false)} from={newButton} sheet={phone} label={t('New group')} doneLabel={t('Cancel')}>
          <NewGroup
            status={prop.type === 'status'}
            phone={phone}
            onAdd={async (name, part) => {
              const id = await addOption(prop.id, name, part);
              setAdded((cur) => new Set(cur).add(`${prop.id} ${id}`));
              if (hidden.includes(id)) onSay(t('“{name}” is a hidden group of this view. Show it from the Group menu.', { name }));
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
    allHidden: !!prop && !!rows?.length && found?.length === 0,
    isNew: (key) => !!prop && added.has(`${prop.id} ${key}`),
    reveal: (row) => {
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
