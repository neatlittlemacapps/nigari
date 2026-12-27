import { useEffect, useState } from 'react';
import { optionSlug, OPTION_HEXES } from '../../../web/src/optionRules';
import { renameSelectOption } from '../../../web/src/renameSelectOption';
import { STATUS_GROUPS } from '../../../web/src/statusPick';
import { guessStatusGroup, orderByGroup } from '../../../web/src/statusRules';
import { isOptionType, type FilterOp, type PropDef, type PropOption, type StatusGroup } from '../../../web/src/types';
import { api } from '../api';
import { compareText, formatNumber } from '../format';
import { t } from '../i18n';
import { Checkbox } from '../ui/Checkbox';
import { OptionChip } from '../ui/OptionChip';
import { AddLine, ColourList, PanelSection, SelectSetting, Setting, type SelectChoice } from '../ui/PanelParts';
import { SortList, type SortGroup } from '../ui/SortList';
import { SavedField } from '../ui/ValueEditor';
import { groupName } from './EditableValue';
import { opWords } from './FilterValue';
import { isGroupOp, takesValue } from './filters';
import { optionHue } from './optionHue';
import { COLOURS, relatedOf } from './propertyTypes';
import type { LoadedNames } from './useNames';

// Every type's settings (spec 035, T040), as they stand in the panel of
// useProperties.tsx: web/'s PropertyFields.tsx, each change saved at once. A
// change is a function of the property as it is stored by then, so what
// somebody else did to it meanwhile stays.

export type ChangeProp = (change: (p: PropDef) => PropDef) => void;

/** The words a select in the panel needs, whatever it chooses. */
export const selectLabels = () => ({ search: t('Search…'), empty: t('Nothing to choose from.'), more: (n: number) => t('{n} more. Type to find one.', { n: formatNumber(n) }), done: t('Done'), back: t('Back') });
export const sortLabels = () => ({ move: (name: string) => t('Move {name}', { name }), up: t('Move up'), down: t('Move down'), back: t('Back') });

// ---- Options ----

const groupOf = (o: PropOption): StatusGroup => o.group ?? guessStatusGroup(o.name);
const EACH_GROUP = () => t('Each group needs at least one option. Add another to this group first.');
const UNIQUE = () => t('Enter a unique, non-empty name.');

/** Whether a status's group would be left with no option at all, which the
 *  server refuses too. */
const lastOfGroup = (p: PropDef, id: string): boolean => {
  if (p.type !== 'status') return false;
  const options = p.options ?? [];
  const own = options.find((o) => o.id === id);
  return !!own && options.filter((o) => groupOf(o) === groupOf(own)).length === 1;
};

const withOptions = (p: PropDef, options: PropOption[]): PropDef => ({ ...p, options: p.type === 'status' ? orderByGroup(options) : options });

function moved(p: PropDef, id: string, group: string, index: number): PropDef {
  const options = p.options ?? [];
  const own = options.find((o) => o.id === id);
  if (!own) return p;
  const rest = options.filter((o) => o.id !== id);
  if (p.type !== 'status') return withOptions(p, [...rest.slice(0, index), own, ...rest.slice(index)]);
  const to = group as StatusGroup;
  const inside = rest.filter((o) => groupOf(o) === to);
  const next = [...inside.slice(0, index), { ...own, group: to }, ...inside.slice(index)];
  return withOptions(p, [...rest.filter((o) => groupOf(o) !== to), ...next]);
}

type OptionsProps = { p: PropDef; finger: boolean; change: ChangeProp; onOpen: (option: string) => void; returnTo?: string; onSay: (text: string) => void };

function Options({ p, finger, change, onOpen, returnTo, onSay }: OptionsProps) {
  const options = p.options ?? [];
  const add = (name: string, group?: StatusGroup) => {
    const taken = (all: readonly PropOption[]) => all.some((o) => o.name.trim().toLowerCase() === name.toLowerCase());
    if (taken(options)) return onSay(t('There is already an option called “{name}”.', { name }));
    const made: PropOption = { id: optionSlug(name, options), name, color: OPTION_HEXES[options.length % OPTION_HEXES.length], ...(group ? { group } : {}) };
    change((now) => (taken(now.options ?? []) ? now : withOptions(now, [...(now.options ?? []), { ...made, id: (now.options ?? []).some((o) => o.id === made.id) ? optionSlug(name, now.options ?? []) : made.id }])));
  };
  const entry = (o: PropOption) => ({ key: o.id, name: o.name, content: <OptionChip kind="option" label={o.name} hue={optionHue(o.color)} /> });
  const groups: SortGroup[] =
    p.type === 'status'
      ? STATUS_GROUPS.map((g) => ({
          key: g,
          label: groupName(g),
          entries: options.filter((o) => groupOf(o) === g).map(entry),
          end: <AddLine label={t('Option')} name={t('Option in {group}', { group: groupName(g) })} finger={finger} onAdd={(name) => add(name, g)} />,
        }))
      : [{ key: 'all', label: t('Options'), entries: options.map(entry), end: <AddLine label={t('Option')} name={t('New option')} finger={finger} onAdd={(name) => add(name)} /> }];
  return (
    <SortList
      label={t('Options')}
      groups={groups}
      finger={finger}
      labels={sortLabels()}
      returnTo={returnTo}
      onOpen={onOpen}
      onMove={(id, group, index) => {
        const own = options.find((o) => o.id === id);
        if (p.type === 'status' && own && groupOf(own) !== group && lastOfGroup(p, id)) return onSay(EACH_GROUP());
        change((now) => moved(now, id, group, index));
      }}
    />
  );
}

/** One option: its name, a status's group, its colour. */
export function OptionSettings({ p, option, finger, change, onSay }: { p: PropDef; option: PropOption; finger: boolean; change: ChangeProp; onSay: (text: string) => void }) {
  const patch = (next: Partial<PropOption>) => change((now) => withOptions(now, (now.options ?? []).map((o) => (o.id === option.id ? { ...o, ...next } : o))));
  return (
    <PanelSection>
      <SavedField
        first
        label={t('Option name')}
        value={option.name}
        finger={finger}
        refuse={(name) => (renameSelectOption(p.options ?? [], option.id, name) ? undefined : UNIQUE())}
        onSave={(name) => patch({ name })}
      />
      {p.type === 'status' && (
        <Setting label={t('Group')} finger={finger}>
          <SelectSetting
            label={t('Group')}
            choices={STATUS_GROUPS.map((g) => ({ key: g, text: groupName(g) }))}
            value={[groupOf(option)]}
            placeholder=""
            finger={finger}
            labels={selectLabels()}
            onPick={(g) => (lastOfGroup(p, option.id) ? onSay(EACH_GROUP()) : change((now) => moved(now, option.id, g, Infinity)))}
          />
        </Setting>
      )}
      <ColourList label={t('Colour')} hues={COLOURS.map((c) => ({ hue: c.hue, name: c.name() }))} value={optionHue(option.color)} finger={finger} onPick={(hue) => patch({ color: COLOURS.find((c) => c.hue === hue)!.hex })} />
    </PanelSection>
  );
}

/** Why an option may not be deleted; undefined when it may. */
export const optionStays = (p: PropDef, id: string): string | undefined => (lastOfGroup(p, id) ? EACH_GROUP() : undefined);
export const withoutOption = (p: PropDef, id: string): PropDef => ({ ...p, options: (p.options ?? []).filter((o) => o.id !== id) });

// ---- Other databases ----

/** The databases a relation can point at: not the trash's, and not a template,
 *  which is a snapshot rows cannot point at. */
function useDatabases(): SelectChoice[] {
  const [found, setFound] = useState<SelectChoice[]>([]);
  useEffect(() => {
    let alive = true;
    api.pages().then(
      (all) =>
        alive &&
        setFound(
          all
            .filter((x) => x.type === 'collection' && !x.trashed && !x.isTemplate)
            .map((x) => ({ key: x.id, text: x.title || t('Untitled') }))
            .sort((a, b) => compareText(a.text, b.text)),
        ),
      () => {
        /* the list stays empty, and says so */
      },
    );
    return () => void (alive = false);
  }, []);
  return found;
}

/** Another database's properties; empty until they are read. */
function useSchemaOf(id: string | undefined): PropDef[] {
  const [found, setFound] = useState<{ id: string; schema: PropDef[] } | null>(null);
  useEffect(() => {
    if (!id) return;
    let alive = true;
    api.collection(id).then(
      (c) => alive && setFound({ id, schema: c.schema }),
      () => {
        /* not this person's to read: nothing of it is offered */
      },
    );
    return () => void (alive = false);
  }, [id]);
  return found && found.id === id ? found.schema : NONE;
}
const NONE: PropDef[] = [];

const asChoices = (props: readonly PropDef[]): SelectChoice[] => props.map((p) => ({ key: p.id, text: p.name }));

// ---- The settings of a type ----

export type PropertySettingsProps = OptionsProps & { schema: readonly PropDef[]; names: LoadedNames };

export function PropertySettings(props: PropertySettingsProps) {
  const { p } = props;
  if (isOptionType(p.type)) return <Options {...props} />;
  switch (p.type) {
    case 'number':
      return (
        <PanelSection>
          <Display {...props} />
        </PanelSection>
      );
    case 'relation':
      return <Relation {...props} />;
    case 'backrelation':
      return <Backrelation {...props} />;
    case 'rollup':
      return <Rollup {...props} />;
    case 'formula':
      return <Formula {...props} />;
    case 'person':
      return <Person {...props} />;
  }
  return null;
}

/** A number as a figure, a bar or a ring, and what fills it. */
function Display({ p, finger, change }: PropertySettingsProps) {
  const drawn = p.numberDisplay === 'bar' || p.numberDisplay === 'ring';
  return (
    <>
      <Setting label={t('Display')} finger={finger}>
        <SelectSetting
          label={t('Display')}
          choices={[
            { key: 'plain', text: t('Number') },
            { key: 'bar', text: t('Progress bar') },
            { key: 'ring', text: t('Ring') },
          ]}
          value={[p.numberDisplay ?? 'plain']}
          placeholder=""
          finger={finger}
          labels={selectLabels()}
          onPick={(key) => change((now) => ({ ...now, numberDisplay: key as PropDef['numberDisplay'] }))}
        />
      </Setting>
      {drawn && (
        <Setting label={t('Full at')} finger={finger}>
          <SavedField
            label={t('Full at')}
            value={String(p.numberMax ?? 100)}
            finger={finger}
            refuse={(text) => (Number(text.replace(',', '.')) > 0 ? undefined : t('Enter a number above 0.'))}
            onSave={(text) => change((now) => ({ ...now, numberMax: Number(text.replace(',', '.')) }))}
          />
        </Setting>
      )}
    </>
  );
}

function Relation({ p, finger, change }: PropertySettingsProps) {
  const databases = useDatabases();
  return (
    <PanelSection>
      <Setting label={t('Links to')} finger={finger}>
        <SelectSetting label={t('Links to')} choices={databases} value={[relatedOf(p) ?? '']} placeholder={t('Choose a database')} finger={finger} labels={selectLabels()} onPick={(relationCollection) => change((now) => ({ ...now, relationCollection }))} />
      </Setting>
    </PanelSection>
  );
}

/** Which rows of another database point here. It needs the database and which
 *  of its relations does the pointing: there can be several. */
function Backrelation({ p, finger, change }: PropertySettingsProps) {
  const databases = useDatabases();
  const from = relatedOf(p);
  const relations = useSchemaOf(from).filter((x) => x.type === 'relation');
  return (
    <PanelSection>
      <Setting label={t('Rows from')} finger={finger}>
        <SelectSetting label={t('Rows from')} choices={databases} value={[from ?? '']} placeholder={t('Choose a database')} finger={finger} labels={selectLabels()} onPick={(backrelationCollection) => change((now) => ({ ...now, backrelationCollection, backrelationProp: '' }))} />
      </Setting>
      <Setting label={t('That point here via')} finger={finger}>
        <SelectSetting label={t('That point here via')} choices={asChoices(relations)} value={[p.backrelationProp ?? '']} placeholder={t('Choose a relation')} disabled={!from} finger={finger} labels={selectLabels()} onPick={(backrelationProp) => change((now) => ({ ...now, backrelationProp }))} />
      </Setting>
    </PanelSection>
  );
}

const AGGREGATES = (): SelectChoice[] => [
  { key: 'sum', text: t('Sum') },
  { key: 'count', text: t('Count') },
  { key: 'avg', text: t('Average') },
  { key: 'min', text: t('Minimum') },
  { key: 'max', text: t('Maximum') },
  { key: 'percent', text: t('Percent') },
];

const ALL_ROWS = 'all rows'; // no property's id: those have no spaces

function Rollup(props: PropertySettingsProps) {
  const { p, schema, names, finger, change } = props;
  const relations = schema.filter((x) => x.type === 'relation' || x.type === 'backrelation');
  const via = relations.find((x) => x.id === p.rollupRelation);
  const theirs = useSchemaOf(via && relatedOf(via));
  const where = theirs.find((x) => x.id === p.rollupWhereProp);
  const op = p.rollupWhereOp ?? 'is';
  const common = { finger, labels: selectLabels() };
  return (
    <PanelSection>
      <Setting label={t('Via relation')} finger={finger}>
        <SelectSetting {...common} label={t('Via relation')} choices={asChoices(relations)} value={[p.rollupRelation ?? '']} placeholder={t('Choose a relation')} onPick={(rollupRelation) => change((now) => ({ ...allRows(now), rollupRelation, rollupTarget: '' }))} />
      </Setting>
      <Setting label={t('Of property')} finger={finger}>
        <SelectSetting
          {...common}
          label={t('Of property')}
          choices={asChoices(theirs.filter((x) => !['rollup', 'formula', 'relation'].includes(x.type)))}
          value={[p.rollupTarget ?? '']}
          placeholder={t('Choose a property')}
          disabled={!via}
          onPick={(rollupTarget) => change((now) => ({ ...now, rollupTarget }))}
        />
      </Setting>
      <Setting label={t('Calculate')} finger={finger}>
        <SelectSetting {...common} label={t('Calculate')} choices={AGGREGATES()} value={[p.rollupAgg ?? 'sum']} placeholder="" onPick={(agg) => change((now) => ({ ...now, rollupAgg: agg as PropDef['rollupAgg'] }))} />
      </Setting>
      <Setting label={t('Only rows where')} finger={finger}>
        <SelectSetting
          {...common}
          label={t('Only rows where')}
          choices={[{ key: ALL_ROWS, text: t('All rows') }, ...asChoices(theirs.filter((x) => !COMPUTED.includes(x.type)))]}
          value={[p.rollupWhereProp || ALL_ROWS]}
          placeholder={t('All rows')}
          disabled={!via}
          onPick={(key) =>
            // Another property has other values: the condition starts over.
            change((now) => {
              const next = theirs.find((x) => x.id === key);
              if (!next) return allRows(now);
              return { ...allRows(now), rollupWhereProp: key, rollupWhereOp: conditions(next)[0], rollupWhereValue: next.type === 'checkbox' ? 'true' : '' };
            })
          }
        />
        {where && where.type !== 'checkbox' && (
          <SelectSetting
            {...common}
            label={t('Condition')}
            choices={conditions(where).map((o) => ({ key: o, text: opWords(o, where, 0) }))}
            value={[op]}
            placeholder=""
            onPick={(key) =>
              change((now) => {
                const next = { ...now, rollupWhereOp: key as PropDef['rollupWhereOp'] };
                // Options and groups are different lists, and "contains" takes
                // one value: the server reads none of a list there.
                if (isGroupOp(key as FilterOp) === isGroupOp(now.rollupWhereOp ?? 'is') && (key !== 'contains' || !now.rollupWhereValues?.length)) return next;
                const { rollupWhereValues: _, ...rest } = next;
                return { ...rest, rollupWhereValue: '' };
              })
            }
          />
        )}
        {where && takesValue(op) && <WhereValue p={p} where={where} op={op} names={names} finger={finger} change={change} />}
      </Setting>
      <Display {...props} />
    </PanelSection>
  );
}

/** Worked out when a row is read: the condition looks at what is stored. */
const COMPUTED: PropDef['type'][] = ['rollup', 'formula', 'backrelation', 'lastActivity'];

const allRows = ({ rollupWhereProp: _p, rollupWhereOp: _o, rollupWhereValue: _v, rollupWhereValues: _vs, ...p }: PropDef): PropDef => p;

/** What can be asked of a property. Several links, files or people are stored
 *  as a list, which equals no one value. */
const conditions = (where: PropDef): NonNullable<PropDef['rollupWhereOp']>[] => {
  if (['relation', 'files', 'checklist'].includes(where.type)) return ['is_not_empty', 'is_empty'];
  if (where.type === 'person' && where.personMultiple) return ['contains', 'is_empty', 'is_not_empty'];
  return ['is', 'is_not', 'contains', ...(where.type === 'status' ? (['group_is', 'group_is_not'] as const) : []), 'is_empty', 'is_not_empty'];
};

/** What the condition compares with. An option is offered by its name: what is
 *  stored is its id, and a typed name would match nothing. */
function WhereValue({ p, where, op, names, finger, change }: { p: PropDef; where: PropDef; op: FilterOp; names: LoadedNames; finger: boolean; change: ChangeProp }) {
  const held = p.rollupWhereValues?.length ? p.rollupWhereValues : p.rollupWhereValue ? [p.rollupWhereValue] : [];
  const set = (values: string[]) =>
    change(({ rollupWhereValues: _, ...now }) => (values.length > 1 || (isGroupOp(op) && values.length) ? { ...now, rollupWhereValue: '', rollupWhereValues: values } : { ...now, rollupWhereValue: values[0] ?? '' }));
  const toggle = (key: string) => set(held.includes(key) ? held.filter((x) => x !== key) : [...held, key]);
  const common = { label: t('Value'), value: held, placeholder: t('Choose a value'), finger, labels: selectLabels() };
  if (isGroupOp(op)) return <SelectSetting {...common} multiple choices={STATUS_GROUPS.map((g) => ({ key: g, text: groupName(g) }))} onPick={toggle} />;
  if (isOptionType(where.type)) {
    const choices = (where.options ?? []).map((o) => ({ key: o.id, text: o.name, content: <OptionChip kind="option" label={o.name} hue={optionHue(o.color)} /> }));
    return op === 'contains' ? <SelectSetting {...common} choices={choices} onPick={(key) => set([key])} /> : <SelectSetting {...common} multiple choices={choices} onPick={toggle} />;
  }
  if (where.type === 'person') {
    const people = [...names.people].sort((a, b) => compareText(a.name, b.name));
    return <SelectSetting {...common} choices={people.map((m) => ({ key: m.userId, text: m.name }))} onPick={(key) => set([key])} />;
  }
  if (where.type === 'checkbox') {
    // A box nobody ever ticked holds nothing, which is not "false": unchecked
    // is stored as "is not true".
    const checked = (op === 'is_not') === (held[0] === 'false');
    return (
      <SelectSetting
        {...common}
        value={[String(checked)]}
        choices={[
          { key: 'true', text: t('Checked') },
          { key: 'false', text: t('Unchecked') },
        ]}
        onPick={(key) => change(({ rollupWhereValues: _, ...now }) => ({ ...now, rollupWhereOp: key === 'true' ? 'is' : 'is_not', rollupWhereValue: 'true' }))}
      />
    );
  }
  return <SavedField label={t('Value')} hint={t('Value')} value={p.rollupWhereValue ?? ''} finger={finger} onSave={(text) => set(text ? [text] : [])} />;
}

function Formula(props: PropertySettingsProps) {
  const { p, schema, finger, change } = props;
  return (
    <PanelSection>
      <SavedField label={t('Formula')} hint={t('e.g. {price} * {qty} - {discount}', { price: '{price}', qty: '{qty}', discount: '{discount}' })} value={p.formula ?? ''} finger={finger} onSave={(formula) => change((now) => ({ ...now, formula }))} />
      <p className="m-0 text-xs text-text-muted">{t('Combine properties and numbers with + - * / and ( ). A property is written as its id in braces; add one here.')}</p>
      <SelectSetting
        label={t('Add a property to the formula')}
        choices={schema.filter((x) => x.id !== p.id).map((x) => ({ key: x.id, text: `${x.name}  {${x.id}}` }))}
        value={[]}
        placeholder={t('Add a property to the formula')}
        finger={finger}
        labels={selectLabels()}
        onPick={(id) => change((now) => ({ ...now, formula: `${now.formula ?? ''}{${id}}` }))}
      />
      <Display {...props} />
    </PanelSection>
  );
}

/** One person or several, and who can be picked at all. */
function Person({ p, names, finger, change }: PropertySettingsProps) {
  const pool = p.personPool ?? [];
  const people = [...names.people].sort((a, b) => compareText(a.name, b.name));
  return (
    <PanelSection>
      <Setting label={t('Several people')} finger={finger}>
        <Checkbox
          size={finger ? 'finger' : 'md'}
          align="start"
          checked={!!p.personMultiple}
          label={t('Several people')}
          onCheckedChange={(on) => change(({ personMultiple: _, ...now }) => (on ? { ...now, personMultiple: true } : now))}
        />
      </Setting>
      <Setting label={t('Who can be picked')} finger={finger}>
        <SelectSetting
          label={t('Who can be picked')}
          multiple
          choices={people.map((m) => ({ key: m.userId, text: m.name, content: <OptionChip kind="person" id={m.userId} label={m.name} picture={m.avatar || undefined} /> }))}
          value={pool}
          placeholder={t('Everybody')}
          finger={finger}
          labels={selectLabels()}
          onPick={(id) =>
            change(({ personPool, ...now }) => {
              const next = personPool?.includes(id) ? personPool.filter((x) => x !== id) : [...(personPool ?? []), id];
              return next.length ? { ...now, personPool: next } : now;
            })
          }
        />
      </Setting>
    </PanelSection>
  );
}
