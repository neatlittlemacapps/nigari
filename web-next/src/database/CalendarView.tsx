import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type MouseEvent, type MutableRefObject } from 'react';
import { cva } from 'class-variance-authority';
import { idList } from '../../../web/src/cellValue';
import { addMonths, calendarProp, dateMovedTo, monthOf, realDay, rowsByDay } from '../../../web/src/monthDays';
import type { PropDef, ViewDef } from '../../../web/src/types';
import type { Row } from '../api';
import { firstWeekday, formatDate, formatDay, formatMonth, formatNumber, todayString, weekdayNames } from '../format';
import { plural, t } from '../i18n';
import { Button } from '../ui/Button';
import { Calendar, type CalendarRow, type CalendarWords } from '../ui/Calendar';
import type { CardValue } from '../ui/Card';
import type { RowNaming, TableProps } from '../ui/Table';
import { EditorPanel, SavedField } from '../ui/ValueEditor';
import { PanelSection } from '../ui/PanelParts';
import { contentOf } from './cardContent';
import { optionHue } from './optionHue';
import type { DrawnRow } from './rowOrder';
import type { LoadedNames } from './useNames';

// A view as a calendar (spec 036, T031): its own chunk. Each row stands on the
// day of the view's date, coloured by its status; the rules are web/'s
// monthDays.ts. A row moves by its days, and keeps the time stored behind them
// (R6), dragged or from its menu, for which this holds the question to ask.
//
// Which month is open is this person's, and is not kept: a calendar opens on
// today.

/** What the screen around it asks of it. */
export type CalendarHandle = {
  /** Move to a date, from the row's menu, which was opened at `at`. */
  ask: (row: Row, at: HTMLElement) => void;
  /** What a new row is given: the chosen day on a phone, else today, or the
   *  first day of the month that is open. */
  values: () => Record<string, unknown> | undefined;
};

export type CalendarViewProps = {
  /** The database's name. */
  name: string;
  view: ViewDef;
  schema: PropDef[];
  names: LoadedNames;
  /** In the view's order. */
  rows: readonly DrawnRow[];
  /** Every row is here: until then nothing is said about how many. */
  complete: boolean;
  phone: boolean;
  /** In a document. */
  flush: boolean;
  canEdit: boolean;
  handle: MutableRefObject<CalendarHandle | null>;
  change: (row: string, prop: string, value: unknown) => void;
  onOpen: (row: Row, e: MouseEvent<HTMLAnchorElement>) => void;
  menu: TableProps<DrawnRow>['menu'];
  naming: RowNaming | undefined;
  /** The row that is open beside it. */
  current: string | undefined;
  onAdd?: (values: Record<string, unknown>) => void;
  /** Adds a date to the database that has none; for who may. */
  onAddDate?: () => void;
  empty: string;
};

/** Its status says most about a row; without one, what it is. */
const hueProp = (shown: readonly PropDef[]) => shown.find((p) => p.type === 'status') ?? shown.find((p) => p.type === 'select');

export default function CalendarView({ name, view, schema, names, rows, complete, phone, flush, canEdit, handle, change, onOpen, menu, naming, current, onAdd, onAddDate, empty }: CalendarViewProps) {
  const today = todayString();
  const [day, setDay] = useState(today);
  const prop = useMemo(() => calendarProp(view, schema), [view, schema]);
  const id = prop?.id ?? '';
  const { days, undated } = useMemo(() => rowsByDay(rows, (r) => r.props[id]), [rows, id]);
  const { hidden, filters } = view;
  const shown = useMemo(() => schema.filter((p) => !hidden?.includes(p.id)), [schema, hidden]);

  // ---- A new date, and a name for a row that stands on no day ----
  const root = useRef<HTMLDivElement>(null);
  const from = useRef<HTMLElement | null>(null);
  const [asking, setAsking] = useState<Row | null>(null);
  const move = useCallback((row: Row, to: string) => change(row.id, id, dateMovedTo(row.props[id], to)), [change, id]);
  useImperativeHandle(
    handle,
    () => ({
      ask: (row, at) => {
        from.current = at;
        setAsking(row);
      },
      // A view of one date gives a new row that date itself, and what is sent
      // here would win over it (mergePins).
      values: () => (id && !filters?.some((f) => f.property === id && f.op === 'is' && f.value) ? { [id]: phone || monthOf(day) !== monthOf(today) ? day : today } : undefined),
    }),
    [id, filters, phone, day, today],
  );
  /** The row went to another day: the focus follows it there. */
  const follow = useRef<string | null>(null);
  const followed = () => {
    const key = follow.current;
    follow.current = null;
    if (key) requestAnimationFrame(() => root.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(key)}"] a`)?.focus());
  };
  const rowMenu = useMemo(
    () =>
      menu && {
        label: menu.label,
        open: (row: DrawnRow, at: HTMLElement) => {
          from.current = at;
          menu.open(row, at);
        },
      },
    [menu],
  );
  // A row that is being named is in sight: a new one may stand in another
  // month, or on another day than a phone lists.
  const named = naming && rows.find((r) => r.id === naming.row);
  const namedOn = named && realDay(named.props[id]);
  useEffect(() => {
    if (namedOn) setDay((cur) => (phone || monthOf(cur) !== monthOf(namedOn) ? namedOn : cur));
  }, [naming?.row, namedOn, phone]);

  const by = useMemo(() => hueProp(shown), [shown]);
  const row = useCallback(
    (r: Row): CalendarRow => {
      const date = r.props[id];
      const timed = typeof date === 'string' && date.length > 10;
      // Its day is where it stands; the time, if it has one, is news.
      const content = contentOf(r, shown.filter((p) => p.id !== id || timed), names, { whole: true });
      const option = by && by.options?.find((o) => o.id === idList(r.props[by.id])[0] || o.id === r.props[by.id]);
      const { chips = [], facts = [] } = content;
      return {
        name: content.name,
        href: content.href,
        icon: content.icon,
        hue: option && optionHue(option.color),
        about: [timed && formatDay(date), option && `${by.name}: ${option.name}`, ...(r.tags ?? []).map((tag) => `#${tag}`)].filter(Boolean).join(', ') || undefined,
        line: chips.length + facts.length > 0 && (
          <div className="flex min-w-0 flex-wrap items-center gap-x-200 gap-y-100 text-xs text-text-muted">{[...chips, ...facts].map(said)}</div>
        ),
      };
    },
    [id, shown, names, by],
  );
  const words = useMemo<CalendarWords>(
    () => ({
      month: (d) => formatMonth(monthOf(d)),
      weekdays: weekdayNames(),
      previous: t('Previous month'),
      next: t('Next month'),
      today: t('Today'),
      number: (d) => formatNumber(Number(d.slice(8))),
      day: (d) => formatDate(d, true),
      marks: (d, n) => `${formatDate(d)}, ${plural(n, '{n} row', '{n} rows')}`,
      add: (d) => t('New on {date}', { date: formatDate(d) }),
      more: (n, d) => ({ text: t('{n} more', { n: formatNumber(n) }), label: t('{n} more on {date}', { n: formatNumber(n), date: formatDate(d) }) }),
      showMore: t('Show more'),
      none: t('Nothing on this day.'),
      done: t('Done'),
    }),
    [],
  );

  if (!prop) {
    return (
      <div className={note({ inset: phone && !flush })}>
        <p className="m-0">{onAddDate ? t('A calendar shows rows by date, and this database has no date property.') : t('This layout shows rows by date, and the database has no date property. Someone who can edit the database can add one.')}</p>
        {onAddDate && (
          <Button size={phone ? 'finger' : 'sm'} onClick={onAddDate}>
            {t('Add a date property')}
          </Button>
        )}
      </div>
    );
  }
  const asked = asking && (rows.find((r) => r.id === asking.id) ?? asking);
  const now = asked && realDay(asked.props[id]);
  return (
    <div ref={root} className={box({ inset: phone && !flush })}>
      <Calendar<DrawnRow>
        // Each view its own: a row in use belongs to one of them.
        key={view.id}
        label={`${name}: ${view.name}`}
        day={day}
        onDay={setDay}
        today={today}
        weekStart={firstWeekday()}
        words={words}
        rows={(d) => days.get(d) ?? NONE}
        rowKey={idOf}
        row={row}
        undated={complete ? { rows: undated, text: t('{n} without a date', { n: formatNumber(undated.length) }), title: t('Without a date') } : undefined}
        onOpen={onOpen}
        menu={rowMenu}
        naming={namedOn ? naming : undefined}
        current={current}
        add={onAdd && ((d) => onAdd({ [id]: d }))}
        move={canEdit ? move : undefined}
        empty={complete && !rows.length ? empty : undefined}
        finger={phone}
      />
      <EditorPanel open={!!asked} onClose={() => setAsking(null)} onClosed={followed} from={from} sheet={phone} label={t('Move to a date')} doneLabel={t('Done')} head={{ detail: asked?.title || t('Untitled') }}>
        {asked && (
          <PanelSection>
            <SavedField
              key={asked.id}
              first
              kind="date"
              label={prop.name}
              value={now ?? ''}
              finger={phone}
              onSave={(to) => {
                if (!to) return change(asked.id, id, null);
                // Not every browser keeps to the field's last day.
                if (!realDay(to)) return;
                move(asked, to);
                follow.current = asked.id;
                setDay(to);
              }}
              onEnter={() => setAsking(null)}
            />
          </PanelSection>
        )}
      </EditorPanel>
      <EditorPanel open={!!named && !namedOn} onClose={() => naming?.onClose()} from={from} sheet={phone} label={t('Rename')} doneLabel={t('Done')} head={{}}>
        {named && naming && (
          <PanelSection>
            <SavedField key={named.id} first label={naming.label} value={naming.value} finger={phone} onSave={naming.onSave} onEnter={naming.onClose} />
          </PanelSection>
        )}
      </EditorPanel>
    </div>
  );
}

const NONE: readonly DrawnRow[] = [];
const idOf = (r: Row) => r.id;
const box = cva('py-200', { variants: { inset: { true: 'px-400', false: '' } } });
const note = cva('flex flex-col items-start gap-200 py-300 text-sm text-text-muted', { variants: { inset: { true: 'px-400', false: '' } } });

const said = (v: CardValue) => (
  <span key={v.key} title={v.label} className="flex min-w-0 max-w-full items-center gap-100">
    {v.named && <span className="min-w-0 truncate">{v.label}</span>}
    <span className="flex min-w-0 max-w-full items-center">{typeof v.value === 'string' ? <span className="truncate">{v.value}</span> : v.value}</span>
  </span>
);
