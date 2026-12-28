import type { ReactNode } from 'react';
import { cva } from 'class-variance-authority';
import { contactKind, isBlank, needsLabel, planCard, type ContactKind } from '../../../web/src/cardLayout';
import { idList, linkTarget } from '../../../web/src/cellValue';
import { fileListItems, readFiles } from '../../../web/src/filesValue';
import { dayOf } from '../../../web/src/rowGroups';
import type { PropDef } from '../../../web/src/types';
import type { Row } from '../api';
import { daysUntil, formatDay, formatMoment, formatNumber } from '../format';
import { plural, t } from '../i18n';
import { pagePath } from '../router';
import type { CardContent, CardValue } from '../ui/Card';
import { OptionChip } from '../ui/OptionChip';
import { SymbolGlyph } from '../ui/SymbolGlyph';
import type { LoadedNames } from './useNames';
import { hasValue, Value } from './Value';

// What a row says on a card (spec 036, T013; out of BoardView.tsx since T025,
// for the gallery): which values, and in which order, by what a property is
// and not by its place in the schema (web/'s cardLayout.ts). All of it is
// drawn to be read, a link or a file by its name: the card is the link.

/** `whole`: all of it is there to be read, as in a gallery. Nothing is left
 *  for "+2 more", nothing passes for filler ("none"), a contact is its words
 *  and not a sign, and what points at the row shows too. */
export function contentOf(row: Row, shown: readonly PropDef[], names: LoadedNames, { comments = 0, whole = false }: { comments?: number; whole?: boolean } = {}): CardContent {
  const filled = shown.filter((p) => (whole || !isBlank(row.props[p.id])) && hasValue(p, row.props[p.id]));
  const plan = planCard(filled, (p) => ({ def: p, value: row.props[p.id] }));
  const value = (p: PropDef, named: boolean): CardValue => ({ key: p.id, label: p.name, value: read(p, row.props[p.id], names), named });
  const overflow = plan.overflow.map((p) => value(p, true));
  const facts: CardValue[] = [
    ...plan.facts.map((p) => value(p, needsLabel(p, plan.facts.length))),
    ...plan.notes.map((p) => value(p, false)),
    ...(whole ? overflow : []),
    ...plan.people.map((p) => value(p, false)),
    ...plan.contacts.map((p) => (whole ? value(p, false) : contact(p, row.props[p.id]))),
  ];
  if (comments > 0) {
    const label = plural(comments, '{n} open comment', '{n} open comments');
    facts.push({ key: ' comments', label, value: <Sign d={BUBBLE} label={label} text={formatNumber(comments)} /> });
  }
  const back = whole ? filled.filter((p) => p.type === 'backrelation') : [];
  return {
    name: row.title || t('Untitled'),
    href: pagePath(row.id),
    icon: row.icon ? <SymbolGlyph value={row.icon} /> : undefined,
    chips: [...[...plan.chips, ...back].flatMap((p) => chipsOf(p, row.props[p.id], names)), ...tagsOf(row)],
    facts,
    rest: overflow.length && !whole ? { more: t('+{n} more', { n: formatNumber(overflow.length) }), less: t('less'), values: overflow } : undefined,
  };
}

/** A row's tags, a chip each. */
export const tagsOf = (row: Row): CardValue[] => (row.tags ?? []).map((tag) => ({ key: ` tag ${tag}`, label: t('Tags'), value: <OptionChip kind="option" hue="gray" label={`#${tag}`} /> }));

/** One for each option or row, so that they wrap on the card. */
function chipsOf(p: PropDef, value: unknown, names: LoadedNames): CardValue[] {
  const one = (part: unknown, id: string): CardValue => ({ key: `${p.id} ${id}`, label: p.name, value: <Value prop={p} value={part} names={names} line /> });
  if (p.type !== 'multiselect' && p.type !== 'relation' && p.type !== 'backrelation') return [one(value, '')];
  return [...new Set(idList(value))].map((id) => one([id], id));
}

const day = cva('truncate', { variants: { tone: { plain: '', late: 'text-danger', soon: 'text-data-orange-strong' } } });

/** A value to be read on a card, in its small text. */
function read(p: PropDef, value: unknown, names: LoadedNames): ReactNode {
  switch (p.type) {
    case 'person':
    case 'checklist':
      return <Value prop={p} value={value} names={names} line />;
    case 'checkbox':
      return value === true ? t('Checked') : t('Unchecked');
    case 'date': {
      const on = dayOf(value);
      if (typeof value !== 'string' || !on) return on ? formatDay(on) : String(value);
      const left = daysUntil(on);
      return <span className={day({ tone: left === null || left > 1 ? 'plain' : left < 0 ? 'late' : 'soon' })}>{formatDay(value)}</span>;
    }
    case 'files': {
      const [first, ...others] = fileListItems(readFiles(value));
      return others.length ? `${first.name} ${t('+{count}', { count: others.length })}` : first.name;
    }
    case 'lastActivity': {
      const { at = '', by } = value as { at?: string; by?: string };
      return by ? `${formatMoment(at)} · ${by}` : formatMoment(at);
    }
    case 'number':
    case 'rollup':
    case 'formula':
      if (p.numberDisplay === 'bar' || p.numberDisplay === 'ring') return <Value prop={p} value={value} names={names} line />;
      return typeof value === 'number' ? formatNumber(value) : String(value);
    case 'url':
      return linkWords(value);
    default:
      return String(value);
  }
}

const linkWords = (value: unknown) => linkTarget(String(value).trim()).label || String(value);

const BUBBLE = 'M4 5h16v11H10l-4 4v-4H4z';
const CONTACTS: Record<ContactKind, string> = {
  mail: 'M3 6h18v12H3zM3 7l9 7 9-7',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2',
  address: 'M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11zM12 7.5v5M9.5 10h5',
  link: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1',
};

/** A sign that something is there; what, is its name. */
const Sign = ({ d, label, text }: { d: string; label: string; text?: string }) => (
  <span role="img" aria-label={label} className="flex items-center gap-50">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-button-icon-size-sm">
      <path d={d} />
    </svg>
    {text}
  </span>
);

function contact(p: PropDef, value: unknown): CardValue {
  const words = p.type === 'url' ? linkWords(value) : String(value);
  const label = `${p.name}: ${words}`;
  return { key: p.id, label, value: <Sign d={CONTACTS[contactKind(p, value)]} label={label} /> };
}
