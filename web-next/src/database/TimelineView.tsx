import { useCallback, useImperativeHandle, useMemo, useState } from 'react';
import { daysBetween, monthOf, realDay } from '../../../web/src/monthDays';
import { barDragged, barFrom, barOf, barWrites, timelineProps, type Bar } from '../../../web/src/timelineBars';
import type { TimelineScale } from '../../../web/src/timelineScale';
import type { Row } from '../api';
import { firstWeekday, formatDate, formatDay, formatMonth, formatNumber, formatTick, todayString } from '../format';
import { t } from '../i18n';
import { PanelSection, Setting } from '../ui/PanelParts';
import { Timeline, type TimelineProps, type TimelineWords } from '../ui/Timeline';
import { EditorPanel, SavedField } from '../ui/ValueEditor';
import { DatedBox, NamePanel, NoDate, pinsDate, useDatedRow, useMenuFrom, type DatedViewProps } from './dated';
import type { DrawnRow } from './rowOrder';

// A view as a timeline (spec 036, T036 and T037): its own chunk. Each row is a
// bar from the view's start date to its end date, coloured by its status; the
// rules are web/'s timelineBars.ts. A bar moves by its days and keeps the times
// stored behind them, and its two dates go in one request (R6).
//
// The scale is the view's, for everyone (#822). Who may not change the view
// changes it for themselves, until they leave.

export type TimelineViewProps = DatedViewProps & {
  /** Several values of a row, in one request. */
  give: (row: string, values: Record<string, unknown>) => void;
  /** Saves the scale on the view; for who may. */
  onScale?: (scale: TimelineScale) => void;
};

export default function TimelineView({ name, view, schema, names, rows, complete, phone, flush, canEdit, handle, give, onOpen, menu, naming, current, onAdd, onAddDate, empty, onScale }: TimelineViewProps) {
  const today = todayString();
  const { start, end } = useMemo(() => timelineProps(view, schema), [view, schema]);
  const ids = useMemo(() => ({ start: start?.id ?? '', end: end?.id }), [start, end]);
  const bar = useCallback((r: Row) => barOf(r.props[ids.start], ids.end && r.props[ids.end]), [ids]);
  const { dated, undated } = useMemo(() => {
    const dated: DrawnRow[] = [];
    const undated: DrawnRow[] = [];
    for (const r of rows) (bar(r) ? dated : undated).push(r);
    return { dated, undated };
  }, [rows, bar]);
  const { hidden } = view;
  const shown = useMemo(() => schema.filter((p) => !hidden?.includes(p.id)), [schema, hidden]);
  const dates = useMemo(() => (ids.end ? [ids.start, ids.end] : [ids.start]), [ids]);
  const row = useDatedRow(shown, names, dates);
  const [mine, setMine] = useState<{ view: string; scale: TimelineScale } | null>(null);

  // ---- Other dates, and a name for a row that has no bar ----
  const { from, rowMenu } = useMenuFrom(menu);
  const [asking, setAsking] = useState<{ row: Row; ends: boolean } | null>(null);
  /** The row whose dates were just changed there: it is brought in sight. */
  const [show, setShow] = useState<{ row: string } | undefined>();
  const put = useCallback(
    (r: Row, next: Bar) => {
      const values = barWrites(ids, r.props, bar(r), next);
      if (Object.keys(values).length) give(r.id, values);
    },
    [ids, bar, give],
  );
  const pinned = pinsDate(view, ids.start);
  useImperativeHandle(
    handle,
    () => ({
      ask: (row, at, what) => {
        from.current = at;
        setAsking({ row, ends: what === 'ends' });
      },
      values: () => (ids.start && !pinned ? { [ids.start]: today } : undefined),
    }),
    [ids, pinned, today, from],
  );
  const words = useMemo<TimelineWords>(() => {
    const span = (a: string, b: string) => (a === b ? a : t('{from} to {to}', { from: a, to: b }));
    return {
      period: (a, b) => span(formatMonth(monthOf(a)), formatMonth(monthOf(b))),
      tick: (d, scale) => formatTick(d, scale === 'month'),
      span: (a, b) => span(formatDay(a), formatDay(b)),
      add: (d) => t('New on {date}', { date: formatDate(d) }),
      scale: t('Scale'),
      scales: { day: t('Day'), week: t('Week'), month: t('Month') },
      today: t('Today'),
      name: t('Name'),
      showMore: t('Show more'),
      done: t('Done'),
    };
  }, []);
  const move = useMemo<TimelineProps<DrawnRow>['move']>(
    () => (canEdit ? { ends: !!ids.end, drag: (r, part, by) => barDragged(bar(r)!, part, by, r.props[ids.start], ids.end && r.props[ids.end]), to: put } : undefined),
    [canEdit, ids, bar, put],
  );

  if (!start) return <NoDate says={t('A timeline shows rows by date, and this database has no date property.')} inset={phone && !flush} phone={phone} onAddDate={onAddDate} />;
  const named = naming && rows.find((r) => r.id === naming.row);
  const asked = asking && (rows.find((r) => r.id === asking.row.id) ?? asking.row);
  const now = asked && bar(asked);
  const close = () => setAsking(null);
  /** One end on another day; not past the other one. */
  const endTo = (part: 'from' | 'to', to: string): Bar | null => {
    if (!asked || !now) return null;
    const next = barDragged(now, part, daysBetween(now[part], to), asked.props[ids.start], ids.end && asked.props[ids.end]);
    return next[part] === to ? next : null;
  };
  const field = (part: 'from' | 'to', prop: { id: string; name: string }, alone: boolean) => (
    <SavedField
      key={`${asked!.id} ${part}`}
      first={part === 'from'}
      kind="date"
      label={prop.name}
      value={realDay(asked!.props[prop.id]) ?? ''}
      finger={phone}
      refuse={(to) => (!alone && now && realDay(to) && !endTo(part, to) ? t('The end cannot be before the start.') : undefined)}
      onSave={(to) => {
        if (!to) return give(asked!.id, { [prop.id]: null });
        // Not every browser keeps to the field's last day.
        if (!realDay(to)) return;
        if (part === 'to' && !now) give(asked!.id, { [prop.id]: to });
        else put(asked!, alone || !now ? barFrom(to, now, ids.end && asked!.props[ids.end]) : endTo(part, to)!);
        setShow({ row: asked!.id });
      }}
      onEnter={close}
    />
  );
  return (
    <DatedBox inset={phone && !flush}>
      <Timeline<DrawnRow>
        // Each view its own: a row in use belongs to one of them.
        key={view.id}
        label={`${name}: ${view.name}`}
        today={today}
        weekStart={firstWeekday()}
        // Who may change the view again sees the view's.
        scale={!onScale && mine?.view === view.id ? mine.scale : view.timelineScale}
        onScale={onScale ?? ((scale) => setMine({ view: view.id, scale }))}
        words={words}
        rows={dated}
        rowKey={idOf}
        row={row}
        bar={bar as (r: Row) => Bar}
        undated={complete ? { rows: undated, text: t('{n} without a date', { n: formatNumber(undated.length) }), title: t('Without a date') } : undefined}
        onOpen={onOpen}
        menu={rowMenu}
        naming={named && bar(named) ? naming : undefined}
        current={current}
        show={show}
        add={onAdd && ((d) => onAdd({ [ids.start]: d }))}
        move={move}
        empty={complete && !rows.length ? empty : undefined}
        finger={phone}
      />
      <EditorPanel open={!!asked} onClose={close} from={from} sheet={phone} label={asking?.ends ? t('Change start and end') : t('Move to a date')} doneLabel={t('Done')} head={{ detail: asked?.title || t('Untitled') }}>
        {asked && (
          <PanelSection>
            {asking.ends && end ? (
              <>
                <Setting label={start.name} finger={phone}>
                  {field('from', start, false)}
                </Setting>
                <Setting label={end.name} finger={phone}>
                  {field('to', end, false)}
                </Setting>
              </>
            ) : (
              field('from', start, true)
            )}
          </PanelSection>
        )}
      </EditorPanel>
      <NamePanel named={named && !bar(named) ? named : undefined} naming={naming} from={from} phone={phone} />
    </DatedBox>
  );
}

const idOf = (r: Row) => r.id;
