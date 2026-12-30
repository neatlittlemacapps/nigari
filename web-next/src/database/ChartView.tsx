import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { cva } from 'class-variance-authority';
import { chartSettingsFor, groupable, numberProps, ROW_GROUP } from '../../../web/src/chartDefaults';
import { groupFilter } from '../../../web/src/chartGroups';
import { isHidden, layoutChart, MAX_DRAWN, MAX_EACH_ROW, OTHER, type AggGroup, type ChartKind, type DrawnGroup } from '../../../web/src/chartLayout';
import { groupColourTokens, readInk } from '../../../web/src/chartTheme';
import type { PictureParts } from '../../../web/src/savePicture';
import { STATUS_GROUPS } from '../../../web/src/statusPick';
import type { Filter, PropDef, ViewDef } from '../../../web/src/types';
import type { ChartRequest } from '../api';
import { MenuIcon } from '../editor/menuIcons';
import { compareText, formatNumber, todayString } from '../format';
import { plural, t } from '../i18n';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Chart, ChartFrame, ChartNumber, ChartTable, type ChartHandle, type ChartPart } from '../ui/Chart';
import { ChartSave } from './ChartSave';
import { ChartSettings } from './ChartSettings';
import { amountWords, captionWords, groupWords, valueWords, type Grouping } from './chartWords';
import { groupName } from './EditableValue';
import { useNumbers } from './useNumbers';

// A view as a chart (spec 036, T041 to T043): its own chunk, with Chart.js.
//
// The server counts (useNumbers.ts), web/'s chartLayout.ts decides what is
// drawn of it and in which order, and ui/Chart draws, so a stored chart shows
// what it shows in the current frontend. The rows behind a group are the
// view's own, with one filter more: useDatabaseTable asks for them, and its
// list draws them (`list`), so they are renamed, changed and opened as in any
// other view.

export type ChartViewProps = {
  /** The database's id. */
  id: string;
  view: ViewDef;
  schema: PropDef[];
  /** The view's, as this person has them. */
  filters: readonly Filter[];
  phone: boolean;
  /** Where it stands has an edge of its own: a document, a wide screen. */
  flush: boolean;
  /** Changes the view for everyone; for who may. */
  change?: (make: (now: ViewDef) => Partial<ViewDef>) => void;
  /** The rows behind a group are asked for by these; null: none are. */
  onBehind: (filters: Filter[] | null) => void;
  /** Those rows. */
  list: ReactNode;
  /** Opens the one row a bar stands for. */
  openRow: (row: string) => void;
  onSay: (text: string) => void;
  onNote: (text: string) => void;
};

/** What the numbers come from: drawn as they were asked for, until the next
 *  ones are here. A group of the old ones means nothing in the new grouping. */
type Asked = Pick<ViewDef, 'chartKind' | 'groupBy' | 'groupPeriod' | 'agg' | 'aggProp' | 'statusGroups'>;

/** What its settings come to, with the database's properties. */
function readChart(view: Asked, schema: readonly PropDef[]) {
  const kind: ChartKind = view.chartKind ?? 'bar';
  const eachRow = kind !== 'number' && view.groupBy === ROW_GROUP;
  const prop = kind === 'number' ? undefined : schema.find((p) => p.id === view.groupBy);
  const agg = view.agg ?? 'count';
  return {
    kind,
    agg,
    eachRow,
    of: agg === 'count' ? undefined : schema.find((p) => p.id === view.aggProp),
    grouping: { prop, period: prop?.type === 'date' ? view.groupPeriod ?? 'month' : undefined, byStatus: !!view.statusGroups && prop?.type === 'status' } satisfies Grouping,
    /** Drawn by a property that is not there. */
    missing: kind !== 'number' && !eachRow && !prop,
  };
}

const says = cva('m-0 flex flex-col items-start gap-200 py-300 text-sm text-text-muted');

export default function ChartView({ id, view: stored, schema, filters, phone, flush, change, onBehind, list, openRow, onSay, onNote }: ChartViewProps) {
  // A kind there is nothing to draw with yet. The server would refuse it, and
  // a number saved in its place would be a chart nobody chose: it is kept here
  // and answered with what to add, and saved once the database has that.
  const [wish, setWish] = useState<ChartKind | null>(null);
  useEffect(() => {
    if (!wish || !change || chartSettingsFor(wish, schema, stored).chartKind !== wish) return;
    change((now) => chartSettingsFor(wish, schema, now));
    setWish(null);
  }, [wish, schema, stored, change]);
  const view = useMemo(() => (wish ? { ...stored, chartKind: wish } : stored), [stored, wish]);
  const wanted = readChart(view, schema);

  const today = todayString();
  const { chartSort, hiddenGroups } = view;
  const ask = useMemo<ChartRequest | null>(() => {
    const { kind, agg, eachRow, grouping, missing } = readChart(view, schema);
    if (missing) return null;
    return {
      groupBy: kind === 'number' ? '' : view.groupBy ?? '',
      period: grouping.period,
      aggregate: agg,
      aggregateProp: agg === 'count' ? undefined : view.aggProp,
      filters: [...filters],
      statusGroups: grouping.byStatus || undefined,
      today,
      // Of each row the server sends the bars that are drawn, and the rest as
      // one: not every row of a large database.
      ...(eachRow && { limit: kind === 'donut' ? MAX_DRAWN : MAX_EACH_ROW, sort: chartSort ?? 'auto', hidden: hiddenGroups ?? [] }),
    };
  }, [view, schema, filters, today, chartSort, hiddenGroups]);
  const { answer, failed, reload } = useNumbers<Asked>(id, ask, view);

  const from = answer && !answer.current ? answer.for : view;
  const { kind, agg, eachRow, of, grouping } = useMemo(() => readChart(from, schema), [from, schema]);
  const { prop, byStatus } = grouping;
  const style = view.chartStyle ?? {};
  const palette = style.palette ?? 'auto';
  const result = answer?.result;
  const { showZero, showEmpty } = view;
  const layout = useMemo(() => {
    if (!result) return null;
    const zero = () => {
      if (!showZero || !prop) return undefined;
      if (prop.type === 'checkbox') return ['true', 'false'].map((key) => ({ key, label: key }));
      if (byStatus) return STATUS_GROUPS.map((g) => ({ key: g as string, label: groupName(g) }));
      return prop.options?.map((o) => ({ key: o.id, label: o.name }));
    };
    return layoutChart({ result, kind, agg, sort: chartSort, hidden: hiddenGroups, showEmpty, zeroOptions: zero(), isDate: prop?.type === 'date', eachRow }, compareText);
  }, [result, kind, agg, chartSort, hiddenGroups, showEmpty, showZero, prop, byStatus, eachRow]);
  const groups = layout?.state === 'ok' ? layout.drawn : NO_GROUPS;
  const tokens = useMemo(() => groupColourTokens(groups, palette, prop, eachRow && kind !== 'donut'), [groups, palette, prop, eachRow, kind]);
  const words = useCallback((g: Pick<AggGroup, 'key' | 'label' | 'missing'>) => groupWords(g, grouping), [grouping]);

  // ---- The rows behind a group ----
  const [chosen, setChosen] = useState<{ key: string; ask: string } | null>(null);
  const asked = JSON.stringify([id, ask]);
  // Another grouping, or other filters, make it another group. Else it is the
  // group as it is drawn now: another order or a hidden group changes what
  // Other holds, and one that is hidden has no rows to list.
  const behind = (chosen?.ask === asked && groups.find((g) => g.key === chosen.key)) || null;
  const close = () => setChosen(null);
  useEffect(() => {
    if (chosen && !behind) setChosen(null);
  }, [chosen, behind]);
  const more = behind && prop ? JSON.stringify(groupFilter(prop.id, prop.type, grouping.period, behind.keys, byStatus)) : null;
  // Before it is seen: the list never stands under another group's name.
  useLayoutEffect(() => {
    onBehind(more ? (JSON.parse(more) as Filter[] | null) : null);
    return () => onBehind(null);
  }, [more, onBehind]);
  const choose = (key: string) => {
    if (eachRow) return openRow(key);
    setChosen(behind?.key === key ? null : { key, ask: asked });
  };

  const parts = useMemo(
    () =>
      groups.map((g, i): ChartPart => ({
        key: g.key,
        label: words(g),
        value: g.value,
        text: valueWords(g.value),
        token: tokens[i],
        // The rows folded into one bar are no row to open.
        hint: eachRow ? (g.key === OTHER ? undefined : t('Click to open')) : t('Click to view data'),
      })),
    [groups, tokens, words, eachRow],
  );

  // ---- Around the chart ----
  const [asTable, setAsTable] = useState(false);
  const figure = useRef<HTMLElement>(null);
  const chart = useRef<ChartHandle>(null);
  const caption = eachRow ? t('{prop} of each row', { prop: of?.name ?? '' }) : captionWords(agg, of, prop);
  const height = style.height ?? 'medium';
  const legend = kind === 'donut' || kind === 'line' ? style.legend ?? 'bottom' : 'bottom';
  const centre = kind === 'donut' && style.center !== false && layout && layout.total !== null ? { value: valueWords(layout.total), label: style.centerLabel || t('Total') } : undefined;
  const picture = (): PictureParts | null => {
    const el = figure.current;
    if (!el || layout?.state !== 'ok' || wanted.missing) return null;
    const { colours, text, muted, font, fontSize } = readInk(el, tokens);
    const plot = kind === 'number' ? null : chart.current?.plot() ?? null;
    if (kind !== 'number' && !plot) return null;
    return {
      plot: plot?.canvas ?? null,
      width: plot?.width ?? el.clientWidth,
      height: plot?.height ?? 0,
      title: kind === 'number' ? style.title || caption : caption,
      number: kind === 'number' ? valueWords(groups[0]?.value ?? null) : undefined,
      legend: kind === 'number' || legend === 'none' ? [] : parts.map((p, i) => ({ label: p.label, value: p.text, colour: colours[i] })),
      centre,
      caption: style.caption,
      ink: { text, muted, font, fontSize },
      token: (name) => getComputedStyle(el).getPropertyValue(name).trim(),
    };
  };

  const size = phone ? 'finger' : 'sm';
  let body: ReactNode;
  if (wanted.missing) {
    body = (
      <p className={says()}>
        {groupable(schema).length === 0 && numberProps(schema).length === 0
          ? t('This database has nothing to group by. Add a select, multi-select, person, checkbox, date or relation property, or a number property to show each row.')
          : t('The property this chart groups by no longer exists. Choose another in the chart settings.')}
      </p>
    );
  } else if (!layout) {
    body = !failed && (
      <p role="status" className={says()}>
        {t('Loading…')}
      </p>
    );
  } else if (layout.state === 'empty') {
    body = <p className={says()}>{t('There is nothing to chart: no rows match.')}</p>;
  } else if (layout.state === 'all-hidden') {
    body = (
      <div className={says()}>
        <p className="m-0">{t('Every group of this chart is hidden.')}</p>
        {change && (
          <Button size={size} onClick={() => change(() => ({ hiddenGroups: [], showEmpty: true }))}>
            {t('Show all')}
          </Button>
        )}
      </div>
    );
  } else if (kind === 'number') {
    body = <ChartNumber title={style.title || caption} value={valueWords(groups[0]?.value ?? null)} height={height} />;
  } else {
    body = (
      <Chart
        ref={chart}
        shape={kind}
        parts={parts}
        height={height}
        partsLabel={t('Groups in this chart')}
        values={style.labels ? valueWords : undefined}
        legend={legend}
        centre={centre}
        chosen={eachRow ? undefined : behind?.key ?? null}
        onChoose={choose}
        finger={phone}
      />
    );
  }

  const several = !!prop && (prop.type === 'multiselect' || prop.type === 'relation' || (prop.type === 'person' && !!prop.personMultiple));
  const largest = layout?.largest;
  const notes = wanted.missing
    ? []
    : [
        layout?.state === 'ok' &&
          kind !== 'number' && {
            key: 'sum',
            text: [
              eachRow ? plural(groups.length, '{n} bar', '{n} bars', { n: formatNumber(groups.length) }) : plural(groups.length, '{n} group', '{n} groups', { n: formatNumber(groups.length) }),
              largest && t('largest: {label}, {value}', { label: words(largest), value: valueWords(largest.value) }),
            ]
              .filter(Boolean)
              .join(' · '),
          },
        style.caption && { key: 'caption', text: style.caption },
        !!result?.leftOut &&
          of && {
            key: 'left',
            text: plural(result.leftOut, '{n} row has no number in {prop} and is left out.', '{n} rows have no number in {prop} and are left out.', { n: formatNumber(result.leftOut), prop: of.name }),
          },
        several && { key: 'several', text: t('A row with several values is counted under each of them.') },
      ].filter((n): n is { key: string; text: string } => !!n);

  const inRows = kind !== 'number' && !wanted.missing;
  const behindName = behind && words(behind);
  return (
    <ChartFrame
      ref={figure}
      caption={wanted.missing ? view.name : caption}
      flush={flush}
      notes={notes}
      actions={
        <>
          {inRows && <Button emphasis="low" size={size} icon={<MenuIcon fn="chartTable" />} label={t('Show as table')} pressed={asTable} onClick={() => setAsTable(!asTable)} />}
          <ChartSave name={view.name} phone={phone} picture={picture} onSay={onSay} onNote={onNote} />
          {change && (
            <ChartSettings
              view={view}
              schema={schema}
              groups={kind === 'number' || eachRow || wanted.missing || !result ? [] : result.groups.map((g) => ({ key: g.key, words: words(g), shown: !isHidden(g.key, hiddenGroups, showEmpty) }))}
              phone={phone}
              change={change}
              onWish={setWish}
            />
          )}
        </>
      }
      below={
        <>
          {failed && (
            <div className="flex items-center gap-200">
              <Alert>{failed}</Alert>
              <Button size={size} onClick={reload}>
                {t('Try again')}
              </Button>
            </div>
          )}
          {asTable && inRows && layout && layout.state !== 'empty' && (
            <ChartTable
              caption={caption}
              head={[eachRow ? t('Row') : prop?.name ?? '', amountWords(agg, of), t('Rows')]}
              rows={layout.all.map((g) => ({ key: g.key, name: g.hidden ? `${words(g)} ${t('(hidden)')}` : words(g), value: valueWords(g.value), rows: formatNumber(g.rows), hidden: g.hidden }))}
            />
          )}
          {behindName !== null && (
            <section aria-label={t('Rows in {group}', { group: behindName })} className="flex min-w-0 flex-col gap-100">
              <div className="flex items-center gap-200">
                <h2 className="m-0 mr-auto min-w-0 text-md font-button break-words text-text-default">{t('Rows in {group}', { group: behindName })}</h2>
                <Button
                  size={size}
                  emphasis="low"
                  onClick={() => {
                    close();
                    // This button goes: back to the part it was opened from.
                    figure.current?.querySelector<HTMLElement>('[role=group] [aria-pressed=true]')?.focus();
                  }}
                >
                  {t('Close')}
                </Button>
              </div>
              {list}
            </section>
          )}
        </>
      }
    >
      {body}
    </ChartFrame>
  );
}

const NO_GROUPS: DrawnGroup[] = [];
