import { useRef, useState } from 'react';
import { chartSettingsFor, eachRowValue, groupable, numberProps, ROW_GROUP } from '../../../web/src/chartDefaults';
import type { ChartKind } from '../../../web/src/chartLayout';
import type { ChartStyle, PropDef, ViewDef } from '../../../web/src/types';
import { MenuIcon } from '../editor/menuIcons';
import { formatNumber } from '../format';
import { t } from '../i18n';
import { Button } from '../ui/Button';
import { Checkbox } from '../ui/Checkbox';
import { PanelAction, PanelSection, PanelStep, SelectSetting, Setting, type SelectChoice } from '../ui/PanelParts';
import { ChoiceEditor, EditorPanel, LiveField } from '../ui/ValueEditor';
import { selectLabels } from './PropertySettings';

// What a chart draws and how (spec 036, T042): every setting of the current
// frontend's panel, in its words. The view's, so for everyone: offered to who
// may change it. The chart behind it redraws as each is changed. The groups to
// show are a step of their own, found by typing, as there can be hundreds.

export type ChartSettingsProps = {
  view: ViewDef;
  schema: PropDef[];
  /** The groups the chart drew last, to hide or show; empty where that is no
   *  setting. */
  groups: readonly { key: string; words: string; shown: boolean }[];
  phone: boolean;
  change: (make: (now: ViewDef) => Partial<ViewDef>) => void;
  /** A kind the database has nothing to draw with yet; null: none any more. */
  onWish: (kind: ChartKind | null) => void;
};

const KINDS = (): SelectChoice[] => [
  { key: 'bar', text: t('Vertical bars') },
  { key: 'hbar', text: t('Horizontal bars') },
  { key: 'line', text: t('Line') },
  { key: 'donut', text: t('Donut') },
  { key: 'number', text: t('Number') },
];
const PERIODS = (): SelectChoice[] => [
  { key: 'day', text: t('Day') },
  { key: 'week', text: t('Week') },
  { key: 'month', text: t('Month') },
  { key: 'year', text: t('Year') },
];
const SORTS = (): SelectChoice[] => [
  { key: 'auto', text: t('Automatic') },
  { key: 'label_asc', text: t('Name, A to Z') },
  { key: 'label_desc', text: t('Name, Z to A') },
  { key: 'value_desc', text: t('Value, high to low') },
  { key: 'value_asc', text: t('Value, low to high') },
];
const PALETTES = (): SelectChoice[] => [
  { key: 'auto', text: t('Automatic') },
  { key: 'colorful', text: t('Colourful') },
  { key: 'colorless', text: t('Colourless') },
  { key: 'blue', text: t('Blue') },
  { key: 'yellow', text: t('Yellow') },
  { key: 'green', text: t('Green') },
  { key: 'purple', text: t('Purple') },
  { key: 'teal', text: t('Teal') },
  { key: 'orange', text: t('Orange') },
  { key: 'pink', text: t('Pink') },
  { key: 'red', text: t('Red') },
];
const HEIGHTS = (): SelectChoice[] => [
  { key: 'small', text: t('Small') },
  { key: 'medium', text: t('Medium') },
  { key: 'large', text: t('Large') },
  { key: 'xlarge', text: t('Extra large') },
];
const LEGENDS = (): SelectChoice[] => [
  { key: 'bottom', text: t('Bottom') },
  { key: 'right', text: t('Right') },
  { key: 'none', text: t('Hidden') },
];

/** The rows of a group that has no value: its key is empty, which a list of
 *  choices has no room for. */
const keyed = (key: string) => `g:${key}`;

export function ChartSettings({ view, schema, groups, phone, change, onWish }: ChartSettingsProps) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<'main' | 'groups'>('main');
  const [left, setLeft] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const kind = view.chartKind ?? 'bar';
  const drawn = kind !== 'number';
  const numbers = numberProps(schema);
  const by = schema.find((p) => p.id === view.groupBy);
  const eachRow = drawn && view.groupBy === ROW_GROUP;
  const agg = view.agg ?? 'count';
  const style = view.chartStyle ?? {};
  const setStyle = (patch: Partial<ChartStyle>) => change((now) => ({ chartStyle: { ...now.chartStyle, ...patch } }));

  const pickKind = (key: string) => {
    const next = key as ChartKind;
    // One it has nothing to draw with is kept and answered on the chart
    // (FR-005), and not made a number behind the person's back.
    const can = chartSettingsFor(next, schema, view).chartKind === next;
    onWish(can ? null : next);
    if (can) change((now) => chartSettingsFor(next, schema, now));
  };
  const pickWhat = (key: string) => {
    const p = schema.find((x) => x.id === key);
    // Another property's groups are not this one's: what was hidden goes.
    change((now) => ({
      groupBy: key,
      statusGroups: undefined,
      groupPeriod: p?.type === 'date' ? now.groupPeriod ?? 'month' : undefined,
      hiddenGroups: [],
      ...(key === ROW_GROUP && eachRowValue(schema, now)),
    }));
  };
  const pickAgg = (key: string) =>
    change((now) => (key === 'count' ? { agg: 'count', aggProp: undefined } : { agg: key as ViewDef['agg'], aggProp: numbers.some((p) => p.id === now.aggProp) ? now.aggProp : numbers[0]?.id }));
  /** Rows without a value have an older setting of their own, which goes once
   *  they are not among the hidden. */
  const hide = (make: (hidden: string[]) => string[]) =>
    change((now) => {
      const hiddenGroups = make([...(now.hiddenGroups ?? []), ...(now.showEmpty === false && !now.hiddenGroups?.includes('') ? [''] : [])]);
      return { hiddenGroups, ...(hiddenGroups.includes('') ? {} : { showEmpty: undefined }) };
    });
  const toggle = (key: string, shown: boolean) => hide((hidden) => (shown ? [...hidden, key] : hidden.filter((k) => k !== key)));

  const labels = selectLabels();
  const choose = (label: string, choices: SelectChoice[], value: string | undefined, onPick: (key: string) => void) => (
    <Setting label={label} finger={phone}>
      <SelectSetting label={label} choices={choices} value={value === undefined ? [] : [value]} placeholder={t('Nothing to group by')} disabled={!choices.length} finger={phone} labels={labels} onPick={onPick} />
    </Setting>
  );
  const tick = (label: string, checked: boolean, onChange: (on: boolean) => void) => (
    <Setting label={label} finger={phone}>
      <Checkbox label={label} checked={checked} size={phone ? 'finger' : 'md'} align="start" onCheckedChange={onChange} />
    </Setting>
  );
  const write = (label: string, value: string | undefined, most: number, onChange: (text: string | undefined) => void, hint?: string) => (
    <Setting label={label} finger={phone}>
      <LiveField kind="text" setting label={label} hint={hint} value={value ?? ''} most={most} finger={phone} onChange={(text) => onChange(text.trim() || undefined)} />
    </Setting>
  );
  const props = (list: PropDef[]) => list.map((p): SelectChoice => ({ key: p.id, text: p.name }));
  /** The usual one is not kept: it is what a chart has without the setting. */
  const unless = <T extends string>(usual: T, key: string) => (key === usual ? undefined : (key as T));
  const goTo = (next: 'main' | 'groups') => {
    setLeft(next === 'main');
    setStep(next);
  };
  const shown = groups.filter((g) => g.shown).length;
  // The groups went while they were being chosen: a property deleted.
  const at = groups.length ? step : 'main';
  return (
    <>
      <Button
        ref={button}
        emphasis="low"
        size={phone ? 'finger' : 'sm'}
        icon={<MenuIcon fn="chartSettings" />}
        label={t('Chart settings')}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setStep('main');
          setLeft(false);
          setOpen(true);
        }}
      />
      <EditorPanel
        open={open}
        onClose={() => setOpen(false)}
        from={button}
        sheet={phone}
        label={at === 'main' ? t('Chart settings') : t('Groups')}
        doneLabel={t('Done')}
        step={at}
        head={at === 'main' ? {} : { detail: by?.name, back: { label: t('Back'), onBack: () => goTo('main') } }}
        foot={
          at === 'groups' && (
            <>
              <PanelAction icon={null} label={t('Show all')} finger={phone} onClick={() => hide(() => [])} />
              <PanelAction icon={null} label={t('Hide all')} finger={phone} onClick={() => hide(() => groups.map((g) => g.key))} />
            </>
          )
        }
      >
        {at === 'groups' ? (
          <ChoiceEditor
            label={t('Groups')}
            multiple
            finger={phone}
            searchLabel={labels.search}
            empty={labels.empty}
            more={labels.more}
            groups={[{ choices: groups.map((g) => ({ key: keyed(g.key), text: g.words, checked: g.shown, content: <span className="truncate">{g.words}</span> })) }]}
            onPick={(key) => {
              const g = groups.find((x) => keyed(x.key) === key);
              if (g) toggle(g.key, g.shown);
            }}
          />
        ) : (
          <>
            <PanelSection title={t('Data')}>
              {choose(t('Chart'), KINDS(), kind, pickKind)}
              {drawn && choose(t('What to show'), [...(numbers.length ? [{ key: ROW_GROUP, text: t('Each row') }] : []), ...props(groupable(schema))], eachRow ? ROW_GROUP : by?.id, pickWhat)}
              {drawn &&
                by?.type === 'status' &&
                choose(t('Group by'), [{ key: 'option', text: t('Option') }, { key: 'group', text: t('Status group') }], view.statusGroups ? 'group' : 'option', (key) => change(() => ({ statusGroups: key === 'group' || undefined, hiddenGroups: [] })))}
              {drawn && by?.type === 'date' && choose(t('Period'), PERIODS(), view.groupPeriod ?? 'month', (key) => change(() => ({ groupPeriod: key as ViewDef['groupPeriod'] })))}
              {eachRow
                ? choose(t('Value'), props(numbers), view.aggProp ?? numbers[0]?.id, (key) => change((now) => ({ ...eachRowValue(schema, now), aggProp: key })))
                : choose(
                    t('Value'),
                    [
                      { key: 'count', text: t('Count of rows') },
                      ...(numbers.length
                        ? [
                            { key: 'sum', text: t('Sum') },
                            { key: 'avg', text: t('Average') },
                            { key: 'min', text: t('Minimum') },
                            { key: 'max', text: t('Maximum') },
                          ]
                        : []),
                    ],
                    agg,
                    pickAgg,
                  )}
              {!eachRow && agg !== 'count' && numbers.length > 0 && choose(t('Of'), props(numbers), view.aggProp ?? numbers[0].id, (key) => change(() => ({ aggProp: key })))}
              {drawn && choose(t('Sort'), SORTS(), view.chartSort ?? 'auto', (key) => change(() => ({ chartSort: unless('auto', key) as ViewDef['chartSort'] })))}
              {drawn && kind !== 'donut' && by && ['select', 'status', 'checkbox'].includes(by.type) && tick(t('Show options with no rows'), !!view.showZero, (on) => change(() => ({ showZero: on || undefined })))}
            </PanelSection>
            {groups.length > 0 && <PanelStep label={t('Groups')} value={t('{n} of {total}', { n: formatNumber(shown), total: formatNumber(groups.length) })} finger={phone} returned={left} onClick={() => goTo('groups')} />}
            <PanelSection title={t('Style')}>
              {choose(t('Colours'), PALETTES(), style.palette ?? 'auto', (key) => setStyle({ palette: unless('auto', key) as ChartStyle['palette'] }))}
              {choose(t('Height'), HEIGHTS(), style.height ?? 'medium', (key) => setStyle({ height: unless('medium', key) as ChartStyle['height'] }))}
              {!drawn && write(t('Title'), style.title, 120, (title) => setStyle({ title }))}
              {(kind === 'donut' || kind === 'line') && choose(t('Legend'), LEGENDS(), style.legend ?? 'bottom', (key) => setStyle({ legend: unless('bottom', key) as ChartStyle['legend'] }))}
              {drawn && tick(t('Value labels'), !!style.labels, (on) => setStyle({ labels: on || undefined }))}
              {kind === 'donut' && tick(t('Total in the centre'), style.center !== false, (on) => setStyle({ center: on ? undefined : false }))}
              {kind === 'donut' && style.center !== false && write(t('Total label'), style.centerLabel, 60, (centerLabel) => setStyle({ centerLabel }), t('Total'))}
              {write(t('Caption'), style.caption, 280, (caption) => setStyle({ caption }))}
            </PanelSection>
          </>
        )}
      </EditorPanel>
    </>
  );
}
