import { NO_VALUE, OTHER, type AggGroup, type ChartAgg } from '../../../web/src/chartLayout';
import { STATUS_GROUPS } from '../../../web/src/statusPick';
import type { PropDef } from '../../../web/src/types';
import { formatDay, formatNumber, formatTick } from '../format';
import { t } from '../i18n';
import { groupName } from './EditableValue';

// What a chart says (spec 036, T041), as the current frontend's does: a
// group's name in the reader's language, a value, and what is drawn. The
// server names options, people and pages; the other words are the app's.

/** What the groups come from. */
export type Grouping = { prop: PropDef | undefined; period: string | undefined; byStatus: boolean };

export function groupWords(g: Pick<AggGroup, 'key' | 'label' | 'missing'>, { prop, period, byStatus }: Grouping): string {
  if (g.key === OTHER) return t('Other');
  if (g.key === NO_VALUE) return t('No value');
  if (prop?.type === 'checkbox') return g.key === 'true' ? t('Checked') : t('Unchecked');
  if (prop?.type === 'date') return periodWords(g.key, period);
  const status = byStatus && STATUS_GROUPS.find((x) => x === g.key);
  if (status) return groupName(status);
  if (g.missing) return t('{name} (deleted)', { name: g.label || g.key });
  return g.label || t('Untitled');
}

/** Short, as it stands under a bar. */
function periodWords(key: string, period: string | undefined): string {
  if (period === 'year') return key;
  if (period === 'day') return formatDay(key);
  if (period === 'week') {
    const [year, week] = key.split('-W');
    return t('Week {week}, {year}', { week: Number(week), year });
  }
  return /^\d{4}-\d{2}$/.test(key) ? formatTick(`${key}-01`, true) : key;
}

export const valueWords = (value: number | null) => (value === null ? '—' : formatNumber(value, 2));

export function amountWords(agg: ChartAgg, of: PropDef | undefined): string {
  const prop = of?.name ?? '';
  switch (agg) {
    case 'sum':
      return t('Sum of {prop}', { prop });
    case 'avg':
      return t('Average of {prop}', { prop });
    case 'min':
      return t('Minimum of {prop}', { prop });
    case 'max':
      return t('Maximum of {prop}', { prop });
    default:
      return t('Count all');
  }
}

export function captionWords(agg: ChartAgg, of: PropDef | undefined, by: PropDef | undefined): string {
  if (!by) return amountWords(agg, of);
  const words = { prop: of?.name ?? '', group: by.name };
  switch (agg) {
    case 'sum':
      return t('Sum of {prop} by {group}', words);
    case 'avg':
      return t('Average of {prop} by {group}', words);
    case 'min':
      return t('Minimum of {prop} by {group}', words);
    case 'max':
      return t('Maximum of {prop} by {group}', words);
    default:
      return t('Count of rows by {group}', words);
  }
}
