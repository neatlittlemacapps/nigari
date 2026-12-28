import type { ReactNode } from 'react';
import { findPerson } from '../../../web/src/cellValue';
import { dayOf, NO_VALUE, periodKey, type GroupSettings } from '../../../web/src/rowGroups';
import { STATUS_GROUPS } from '../../../web/src/statusPick';
import type { PropDef } from '../../../web/src/types';
import type { Row } from '../api';
import { formatDay, formatMonth, formatNumber } from '../format';
import { t } from '../i18n';
import { groupName } from './EditableValue';
import { Value, type Names } from './Value';

// How a group's key (web/src/rowGroups.ts) reads in its header (spec 035,
// T032): the value as a cell shows it, or words where a group is no single
// value. `numbers`: the keys that are numbers, which a key does not say. As web/'s RowGroupHeader names them.

export function groupLabel(key: string, prop: PropDef, settings: GroupSettings, names: Names, numbers?: ReadonlySet<string>): { words: string; heading: ReactNode } {
  const plain = (words: string) => ({
    words,
    heading: (
      <span title={words} className="min-w-0 truncate text-sm font-button text-text-default">
        {words}
      </span>
    ),
  });
  if (key === NO_VALUE) return plain(t('No {name}', { name: prop.name }));
  switch (prop.type) {
    case 'checkbox':
      return plain(key === 'true' ? t('Checked') : t('Unchecked'));
    case 'date':
      return plain(periodWords(key, settings.period));
    case 'person': {
      const words = findPerson(key, names.people)?.name ?? key;
      return { words, heading: <Value prop={prop} value={key} names={names} line /> };
    }
    case 'relation': {
      const rows = names.rows(prop.relationCollection ?? '');
      const row = rows?.get(key);
      const words = row ? row.title || t('Untitled') : rows ? t('Row not shown') : '…';
      return { words, heading: <Value prop={prop} value={[key]} names={names} line /> };
    }
    case 'select':
    case 'multiselect':
    case 'status': {
      const group = settings.statusGroups && prop.type === 'status' ? STATUS_GROUPS.find((g) => g === key) : undefined;
      if (group) return plain(groupName(group));
      const words = prop.options?.find((o) => o.id === key)?.name ?? key;
      return { words, heading: <Value prop={prop} value={prop.type === 'multiselect' ? [key] : key} names={names} line /> };
    }
  }
  // What a formula or rollup came to: a number is worded as in its cells, and
  // text of digits, a year or a code, stays as it is.
  return plain(numbers?.has(key) ? formatNumber(Number(key)) : key);
}

/** Which keys of a formula's or rollup's groups are numbers. */
export function numberKeys(prop: PropDef, rows: readonly Row[] | null): ReadonlySet<string> | undefined {
  if (prop.type !== 'formula' && prop.type !== 'rollup') return undefined;
  return new Set(rows?.map((r) => r.props[prop.id]).filter((v) => typeof v === 'number').map(String));
}

function periodWords(key: string, period: string | undefined): string {
  if (period === 'year') return key;
  if (period === 'day') return formatDay(key);
  if (period !== 'week') return formatMonth(key);
  // A key kept from another period, or one an agent stored, is no week.
  if (!/^\d{4}-W\d{2}$/.test(key)) return key;
  const [year, week] = key.split('-W').map(Number);
  // Its Monday: the first day near there that rowGroups puts in that week.
  for (let d = -7; d <= 7; d++) {
    const day = dayOf(new Date(Date.UTC(year, 0, 1 + (week - 1) * 7 + d)).toISOString())!; // i18n-ok: arithmetic on numbers, no text is parsed
    if (periodKey(day, 'week') === key) return t('Week of {day}', { day: formatDay(day) });
  }
  return key;
}
