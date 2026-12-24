import { useRef, useState } from 'react';
import { findPerson } from '../../../web/src/cellValue';
import { isReadableDay, resolveSmartDate } from '../../../web/src/format';
import { groupPick, pickedGroup, STATUS_GROUPS } from '../../../web/src/statusPick';
import type { Filter, FilterOp, PropDef, StatusGroup } from '../../../web/src/types';
import { compareText, formatDay, formatNumber, formatRelativeDay, sentenceCase, todayString } from '../format';
import { t } from '../i18n';
import { Button } from '../ui/Button';
import { OptionChip } from '../ui/OptionChip';
import { SymbolGlyph } from '../ui/SymbolGlyph';
import { ChoiceEditor, LiveField, type Choice, type ChoiceGroup } from '../ui/ValueEditor';
import { groupName } from './EditableValue';
import { isBlank, isGroupOp, opOf, takesSeveral, takesValue, valuesOf, withValues } from './filters';
import { optionHue } from './optionHue';
import type { LoadedNames } from './useNames';

// A filter in words, and what its value is changed with (spec 035, T028): the
// choosers a value has in a table's cell, for the values a condition compares
// against.

/** The condition in web/'s words. Several values make "is" "is any of". */
export function opWords(op: FilterOp, prop: PropDef, count: number): string {
  const date = prop.type === 'date';
  switch (op) {
    case 'is':
      return count > 1 ? t('is any of') : t('is');
    case 'is_not':
      return count > 1 ? t('is none of') : t('is not');
    case 'contains':
      return t('contains');
    case 'gt':
      return date ? t('after') : t('greater than');
    case 'lt':
      return date ? t('before') : t('less than');
    case 'between':
      return t('between');
    case 'is_empty':
      return t('is empty');
    case 'is_not_empty':
      return t('is not empty');
    case 'group_is':
      return t('Group is');
    case 'group_is_not':
      return t('Group is not');
  }
}

const targetOf = (prop: PropDef) => (prop.type === 'relation' ? prop.relationCollection : prop.type === 'backrelation' ? prop.backrelationCollection : undefined);

/** One stored value as a person reads it. */
function valueWords(value: string, op: FilterOp, prop: PropDef, names: LoadedNames): string {
  if (isGroupOp(op)) return STATUS_GROUPS.includes(value as StatusGroup) ? groupName(value as StatusGroup) : value;
  if (op === 'contains') return value;
  switch (prop.type) {
    case 'select':
    case 'multiselect':
    case 'status':
      return prop.options?.find((o) => o.id === value)?.name ?? value;
    case 'checkbox':
      return value === 'true' ? t('Checked') : value === 'false' ? t('Unchecked') : value;
    case 'person':
      return findPerson(value, names.people)?.name ?? value;
    case 'relation':
    case 'backrelation': {
      // A row this person may not see is never named, as in the table.
      const row = names.rows(targetOf(prop) ?? '')?.get(value);
      return row ? row.title || t('Untitled') : '…';
    }
    case 'date':
      return formatRelativeDay(value) ?? formatDay(value);
    case 'number':
      return value.trim() !== '' && Number.isFinite(Number(value)) ? formatNumber(Number(value)) : value;
    default:
      return value;
  }
}

/** What a chip says after its property's name; nothing while it is blank. */
export function filterWords(f: Filter, prop: PropDef, names: LoadedNames): string {
  if (isBlank(f)) return '';
  const op = opOf(f);
  const values = valuesOf(f).map((v) => valueWords(v, op, prop, names));
  if (!takesValue(op)) return opWords(op, prop, 0);
  if (op === 'between') return t('between {from} and {to}', { from: values[0] ?? '…', to: f.value2 ? valueWords(f.value2, op, prop, names) : '…' });
  const said = values.join(', ');
  if (isGroupOp(op)) return `${opWords(op === 'group_is' ? 'is' : 'is_not', prop, values.length)} ${t('{name} (group)', { name: said })}`;
  return `${opWords(op, prop, values.length)} ${said}`;
}

const more = (n: number) => t('{n} more. Type to find one.', { n: formatNumber(n) });

type ListProps = { prop: PropDef; names: LoadedNames; me: string; held: string[] };

/** The options, people or rows a property's value is one of. */
function choicesOf({ prop, names, me, held }: ListProps): ChoiceGroup[] {
  if (prop.type === 'person') {
    const pool = prop.personPool?.length ? new Set(prop.personPool) : null;
    const choices: Choice[] = names.people
      .filter((p) => !pool || pool.has(p.userId))
      .map((p) => {
        const label = p.userId === me ? t('{name} (me)', { name: p.name }) : p.name;
        return { key: p.userId, text: label, checked: held.some((h) => !!findPerson(h, [p])), content: <OptionChip kind="person" id={p.userId} label={label} picture={p.avatar || undefined} /> };
      })
      .sort((a, b) => Number(b.key === me) - Number(a.key === me) || compareText(a.text, b.text));
    for (const h of held) if (!findPerson(h, names.people)) choices.unshift({ key: h, text: h, checked: true, content: <OptionChip kind="person" id={h} label={h} /> });
    return [{ choices }];
  }
  if (prop.type === 'relation' || prop.type === 'backrelation') {
    const rows = names.rows(targetOf(prop) ?? '');
    const choices = [...(rows ?? [])].map(([key, r]) => {
      const text = r.title || t('Untitled');
      return { key, text, checked: held.includes(key), content: <OptionChip kind="row" label={text} symbol={r.icon ? <SymbolGlyph value={r.icon} /> : undefined} /> };
    });
    return [{ choices }];
  }
  const options = prop.options ?? [];
  const choice = (o: (typeof options)[number]): Choice => ({ key: o.id, text: o.name, checked: held.includes(o.id), content: <OptionChip kind="option" label={o.name} hue={optionHue(o.color)} /> });
  if (prop.type !== 'status') return [{ choices: options.map(choice) }];
  return [
    ...STATUS_GROUPS.map((g) => ({ label: groupName(g), choices: options.filter((o) => o.group === g).map(choice) })),
    { choices: options.filter((o) => !o.group || !STATUS_GROUPS.includes(o.group)).map(choice) },
  ];
}

const nothing = (prop: PropDef, names: LoadedNames) => {
  if (prop.type === 'person') return t('No members');
  const target = targetOf(prop);
  if (prop.type === 'relation' || prop.type === 'backrelation') return !target ? t('No target') : names.rows(target) ? t('No rows') : t('Loading…');
  return t('No options');
};

/** Ticked or not: two buttons, as nothing is to be searched. */
function Ticked({ held, finger, onPick }: { held: string[]; finger: boolean; onPick: (value: string) => void }) {
  const button = (value: string, label: string) => (
    <Button emphasis="low" size={finger ? 'finger' : 'sm'} pressed={held.includes(value)} onClick={() => onPick(value)}>
      {label}
    </Button>
  );
  return (
    <div className="flex flex-wrap gap-100">
      {button('true', t('Checked'))}
      {button('false', t('Unchecked'))}
    </div>
  );
}

/** The relative days a list offers, web/'s; any other is typed. */
const DAYS = ['today', 'yesterday', 'tomorrow', 'today-7d', 'today-30d', 'today-1M', 'today-3M', 'today-1Y', 'today+7d', 'today+1M'];
const sameDay = (a: string, b: string) => a.toLowerCase().replace(/ /g, '') === b.toLowerCase().replace(/ /g, '');

/** A day: a date, or one counted from today, which moves along with it. */
function DayValue({ value, finger, onChange }: { value: string; finger: boolean; onChange: (value: string) => void }) {
  const today = todayString();
  const exact = /^\d{4}-\d{2}-\d{2}/.test(value) || !value;
  const listed = exact || !isReadableDay(value) || DAYS.some((d) => sameDay(d, value)) ? DAYS : [value, ...DAYS];
  const choices = listed.map((d) => {
    const text = sentenceCase(formatRelativeDay(d) ?? d);
    return {
      key: d,
      text,
      checked: !exact && sameDay(d, value),
      content: (
        <span className="flex gap-150">
          {text}
          <span className="text-text-muted">{formatDay(resolveSmartDate(d, today) ?? '')}</span>
        </span>
      ),
    };
  });
  return (
    <>
      <LiveField kind="date" label={t('Date')} value={exact ? value.slice(0, 10) : ''} finger={finger} onChange={onChange} />
      <ChoiceEditor
        label={t('Counted from today')}
        groups={[{ choices }]}
        multiple={false}
        searchLabel={t('Or a day such as today-2w')}
        empty={t('Unknown relative day. Try today-1M.')}
        more={more}
        finger={finger}
        onPick={onChange}
        create={{ label: (typed) => t('Use “{name}”', { name: typed }), onCreate: (typed) => onChange(typed.replace(/ /g, '')), first: false, takes: (typed) => resolveSmartDate(typed, today) !== null }}
      />
    </>
  );
}

function DayRange({ from, to, finger, onChange }: { from: string; to: string; finger: boolean; onChange: (from: string, to: string) => void }) {
  const [end, setEnd] = useState<'from' | 'to'>(from && !to ? 'to' : 'from');
  // The picks and what a field still saves as it goes count from the newest.
  const now = useRef({ from, to });
  now.current = { from, to };
  const words = (v: string) => (v ? (formatRelativeDay(v) ?? formatDay(v)) : '…');
  const size = finger ? 'finger' : 'sm';
  return (
    <>
      <div className="flex flex-wrap gap-100">
        <Button emphasis="low" size={size} pressed={end === 'from'} onClick={() => setEnd('from')}>
          {t('From: {day}', { day: words(from) })}
        </Button>
        <Button emphasis="low" size={size} pressed={end === 'to'} onClick={() => setEnd('to')}>
          {t('To: {day}', { day: words(to) })}
        </Button>
      </div>
      <DayValue
        key={end}
        value={end === 'from' ? from : to}
        finger={finger}
        onChange={(day) => {
          now.current = { ...now.current, [end]: day };
          onChange(now.current.from, now.current.to);
        }}
      />
    </>
  );
}

export type FilterValueProps = { filter: Filter; prop: PropDef; names: LoadedNames; me: string; finger: boolean; onChange: (next: Filter) => void };

export function FilterValue({ filter, prop, names, me, finger, onChange }: FilterValueProps) {
  const op = opOf(filter);
  const held = valuesOf(filter);
  const now = useRef(filter);
  now.current = filter;
  if (!takesValue(op)) return null;
  const one = (value: string) => onChange(withValues(filter, value ? [value] : [], prop));
  const toggle = (value: string) => onChange(withValues(filter, held.includes(value) ? held.filter((v) => v !== value) : [...held, value], prop));
  const shared = { label: prop.name, finger, more, searchLabel: t('Search…') };

  if (isGroupOp(op)) {
    const choices = STATUS_GROUPS.map((g) => ({ key: g, text: groupName(g), checked: held.includes(g), content: <span>{groupName(g)}</span> }));
    return <ChoiceEditor {...shared} multiple groups={[{ choices }]} empty={t('No options')} onPick={toggle} />;
  }
  if (takesSeveral(prop, op)) return <ChoiceEditor {...shared} multiple groups={choicesOf({ prop, names, me, held })} empty={nothing(prop, names)} onPick={toggle} />;
  if (prop.type === 'person' && op !== 'contains') {
    return (
      <ChoiceEditor
        {...shared}
        multiple={false}
        groups={choicesOf({ prop, names, me, held })}
        searchLabel={t('Search or type a name…')}
        empty={nothing(prop, names)}
        // Picked again, the one it holds is taken away.
        onPick={(id) => one(held.some((h) => h === id || findPerson(h, names.people)?.userId === id) ? '' : id)}
        create={{ label: (name) => t('Use “{name}”', { name }), onCreate: one, first: false }}
      />
    );
  }
  if (prop.type === 'checkbox') return <Ticked held={held} finger={finger} onPick={(v) => one(held.includes(v) ? '' : v)} />;
  if (prop.type === 'date') {
    if (op !== 'between') return <DayValue value={held[0] ?? ''} finger={finger} onChange={one} />;
    return <DayRange from={filter.value} to={filter.value2 ?? ''} finger={finger} onChange={(value, value2) => onChange({ property: filter.property, op, value, ...(value2 ? { value2 } : {}) })} />;
  }
  const kind = prop.type === 'number' || op === 'between' ? 'number' : 'text';
  if (op === 'between') {
    // Both fields may save as the panel goes: each on top of the other's.
    const range = (part: { value?: string; value2?: string }) => {
      const { value2, ...rest } = { ...now.current, ...part };
      now.current = { property: rest.property, op, value: rest.value, ...(value2 ? { value2 } : {}) };
      onChange(now.current);
    };
    return (
      <div className="flex gap-100">
        <LiveField first kind={kind} label={t('From')} hint={t('From')} value={filter.value} finger={finger} onChange={(value) => range({ value })} />
        <LiveField kind={kind} label={t('To')} hint={t('To')} value={filter.value2 ?? ''} finger={finger} onChange={(value2) => range({ value2 })} />
      </div>
    );
  }
  return <LiveField first kind={kind} label={prop.name} hint={t('Value')} value={held[0] ?? ''} finger={finger} onChange={one} />;
}

/** The one value of a quick filter: an option, a whole group of a status, a
 *  person, a row, ticked or not. A pick is one value, in both frontends. */
export function QuickValue({ prop, pick, names, me, finger, onPick }: { prop: PropDef; pick: string; names: LoadedNames; me: string; finger: boolean; onPick: (value: string) => void }) {
  const toggle = (value: string) => onPick(value === pick ? '' : value);
  const held = pick && !pickedGroup(pick) ? [pick] : [];
  if (prop.type === 'checkbox') return <Ticked held={held} finger={finger} onPick={toggle} />;
  const whole: ChoiceGroup[] =
    prop.type === 'status' ? [{ label: t('Groups'), choices: STATUS_GROUPS.map((g) => ({ key: groupPick(g), text: groupName(g), checked: pick === groupPick(g), content: <span>{groupName(g)}</span> })) }] : [];
  return <ChoiceEditor label={prop.name} multiple={false} finger={finger} more={more} searchLabel={t('Search…')} groups={[...whole, ...choicesOf({ prop, names, me, held })]} empty={nothing(prop, names)} onPick={toggle} />;
}
