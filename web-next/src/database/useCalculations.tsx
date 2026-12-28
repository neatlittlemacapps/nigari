import { useCallback, type ReactNode } from 'react';
import type { PropDef, ViewDef } from '../../../web/src/types';
import { calcsFor, columnFigure, defaultCalc, VIEW_CALC_TYPES, type ViewCalc } from '../../../web/src/viewCalcs';
import type { Row } from '../api';
import { formatDay, formatNumber } from '../format';
import { plural, t } from '../i18n';
import { Menu, MenuItem, MenuSeparator, MenuSubmenu } from '../ui/Menu';
import type { TableFoot, TableProps } from '../ui/Table';
import { LEAD, NAME } from '../ui/tableGrid';
import type { Config } from './useDatabase';
import { reason } from './unsent';
import { useMenu } from './useMenu';

// The figures under a table's columns and the menu that chooses them (spec
// 035, T033; plan R3, D4), also from a heading's own (useProperties.tsx): one choice for each column of a view, for everyone,
// which the whole table and each of its groups show.

export type CalculationsOptions = {
  view: ViewDef | undefined;
  /** The checkbox that leads the rows, and the columns. */
  lead: PropDef | undefined;
  columns: PropDef[];
  phone: boolean;
  /** May change the view for everyone. */
  maySave: boolean;
  changeView: Config['changeView'];
  onSay: (text: string) => void;
};

export type Calculations = {
  /** The figures over these rows; undefined where every column is set to
   *  none (FR-004). In a group, the property it is grouped by says nothing
   *  unasked: the header has it already. */
  foot: (rows: readonly Row[], groupedBy?: PropDef) => TableFoot | undefined;
  /** The choices a column has, for its heading's menu; null for a property
   *  the table does not show. */
  choices: (p: PropDef, close: () => void) => ReactNode;
  box: ReactNode;
  table: Pick<TableProps<Row>, 'calculate'>;
};

/** The choice a column has, when it is one its type can show. */
const chosenOf = (view: ViewDef | undefined, p: PropDef) => calcsFor(p.type).find((c) => c === view?.calcs?.[p.id]);

export function useCalculations({ view, lead, columns, phone, maySave, changeView, onSay }: CalculationsOptions): Calculations {
  const foot = useCallback(
    (rows: readonly Row[], groupedBy?: PropDef): TableFoot | undefined => {
      const all = lead ? [lead, ...columns] : columns;
      if (all.length > 0 && all.every((p) => chosenOf(view, p) === 'none')) return undefined;
      const out: Record<string, ReactNode> = { [NAME]: plural(rows.length, '{n} row', '{n} rows') };
      for (const p of columns) {
        const chosen = chosenOf(view, p);
        const text = p.id === groupedBy?.id && !chosen ? '' : figure(rows, p, chosen);
        if (text) out[p.id] = text;
      }
      if (lead) out[LEAD] = leadFigure(rows, lead, chosenOf(view, lead), phone);
      return out;
    },
    [view, lead, columns, phone],
  );

  const menu = useMenu<string | null>();
  const byKey = (key: string) => (key === LEAD ? lead : columns.find((p) => p.id === key));
  const label = (key: string) => t('Calculate {name}', { name: byKey(key)?.name ?? '' });
  const items = (p: PropDef, close: () => void) => {
    const now = chosenOf(view, p) ?? defaultCalc(p.type);
    const all = calcsFor(p.type);
    const own = all.findIndex((c) => VIEW_CALC_TYPES[c]);
    return all.map((c, i) => [
      i === own && <MenuSeparator key="line" />,
      <MenuItem
        key={c}
        icon={null}
        label={CALC_LABELS[c]()}
        checked={c === now}
        onClick={() => {
          close();
          if (view) changeView(view.id, (stored) => ({ calcs: { ...stored.calcs, [p.id]: c } })).catch((err) => onSay(reason(err)));
        }}
      />,
    ]);
  };
  const column = menu.for ? byKey(menu.for) : undefined;
  const box = (
    <Menu {...menu.menu} sheet={phone} label={menu.for ? label(menu.for) : t('Calculate')} title={menu.for ? label(menu.for) : t('Calculate')} backLabel={t('Back')}>
      {column
        ? items(column, () => menu.close())
        : // A phone's line of figures is every column's: which one comes first.
          (lead ? [lead, ...columns] : columns).map((p) => (
            <MenuSubmenu key={p.id} id={p.id} icon={null} label={`${p.name}: ${CALC_LABELS[chosenOf(view, p) ?? defaultCalc(p.type)]()}`}>
              {items(p, () => menu.close())}
            </MenuSubmenu>
          ))}
    </Menu>
  );
  const any = maySave && (columns.length > 0 || !!lead);
  return {
    foot,
    choices: (p, close) => (p.id === lead?.id || columns.some((c) => c.id === p.id) ? items(p, close) : null),
    box,
    table: any ? { calculate: { text: t('Calculate'), hint: t('Choose what is calculated'), label, open: menu.show } } : {},
  };
}

const CALC_LABELS: Record<ViewCalc, () => string> = {
  none: () => t('None'),
  count: () => t('Count'),
  filled: () => t('Filled'),
  empty: () => t('Empty'),
  percent_filled: () => t('Percent filled'),
  sum: () => t('Sum'),
  avg: () => t('Average'),
  min: () => t('Minimum'),
  max: () => t('Maximum'),
  earliest: () => t('Earliest'),
  latest: () => t('Latest'),
};

/** The leading checkbox's: how many are ticked, as web/ counts it. Its column
 *  has room for a number alone; a phone says what it counts. */
function leadFigure(rows: readonly Row[], prop: PropDef, chosen: ViewCalc | undefined, phone: boolean): string {
  const f = columnFigure(rows.map((r) => r.props[prop.id]), prop.type, chosen ?? 'filled');
  if (!f) return '';
  if (phone && chosen && chosen !== 'filled') return figure(rows, prop, chosen);
  return f.calc === 'percent_filled' ? t('{n}%', { n: formatNumber(f.value) }) : String(typeof f.value === 'number' ? formatNumber(f.value) : f.value);
}

/** A column's foot. The two nobody has to choose read as in web/ ("Σ 12",
 *  "3 filled"); the others name themselves. */
function figure(rows: readonly Row[], prop: PropDef, chosen?: string): string {
  const f = columnFigure(rows.map((r) => r.props[prop.id]), prop.type, chosen);
  if (!f) return '';
  // A day for earliest and latest, a number for the rest.
  const value = typeof f.value === 'string' ? formatDay(f.value) : formatNumber(f.value);
  switch (f.calc) {
    case 'earliest':
      return t('Earliest {value}', { value });
    case 'latest':
      return t('Latest {value}', { value });
    case 'sum':
      return `Σ ${value}`;
    case 'filled':
      return t('{n} filled', { n: value });
    case 'count':
      return t('Count {value}', { value });
    case 'empty':
      return t('{n} empty', { n: value });
    case 'percent_filled':
      return t('{n}% filled', { n: value });
    case 'avg':
      return t('Average {value}', { value });
    case 'min':
      return t('Minimum {value}', { value });
    case 'max':
      return t('Maximum {value}', { value });
  }
}
