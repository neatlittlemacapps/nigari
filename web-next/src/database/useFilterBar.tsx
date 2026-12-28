import { useRef, useState, type ReactNode, type RefObject } from 'react';
import { pickedGroup } from '../../../web/src/statusPick';
import type { Filter, FilterOp, PropDef, Sort, ViewDef } from '../../../web/src/types';
import { hasPersonalChange, mergeViewState, withoutViewChanges, withPersonalEdit, withQuickPick, type PersonalViewState } from '../../../web/src/viewState';
import { formatNumber } from '../format';
import { t } from '../i18n';
import { Button } from '../ui/Button';
import { ChipPopover } from '../ui/ChipPopover';
import { FilterBar, OwnButtons, type OwnChanges } from '../ui/FilterBar';
import { Menu, MenuItem } from '../ui/Menu';
import { ChoiceEditor, EditorPanel } from '../ui/ValueEditor';
import { useBarShown } from './barShown';
import { FilterValue, filterWords, opWords, QuickValue } from './FilterValue';
import { isBlank, isEditable, isGroupOp, newFilter, opOf, opsFor, savedForEveryone, valuesOf, withLiveQuickFilters, withOp } from './filters';
import { reason } from './unsent';
import type { LoadedNames } from './useNames';
import type { Personal } from './usePersonal';
import { armed } from './viewQuery';

// The filter bar of a database's view (spec 035, T028, T029; plan R8), over
// the state that exists: a chip is a filter of the view as this person sees
// it, or one of the view's quick filters with their pick. Every change is
// theirs alone (viewState.ts merges it, as in web/) until Save for everyone.

export type FilterBarOptions = {
  /** Where its views stand, for whether the bar is shown: the database's id, or
   *  the block's in a document. */
  id: string;
  view: ViewDef | undefined;
  /** Under what this person's own changes to the view are kept. */
  scope: string;
  /** In a document: closed until it is opened, and `root` holds the table. */
  document?: { root: RefObject<HTMLElement> };
  schema: PropDef[];
  personal: Personal;
  names: LoadedNames;
  me: string;
  phone: boolean;
  /** May change the view for everyone: writes here, and it is not locked. */
  maySave: boolean;
  changeView: (viewId: string, change: (view: ViewDef, schema: PropDef[]) => Partial<ViewDef>) => Promise<void>;
  onSay: (text: string) => void;
};

/** The toolbar's buttons, and the bar while it is shown. */
export function useFilterBar({ id, view: stored, scope, document: inside, schema, personal, names, me, phone, maySave, changeView, onSay }: FilterBarOptions): { buttons: ReactNode; bar: ReactNode; /** Said where the bar is not seen. */ on: { filters: boolean; sort: boolean } } {
  const view = stored && withLiveQuickFilters(stored, schema);
  const state = personal.states[scope] as PersonalViewState | undefined;
  // Without the picks: written into the filters by an edit, one would stay
  // after its chip is cleared.
  const { filters, sort } = mergeViewState({ filters: view?.filters, sort: view?.sort }, state);
  const quick = view?.quickFilters ?? [];
  const [shown, setShown] = useBarShown(id, view?.id ?? '', !inside && (filters.length > 0 || !!sort || quick.length > 0));
  // The chip whose panel is open, by its key.
  const [open, setOpen] = useState<string | null>(null);
  const [sorting, setSorting] = useState(false);
  const sortButton = useRef<HTMLButtonElement>(null);
  const [saving, setSaving] = useState(false);
  // What a field saves as it goes, after Reset or a press on another chip,
  // counts from the newest state and not from the one it was drawn with.
  const latest = useRef({ state, filters });
  latest.current = { state, filters };
  const states = useRef(personal.states);
  states.current = personal.states;
  if (!view) return { buttons: null, bar: null, on: { filters: false, sort: false } };

  const byId = (id: string) => schema.find((p) => p.id === id);
  const write = (next: PersonalViewState | null) => {
    latest.current = { state: next ?? undefined, filters: mergeViewState({ filters: view.filters }, next).filters };
    personal.set(scope, next);
  };
  const setFilters = (next: Filter[]) => write(withPersonalEdit(view, latest.current.state, { filters: next }));
  const setSort = (next: Sort | null) => write(withPersonalEdit(view, latest.current.state, { sort: next }));

  /** The bar is where the focus stays when a chip goes. */
  const toBar = () => requestAnimationFrame(() => (inside?.root.current ?? document).querySelector<HTMLElement>('[data-add-filter]')?.focus());
  const reset = () => {
    setOpen(null);
    write(withoutViewChanges(latest.current.state));
    toBar();
  };
  const save = async () => {
    setSaving(true);
    const from = latest.current.state;
    const was = { open, focus: document.activeElement };
    let kept: Filter[] = [];
    let all: Filter[] = [];
    try {
      await changeView(view.id, (now, props) => {
        const saved = savedForEveryone(now, props, from);
        kept = saved.kept;
        all = saved.patch.filters ?? [];
        return saved.patch;
      });
      // Changed again while it was being saved: that is still theirs. Asked of
      // the view that was saved; another may be open by now.
      if (JSON.stringify(states.current[scope]) === JSON.stringify(from)) {
        const rest = withoutViewChanges(from);
        personal.set(scope, kept.length ? { ...rest, filters: [...all, ...kept] } : rest);
      }
      // A pick is a filter now, and an empty filter a quick one: the chip whose
      // sheet this was pressed in is another.
      setOpen((cur) => (cur === was.open ? null : cur));
      // The button goes. Whoever went on elsewhere keeps the focus there.
      const at = document.activeElement;
      if (at === was.focus || at === document.body) toBar();
      if (kept.length) {
        const which = kept.map((f) => byId(f.property)?.name ?? t('Deleted property')).join(', ');
        onSay(t('Saved for everyone, except {names}: without a value it cannot be a quick filter here. Only you see it.', { names: which }));
      }
    } catch (err) {
      onSay(reason(err));
    }
    setSaving(false);
  };
  const own: OwnChanges | undefined = hasPersonalChange(view, state)
    ? { label: t('Only you see these changes'), resetLabel: t('Reset'), onReset: reset, save: maySave ? { label: t('Save for everyone'), busy: saving, onSave: () => void save() } : undefined }
    : undefined;

  const chip = (key: string) => ({
    sheet: phone,
    doneLabel: t('Done'),
    open: open === key,
    onOpenChange: (on: boolean) => setOpen((cur) => (on ? key : cur === key ? null : cur)),
  });
  // Under a phone's sheet, where the end of the bar is off the screen.
  const foot = phone && own && <OwnButtons {...own} finger wide />;

  // Filters have no id: the n-th on its property, so that a chip keeps its
  // open panel while its condition changes.
  const nth = new Map<string, number>();
  const chips = filters.map((f, i) => {
    const n = nth.get(f.property) ?? 0;
    nth.set(f.property, n + 1);
    const key = `${f.property} ${n}`;
    const prop = byId(f.property);
    const name = prop?.name ?? t('Deleted property');
    const change = (next: Filter) => setFilters(latest.current.filters.map((x, j) => (j === i ? next : x)));
    const remove = () => {
      setOpen(null);
      setFilters(latest.current.filters.filter((_, j) => j !== i));
      toBar();
    };
    return (
      <ChipPopover key={key} {...chip(key)} look={armed(f, prop?.type === 'date') ? 'set' : 'unset'} name={name} text={prop && filterWords(f, prop, names)} panelLabel={t('{name} filter', { name })}>
        <PanelHead name={phone ? undefined : name} finger={phone} onRemove={remove}>
          {isEditable(f, prop) && <Condition filter={f} prop={prop} finger={phone} onPick={(op) => change(withOp(f, op, prop))} />}
        </PanelHead>
        {isEditable(f, prop) ? (
          // Another condition is another value: nothing half typed goes along.
          <FilterValue key={opOf(f)} filter={f} prop={prop} names={names} me={me} finger={phone} onChange={change} />
        ) : (
          <p className="m-0 px-150 text-sm text-text-muted">{t('This filter can only be removed here. It keeps working.')}</p>
        )}
        {foot}
      </ChipPopover>
    );
  });
  const picks = quick.map((id) => {
    const prop = byId(id)!;
    const pick = state?.quickPicks?.[id] ?? '';
    const group = pickedGroup(pick);
    const as: Filter = group ? { property: id, op: 'group_is', value: '', values: [group] } : { property: id, op: 'is', value: pick };
    const pickOne = (value: string) => write(withQuickPick(latest.current.state, id, value));
    return (
      <ChipPopover key={`quick ${id}`} {...chip(`quick ${id}`)} look={pick ? 'set' : 'unset'} name={prop.name} text={filterWords(as, prop, names)} panelLabel={t('{name} filter', { name: prop.name })}>
        <PanelHead name={phone ? undefined : prop.name} finger={phone} onRemove={pick ? () => pickOne('') : undefined} removeLabel={t('Clear')}>
          <span className="px-100 text-sm text-text-default">{t('is')}</span>
        </PanelHead>
        <QuickValue prop={prop} pick={pick} names={names} me={me} finger={phone} onPick={pickOne} />
        {foot}
      </ChipPopover>
    );
  });

  // A list of files has no order to sort by.
  const sortable = (picked?: string) => [{ choices: schema.filter((p) => p.type !== 'files' || p.id === picked).map((p) => ({ key: p.id, text: p.name, checked: p.id === picked, content: <span className="truncate">{p.name}</span> })) }];
  const list = { finger: phone, more: (n: number) => t('{n} more. Type to find one.', { n: formatNumber(n) }), empty: t('No properties'), searchLabel: t('Search…') };
  const sorted = sort && byId(sort.property);
  const sortChip = sort && (
    <ChipPopover {...chip('sort')} icon={SORT} name={sorted?.name ?? t('Deleted property')} text={sorted ? sortWords(sorted, sort.dir) : undefined} panelLabel={t('Sort')}>
      <PanelHead
        name={phone ? undefined : t('Sort')}
        finger={phone}
        onRemove={() => {
          setOpen(null);
          setSort(null);
          toBar();
        }}
      />
      {sorted && (
        <div className="flex flex-wrap gap-100">
          {(['asc', 'desc'] as const).map((dir) => (
            <Button key={dir} emphasis="low" size={phone ? 'finger' : 'sm'} pressed={sort.dir === dir} onClick={() => setSort({ ...sort, dir })}>
              {sortWords(sorted, dir)}
            </Button>
          ))}
        </div>
      )}
      <ChoiceEditor {...list} label={t('Sort by')} multiple={false} groups={sortable(sort.property)} onPick={(property) => setSort({ property, dir: sort.dir })} />
      {foot}
    </ChipPopover>
  );

  const on = filters.filter((f) => armed(f, byId(f.property)?.type === 'date')).length + quick.filter((id) => state?.quickPicks?.[id]).length;
  const size = phone ? 'finger' : 'sm';
  const counted = !shown && on > 0;
  const buttons = (
    <>
      <Button
        emphasis="low"
        tone={counted ? 'primary' : 'neutral'}
        size={size}
        icon={FUNNEL}
        pressed={shown}
        onClick={() => setShown(!shown)}
        {...(counted ? { 'aria-label': t('Filter bar: {n} on', { n: formatNumber(on) }), children: formatNumber(on) } : { label: t('Filter bar') })}
      />
      <Button
        ref={sortButton}
        emphasis="low"
        size={size}
        icon={SORT}
        label={t('Sort')}
        aria-haspopup="dialog"
        aria-expanded={sorting}
        onClick={() => {
          if (!sort) return setSorting(true);
          setShown(true);
          setOpen('sort');
        }}
      />
      <EditorPanel open={sorting} onClose={() => setSorting(false)} from={sortButton} sheet={phone} label={t('Sort by')} doneLabel={t('Done')}>
        <ChoiceEditor
          {...list}
          label={t('Sort by')}
          multiple={false}
          groups={sortable()}
          onPick={(property) => {
            setSorting(false);
            setShown(true);
            setSort({ property, dir: 'asc' });
          }}
        />
      </EditorPanel>
    </>
  );
  const bar = shown && (
    <FilterBar
      label={t('Filters')}
      finger={phone}
      flush={!!inside}
      sort={sortChip}
      own={own}
      add={{
        label: t('Filter'),
        searchLabel: t('Filter by…'),
        empty: t('No properties'),
        more: list.more,
        doneLabel: t('Done'),
        groups: [{ choices: schema.map((p) => ({ key: p.id, text: p.name, checked: false, content: <span className="truncate">{p.name}</span> })) }],
        onPick: (id) => {
          const prop = byId(id);
          if (!prop) return;
          const { filters: now } = latest.current;
          setFilters([...now, newFilter(prop)]);
          setOpen(`${id} ${now.filter((f) => f.property === id).length}`);
        },
      }}
    >
      {chips}
      {picks}
    </FilterBar>
  );
  return { buttons, bar, on: { filters: !shown && on > 0, sort: !shown && !!sort } };
}

/** Which way, in the words of what is sorted. */
function sortWords(prop: PropDef, dir: Sort['dir']): string {
  const up = dir === 'asc';
  if (prop.type === 'date') return up ? t('earliest first') : t('latest first');
  if (prop.type === 'number') return up ? t('lowest first') : t('highest first');
  return up ? t('ascending') : t('descending');
}

/** The first line of a panel: what it is about, its condition, and away. */
function PanelHead({ name, finger, removeLabel, onRemove, children }: { name?: string; finger: boolean; removeLabel?: string; onRemove?: () => void; children?: ReactNode }) {
  return (
    <div className="flex items-center gap-50">
      {name && <span className="min-w-0 truncate pl-150 text-sm text-text-muted">{name}</span>}
      {children}
      {onRemove && (
        <span className="ml-auto flex shrink-0">
          <Button emphasis="low" size={finger ? 'finger' : 'sm'} onClick={onRemove}>
            {removeLabel ?? t('Remove')}
          </Button>
        </span>
      )}
    </div>
  );
}

function Condition({ filter, prop, finger, onPick }: { filter: Filter; prop: PropDef; finger: boolean; onPick: (op: FilterOp) => void }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const op = opOf(filter);
  // As many as it would hold under that condition.
  const count = (to: FilterOp) => (isBlank(filter) || isGroupOp(to) !== isGroupOp(op) ? 0 : valuesOf(filter).length);
  return (
    <>
      <Button ref={button} emphasis="low" size={finger ? 'finger' : 'sm'} aria-haspopup="menu" aria-expanded={open} aria-label={t('Condition: {name}', { name: opWords(op, prop, count(op)) })} onClick={() => setOpen(true)}>
        {opWords(op, prop, count(op))}
        {DOWN}
      </Button>
      <Menu open={open} sheet={finger} label={t('Condition')} backLabel={t('Back')} anchor={() => button.current?.getBoundingClientRect() ?? null} onClose={() => setOpen(false)} onClosed={() => button.current?.focus()}>
        {opsFor(prop.type).map((to) => (
          <MenuItem
            key={to}
            icon={null}
            label={opWords(to, prop, count(to))}
            checked={to === op}
            onClick={() => {
              setOpen(false);
              if (to !== op) onPick(to);
            }}
          />
        ))}
      </Menu>
    </>
  );
}

const glyph = (d: string) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-button-icon-size-sm">
    <path d={d} />
  </svg>
);
const FUNNEL = glyph('M3 5h18l-7 8v6l-4 2v-8z');
const SORT = glyph('M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4');
const DOWN = glyph('M6 9l6 6 6-6');
