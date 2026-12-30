import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import { plural, t } from '../i18n';
import { Button } from '../ui/Button';
import ListView from './ListView';
import ChartFigure, { groupLabel, type ChartFigureProps } from './ChartFigure';
import type { Filter, PropDef, PropOption, ViewDef } from '../types';
import { chartByGroup } from '../statusGroups';
import type { AggResult, DrawnGroup } from '../chartLayout';
import { groupFilter } from '../chartGroups';
import { ROW_GROUP } from '../chartDefaults';
import { MAX_DRAWN, MAX_EACH_ROW, OTHER } from '../chartLayout';

// A database drawn as a chart (spec 004). Loaded lazily with Chart.js, so the
// main bundle does not carry the library (SC-006): CollectionView imports this
// file through React.lazy.
//
// This part talks to the server. The numbers come from POST …/aggregate,
// computed over exactly the rows the same filters list; ChartFigure draws
// them. The rows behind a selected group are the ordinary rows query with one
// more filter (chartGroups.ts), so the list holds as many rows as the bar says.

type Row = { id: string; title: string; icon: string; props: Record<string, unknown>; tags?: string[] };

const DRILL_LIMIT = 200;

export interface ChartViewProps {
  collectionId: string;
  /** The view as shown: an embed's own filters already merged in (#26). */
  view: ViewDef;
  schema: PropDef[];
  /** The view's finished filters, as the rows query takes them. */
  filters: Filter[];
  today: string;
  /** Moves when the database's rows or views changed elsewhere: redraw. */
  reloadKey: number;
  onUpdateView?: (patch: Partial<ViewDef>) => void;
  tagColors: Record<string, string>;
  onNavigate: (id: string) => void;
  /** Opens a row the way the view opens rows (Open pages in); Each row's bars
   *  use it. */
  onOpenRow?: (id: string) => void;
  /** Hears every answer the chart draws, for the settings' list of groups;
   *  null while the chart groups by something else than the last one did. */
  onResult?: (r: AggResult | null) => void;
  /** The table alternative, when the settings panel switches it. */
  showTable?: boolean;
  /** For "Save chart as": filled by the figure. */
  pictureRef?: ChartFigureProps['pictureRef'];
  onOpenInNewTab?: (id: string) => void;
  /** Absent for someone who may only read the rows: every cell then draws
   *  its read-only face (#1118). */
  onSetProp?: (rowId: string, propId: string, value: unknown) => void;
  onSetOptions: (propId: string, options: PropOption[]) => void;
}

/** What a view's groups are, in one string: two views that give the same one
 *  read a group's key the same way. */
function chartGrouping(view: ViewDef, schema: PropDef[]): string {
  if (view.chartKind === 'number') return 'number'; // one group of all rows, whatever it was grouped by before
  const prop = schema.find((p) => p.id === view.groupBy);
  return JSON.stringify([view.groupBy ?? '', prop?.type ?? '', prop?.type === 'date' ? view.groupPeriod ?? 'month' : '', chartByGroup(view, prop)]);
}

export default function ChartView(props: ChartViewProps) {
  const { collectionId, view, schema, filters, today, reloadKey } = props;
  const kind = view.chartKind ?? 'bar';
  const agg = view.agg ?? 'count';
  const groupProp = kind === 'number' ? undefined : schema.find((p) => p.id === view.groupBy);
  const period = groupProp?.type === 'date' ? view.groupPeriod ?? 'month' : undefined;
  const byGroup = chartByGroup(view, groupProp);

  // The numbers, with what they were grouped by. The last ones stay drawn until
  // the next are there, and by then the view may group by something else:
  // another chart's tab, another property in the settings. Read with those
  // settings a status's "todo" was taken for a month, and the view was an
  // error (#1629).
  const [answer, setAnswer] = useState<{ grouping: string; result: AggResult } | null>(null);
  const resultRef = useRef<AggResult | null>(null);
  const [error, setError] = useState('');
  // A picked group belongs to the question it was picked in.
  const [picked, setPicked] = useState<{ key: string; group: DrawnGroup } | null>(null);

  // What to ask the server. Everything is sent explicitly rather than by view
  // id, so a setting changed in the panel redraws before it is saved, and an
  // embed's own filters replace the view's.
  const eachRow = kind !== 'number' && view.groupBy === ROW_GROUP;
  const missingGrouping = kind !== 'number' && !groupProp && !eachRow;
  const request = useMemo(
    () => ({
      groupBy: kind === 'number' ? '' : view.groupBy ?? '',
      period,
      aggregate: agg,
      aggregateProp: agg === 'count' ? undefined : view.aggProp,
      filters: filters.map((f) => ({ property: f.property, op: f.op, value: f.value, values: f.values, value2: f.value2 })),
      statusGroups: byGroup || undefined,
      today,
      // Each row asks for the bars it draws (#277): the server folds the rest
      // into Other, in the chart's order and without its hidden rows, rather
      // than sending every row of a large database to be folded here.
      ...(eachRow
        ? { limit: kind === 'donut' ? MAX_DRAWN : MAX_EACH_ROW, sort: view.chartSort ?? 'auto', hidden: view.hiddenGroups ?? [] }
        : {}),
    }),
    [kind, view.groupBy, period, byGroup, agg, view.aggProp, filters, today, eachRow, view.chartSort, view.hiddenGroups],
  );
  // With the grouping in it: a property that changes its type can ask the same
  // of the server and still name its groups differently.
  const grouping = chartGrouping(view, schema);
  const requestKey = JSON.stringify([grouping, request]);
  const behind = !!answer && answer.grouping !== grouping && !missingGrouping;
  // The settings the numbers were last drawn with: numbers that are behind are
  // still drawn with these.
  const drawnWith = useRef({ view, schema });
  if (!behind && !missingGrouping) drawnWith.current = { view, schema };
  // Neither the settings' list of groups nor "Save chart as" may take the last
  // chart for this one.
  const { onResult, pictureRef } = props;
  useLayoutEffect(() => {
    if (!behind) return;
    onResult?.(null);
    if (pictureRef) pictureRef.current = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [behind, grouping]);
  const selected = picked?.key === requestKey ? picked.group : null;
  const setSelected = (group: DrawnGroup | null) => setPicked(group && { key: requestKey, group });

  useEffect(() => {
    if (missingGrouping) return;
    let live = true;
    api
      .aggregate(collectionId, request)
      .then((r) => {
        if (!live) return;
        // A reload that brings the same numbers keeps the answer it had, so
        // nothing below it lays the chart out again (#368).
        const kept = resultRef.current && JSON.stringify(resultRef.current) === JSON.stringify(r) ? resultRef.current : r;
        resultRef.current = kept;
        setAnswer({ grouping, result: kept });
        onResult?.(kept);
        setError('');
      })
      .catch((e: Error) => {
        // The last chart stays: a time-limit sentence over an empty frame
        // tells less than the same sentence under the numbers it had. Not the
        // chart of another grouping: that would stand here as this one.
        if (!live) return;
        setAnswer((a) => (a?.grouping === grouping ? a : null));
        setError(e.message);
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collectionId, requestKey, reloadKey, missingGrouping]);

  // A changed grouping or filter makes the selected group a different one.
  useEffect(() => setPicked(null), [requestKey]);

  // ---- the rows behind a group (FR-006) ----
  const [drill, setDrill] = useState<{ rows: Row[]; total: number } | null>(null);
  useEffect(() => {
    setDrill(null);
    if (!selected || !groupProp) return;
    const extra = groupFilter(groupProp.id, groupProp.type, period, selected.keys, chartByGroup(view, groupProp));
    if (!extra) return;
    let live = true;
    void api
      .collectionRows(collectionId, { filters: [...request.filters, ...extra], limit: DRILL_LIMIT, today })
      .then((res) => {
        if (live) setDrill({ rows: res.rows.map((r) => ({ id: r.id, title: r.title, icon: r.icon, props: r.props || {}, tags: r.tags ?? [] })), total: res.total });
      })
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, requestKey]);

  const name = selected ? groupLabel(selected, groupProp, period, byGroup) : '';
  return (
    <ChartFigure
      view={behind ? drawnWith.current.view : view}
      schema={behind ? drawnWith.current.schema : schema}
      result={missingGrouping ? null : (answer?.result ?? null)}
      error={error}
      selectedKey={selected?.key ?? null}
      // Each row: a bar is one row, and selecting it opens that row the way a
      // row opens anywhere (Open pages in) instead of listing a list of one
      // (FR-030). "Other" has no single row to open.
      // While the numbers are behind neither does anything: a group of the last
      // chart is no group of this one, and its hidden groups are not this one's.
      onSelect={behind ? undefined : eachRow ? (g) => g && g.key !== OTHER && (props.onOpenRow ?? props.onNavigate)(g.key) : setSelected}
      onUpdateView={behind ? undefined : props.onUpdateView}
      showTable={props.showTable}
      pictureRef={behind ? undefined : pictureRef}
    >
      {selected && (
        <section className="chart-rows" aria-label={t('Rows in {group}', { group: name })}>
          <div className="chart-rows-head">
            <span>
              {name} · {plural(drill?.total ?? selected.rows, '{n} row', '{n} rows')}
            </span>
            <Button size="sm" emphasis="low" onClick={() => setSelected(null)}>
              {t('Close')}
            </Button>
          </div>
          {drill && drill.total > drill.rows.length && (
            <p className="chart-note">{t('Showing the first {n} of {total}.', { n: drill.rows.length, total: drill.total })}</p>
          )}
          {drill ? (
            <ListView
              rows={drill.rows}
              schema={schema}
              emptyLabel={t('No rows.')}
              tagColors={props.tagColors}
              onNavigate={props.onNavigate}
              onOpenInNewTab={props.onOpenInNewTab}
              onSetProp={props.onSetProp}
              onSetOptions={props.onSetOptions}
            />
          ) : (
            <p className="chart-state">{t('Loading…')}</p>
          )}
        </section>
      )}
    </ChartFigure>
  );
}
