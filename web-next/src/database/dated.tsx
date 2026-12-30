import { useCallback, useMemo, useRef, type MouseEvent, type MutableRefObject, type ReactNode } from 'react';
import { cva } from 'class-variance-authority';
import { idList } from '../../../web/src/cellValue';
import type { PropDef, ViewDef } from '../../../web/src/types';
import type { Row } from '../api';
import { formatDay } from '../format';
import { t } from '../i18n';
import { Button } from '../ui/Button';
import type { CardValue } from '../ui/Card';
import { PanelSection } from '../ui/PanelParts';
import type { DatedRow } from '../ui/RowList';
import type { RowNaming, TableProps } from '../ui/Table';
import { EditorPanel, SavedField } from '../ui/ValueEditor';
import { contentOf } from './cardContent';
import { optionHue } from './optionHue';
import type { DrawnRow } from './rowOrder';
import type { LoadedNames } from './useNames';

// What a calendar and a timeline share (spec 036, T031 and T036): rows that
// stand by a date, coloured by their status, and what is said and asked where
// there is no date to stand by.

/** What the screen around one asks of it. */
export type DatedHandle = {
  /** From the row's menu, which was opened at `at`: another date, or on a
   *  timeline the dates of both ends. */
  ask: (row: Row, at: HTMLElement, what?: 'move' | 'ends') => void;
  /** What a new row is given. */
  values: () => Record<string, unknown> | undefined;
};

export type DatedViewProps = {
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
  handle: MutableRefObject<DatedHandle | null>;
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

/** Whether the view already gives a new row this date: a view of one date does,
 *  and what is sent beside it would win over it (mergePins). */
export const pinsDate = (view: ViewDef, id: string) => !!view.filters?.some((f) => f.property === id && f.op === 'is' && f.value);

/** Its status says most about a row; without one, what it is. */
const hueProp = (shown: readonly PropDef[]) => shown.find((p) => p.type === 'status') ?? shown.find((p) => p.type === 'select');

/** `dates`: the properties it stands by. Where it stands says their days; a
 *  time, if one has it, is news. */
export function useDatedRow(shown: readonly PropDef[], names: LoadedNames, dates: readonly string[]): (r: Row) => DatedRow {
  const by = useMemo(() => hueProp(shown), [shown]);
  return useCallback(
    (r) => {
      const timed = (id: string) => typeof r.props[id] === 'string' && (r.props[id] as string).length > 10;
      const content = contentOf(r, shown.filter((p) => !dates.includes(p.id) || timed(p.id)), names, { whole: true });
      const option = by && by.options?.find((o) => o.id === idList(r.props[by.id])[0] || o.id === r.props[by.id]);
      const { chips = [], facts = [] } = content;
      return {
        name: content.name,
        href: content.href,
        icon: content.icon,
        hue: option && optionHue(option.color),
        about: [...dates.filter(timed).map((id) => formatDay(r.props[id] as string)), option && `${by.name}: ${option.name}`, ...(r.tags ?? []).map((tag) => `#${tag}`)].filter(Boolean).join(', ') || undefined,
        line: chips.length + facts.length > 0 && (
          <div className="flex min-w-0 flex-wrap items-center gap-x-200 gap-y-100 text-xs text-text-muted">{[...chips, ...facts].map(said)}</div>
        ),
      };
    },
    [shown, names, by, dates],
  );
}

const said = (v: CardValue) => (
  <span key={v.key} title={v.label} className="flex min-w-0 max-w-full items-center gap-100">
    {v.named && <span className="min-w-0 truncate">{v.label}</span>}
    <span className="flex min-w-0 max-w-full items-center">{typeof v.value === 'string' ? <span className="truncate">{v.value}</span> : v.value}</span>
  </span>
);

/** The row's menu, which says where it was opened: what it asks hangs there. */
export function useMenuFrom(menu: TableProps<DrawnRow>['menu']) {
  const from = useRef<HTMLElement | null>(null);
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
  return { from, rowMenu };
}

/** In place of a view of a database that has no date. */
export function NoDate({ says, inset, phone, onAddDate }: { /** To who may add one. */ says: string; inset: boolean; phone: boolean; onAddDate?: () => void }) {
  return (
    <div className={note({ inset })}>
      <p className="m-0">{onAddDate ? says : t('This layout shows rows by date, and the database has no date property. Someone who can edit the database can add one.')}</p>
      {onAddDate && (
        <Button size={phone ? 'finger' : 'sm'} onClick={onAddDate}>
          {t('Add a date property')}
        </Button>
      )}
    </div>
  );
}
const note = cva('flex flex-col items-start gap-200 py-300 text-sm text-text-muted', { variants: { inset: { true: 'px-400', false: '' } } });

export const DatedBox = ({ inset, children }: { inset: boolean; children: ReactNode }) => <div className={box({ inset })}>{children}</div>;
const box = cva('py-200', { variants: { inset: { true: 'px-400', false: '' } } });

/** A name for a row that stands on no day, which has no place for its field. */
export function NamePanel({ named, naming, from, phone }: { named: Row | undefined; naming: RowNaming | undefined; from: MutableRefObject<HTMLElement | null>; phone: boolean }) {
  return (
    <EditorPanel open={!!named} onClose={() => naming?.onClose()} from={from} sheet={phone} label={t('Rename')} doneLabel={t('Done')} head={{}}>
      {named && naming && (
        <PanelSection>
          <SavedField key={named.id} first label={naming.label} value={naming.value} finger={phone} onSave={naming.onSave} onEnter={naming.onClose} />
        </PanelSection>
      )}
    </EditorPanel>
  );
}
