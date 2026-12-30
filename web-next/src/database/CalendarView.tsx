import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { addMonths, calendarProp, dateMovedTo, monthOf, realDay, rowsByDay } from '../../../web/src/monthDays';
import type { Row } from '../api';
import { firstWeekday, formatDate, formatMonth, formatNumber, todayString, weekdayNames } from '../format';
import { plural, t } from '../i18n';
import { Calendar, type CalendarWords } from '../ui/Calendar';
import { EditorPanel, SavedField } from '../ui/ValueEditor';
import { PanelSection } from '../ui/PanelParts';
import { DatedBox, NamePanel, NoDate, pinsDate, useDatedRow, useMenuFrom, type DatedViewProps } from './dated';
import type { DrawnRow } from './rowOrder';

// A view as a calendar (spec 036, T031): its own chunk. Each row stands on the
// day of the view's date, coloured by its status; the rules are web/'s
// monthDays.ts. A row moves by its days, and keeps the time stored behind them
// (R6), dragged or from its menu, for which this holds the question to ask.
//
// Which month is open is this person's, and is not kept: a calendar opens on
// today.

export type CalendarViewProps = DatedViewProps & { change: (row: string, prop: string, value: unknown) => void };

export default function CalendarView({ name, view, schema, names, rows, complete, phone, flush, canEdit, handle, change, onOpen, menu, naming, current, onAdd, onAddDate, empty }: CalendarViewProps) {
  const today = todayString();
  const [day, setDay] = useState(today);
  const prop = useMemo(() => calendarProp(view, schema), [view, schema]);
  const id = prop?.id ?? '';
  const { days, undated } = useMemo(() => rowsByDay(rows, (r) => r.props[id]), [rows, id]);
  const { hidden } = view;
  const shown = useMemo(() => schema.filter((p) => !hidden?.includes(p.id)), [schema, hidden]);

  // ---- A new date, and a name for a row that stands on no day ----
  const root = useRef<HTMLDivElement>(null);
  const { from, rowMenu } = useMenuFrom(menu);
  const [asking, setAsking] = useState<Row | null>(null);
  const move = useCallback((row: Row, to: string) => change(row.id, id, dateMovedTo(row.props[id], to)), [change, id]);
  const pinned = pinsDate(view, id);
  useImperativeHandle(
    handle,
    () => ({
      ask: (row, at) => {
        from.current = at;
        setAsking(row);
      },
      // The chosen day on a phone, else today, or the first day of the month
      // that is open.
      values: () => (id && !pinned ? { [id]: phone || monthOf(day) !== monthOf(today) ? day : today } : undefined),
    }),
    [id, pinned, phone, day, today, from],
  );
  /** The row went to another day: the focus follows it there. */
  const follow = useRef<string | null>(null);
  const followed = () => {
    const key = follow.current;
    follow.current = null;
    if (key) requestAnimationFrame(() => root.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(key)}"] a`)?.focus());
  };
  // A row that is being named is in sight: a new one may stand in another
  // month, or on another day than a phone lists.
  const named = naming && rows.find((r) => r.id === naming.row);
  const namedOn = named && realDay(named.props[id]);
  useEffect(() => {
    if (namedOn) setDay((cur) => (phone || monthOf(cur) !== monthOf(namedOn) ? namedOn : cur));
  }, [naming?.row, namedOn, phone]);

  const dates = useMemo(() => [id], [id]);
  const row = useDatedRow(shown, names, dates);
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

  if (!prop) return <NoDate says={t('A calendar shows rows by date, and this database has no date property.')} inset={phone && !flush} phone={phone} onAddDate={onAddDate} />;
  const asked = asking && (rows.find((r) => r.id === asking.id) ?? asking);
  const now = asked && realDay(asked.props[id]);
  return (
    <DatedBox inset={phone && !flush}>
      <div ref={root}>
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
      </div>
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
      <NamePanel named={namedOn ? undefined : named || undefined} naming={naming} from={from} phone={phone} />
    </DatedBox>
  );
}

const NONE: readonly DrawnRow[] = [];
const idOf = (r: Row) => r.id;
