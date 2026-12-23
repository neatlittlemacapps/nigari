import { cva } from 'class-variance-authority';
import { checklistItems, checklistProgress, findPerson, idList, linkTarget } from '../../../web/src/cellValue';
import { fileListItems, readFiles } from '../../../web/src/filesValue';
import { isUnset } from '../../../web/src/isUnset';
import { dayOf } from '../../../web/src/rowGroups';
import type { PropDef } from '../../../web/src/types';
import { daysUntil, formatDay, formatMoment, formatNumber } from '../format';
import { t } from '../i18n';
import { Checkbox } from '../ui/Checkbox';
import { FileChips } from '../ui/FileChips';
import { Meter } from '../ui/Meter';
import { ChipRow, OptionChip } from '../ui/OptionChip';
import { SymbolGlyph } from '../ui/SymbolGlyph';
import { optionHue } from './optionHue';

// A property's value, drawn (spec 035, T009): all 16 types, computed ones
// included, read only. The same in a cell, on a phone's row and on a row's
// page; `line` keeps it to one line, as a table's cell needs. What a stored
// value means is web/'s answer (cellValue.ts, filesValue.ts), so both
// frontends read it alike.
//
// The names behind ids come from the caller (`names`): this file asks the
// server nothing, or a table would ask once for each cell.

export type Person = { userId: string; name: string; avatar?: string };

export type Names = {
  people: readonly Person[];
  /** The rows of a database a relation points at, by id; null until known. */
  rows: (collectionId: string) => ReadonlyMap<string, { title: string; icon: string }> | null;
};

export type ValueProps = {
  prop: PropDef;
  value: unknown;
  names: Names;
  /** One line, for a table's cell: long text is cut, a list counts its rest. */
  line?: boolean;
  /** On a phone: a link and a file are 44px high. */
  finger?: boolean;
};

/** How many chips or files a cell shows before "+N". */
const MAX_IN_LINE = 3;

/** The people a value names: one, or a list (web/'s PersonValue). */
const peopleOf = (value: unknown) => (Array.isArray(value) ? value : [value]).map((v) => String(v ?? '').trim()).filter(Boolean);

/** The option ids a value holds. A status holds one, though one converted from
 *  a multi-select may still be stored as a list (spec 016, FR-011). */
const optionsOf = (prop: PropDef, value: unknown) => {
  if (prop.type === 'multiselect') return idList(value);
  // A number an agent stored in a select still shows, as in web/.
  if (prop.type === 'select' && !Array.isArray(value)) return [String(value)];
  return idList(value).slice(0, 1);
};

/** Whether there is anything to draw: a phone's row leaves the rest out (D3).
 *  A checkbox always says something. */
export function hasValue(prop: PropDef, value: unknown): boolean {
  switch (prop.type) {
    case 'checkbox':
      return true;
    case 'checklist':
      return checklistProgress(checklistItems(value)).total > 0;
    case 'files':
      return readFiles(value).length > 0;
    case 'person':
      return peopleOf(value).length > 0;
    case 'lastActivity':
      return !!(value as { at?: string } | null)?.at;
    default:
      return !isUnset(value);
  }
}

/** A value that wants a phone's full width: long text, or several things. */
export function isLong(prop: PropDef, value: unknown): boolean {
  switch (prop.type) {
    case 'text':
    case 'rollup':
    case 'formula':
      return typeof value === 'string' && value.length > 24;
    case 'multiselect':
    case 'relation':
    case 'backrelation':
      return idList(value).length > 1;
    case 'person':
      return peopleOf(value).length > 1;
    case 'files':
      return readFiles(value).length > 1;
    case 'lastActivity':
      return true;
    default:
      return false;
  }
}

const words = cva('text-sm', {
  variants: {
    tone: { plain: 'text-text-default', late: 'text-danger', soon: 'text-data-orange-strong' },
    line: { true: 'min-w-0 truncate', false: 'min-w-0 break-words whitespace-pre-wrap' },
  },
});

const link = cva(
  'inline-flex max-w-full items-center rounded-sm text-sm text-text-default underline focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus',
  { variants: { finger: { true: 'min-h-button-height-finger min-w-button-height-finger', false: 'min-w-0' } } },
);

export function Value({ prop, value, names, line = false, finger = false }: ValueProps) {
  if (!hasValue(prop, value)) return null;
  const text = (s: string, tone: 'plain' | 'late' | 'soon' = 'plain') => (
    <span title={line ? s : undefined} className={words({ tone, line })}>
      {s}
    </span>
  );
  // A list, cut to what a cell has room for.
  const cut = <T,>(list: T[]) => (line ? list.slice(0, MAX_IN_LINE) : list);
  const more = (list: unknown[]) => (line && list.length > MAX_IN_LINE ? t('+{count}', { count: list.length - MAX_IN_LINE }) : undefined);

  switch (prop.type) {
    case 'text':
      return text(String(value));
    case 'number':
    case 'rollup':
    case 'formula':
      return <Figure prop={prop} value={value} text={text} />;
    case 'select':
    case 'status':
    case 'multiselect': {
      const ids = optionsOf(prop, value);
      return (
        <ChipRow wrap={!line} more={more(ids)}>
          {cut(ids).map((id) => {
            const o = prop.options?.find((x) => x.id === id);
            return <OptionChip key={id} kind="option" label={o?.name ?? String(id)} hue={optionHue(o?.color)} />;
          })}
        </ChipRow>
      );
    }
    case 'date': {
      const day = dayOf(value);
      if (typeof value !== 'string' || !day) return text(day ? formatDay(day) : String(value));
      const left = daysUntil(day);
      return text(formatDay(value), left === null || left > 1 ? 'plain' : left < 0 ? 'late' : 'soon');
    }
    case 'checkbox':
      return <Checkbox checked={value === true} onCheckedChange={() => {}} label={prop.name} disabled />;
    case 'checklist': {
      const { done, total } = checklistProgress(checklistItems(value));
      return <Meter shape="bar" share={done / total} text={`${Math.round((done / total) * 100)}%`} title={`${formatNumber(done)} / ${formatNumber(total)}`} />;
    }
    case 'url': {
      const raw = String(value).trim();
      const { href, label } = linkTarget(raw);
      if (!href) return text(raw);
      return (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          title={raw}
          className={link({ finger })}
        >
          <span className="truncate">{label}</span>
        </a>
      );
    }
    case 'files': {
      const files = fileListItems(readFiles(value));
      return <FileChips label={prop.name} files={cut(files)} more={more(files)} wrap={!line} size={finger ? 'finger' : 'xs'} />;
    }
    case 'person': {
      // One chip for each person: an id and a typed name can be the same one.
      const found = new Map(peopleOf(value).map((raw) => {
        const hit = findPerson(raw, names.people);
        return [hit?.userId ?? raw, hit ?? { name: raw, avatar: '' }] as const;
      }));
      const people = [...found];
      return (
        <ChipRow wrap={!line} more={more(people)}>
          {cut(people).map(([id, p]) => (
            <OptionChip key={id} kind="person" id={id} label={p.name} picture={p.avatar || undefined} />
          ))}
        </ChipRow>
      );
    }
    case 'relation':
    case 'backrelation': {
      const ids = idList(value);
      const rows = names.rows((prop.type === 'relation' ? prop.relationCollection : prop.backrelationCollection) ?? '');
      return (
        <ChipRow wrap={!line} more={more(ids)}>
          {cut(ids).map((id) => {
            const row = rows?.get(id);
            // Not in the answer is not the same as untitled: a row the person
            // may not see, or one that is gone. Its name is never guessed.
            if (!row) return <OptionChip key={id} kind="row" muted label={rows ? t('Row not shown') : '…'} />;
            return <OptionChip key={id} kind="row" label={row.title || t('Untitled')} symbol={row.icon ? <SymbolGlyph value={row.icon} /> : undefined} />;
          })}
        </ChipRow>
      );
    }
    case 'lastActivity': {
      const { at = '', by } = value as { at?: string; by?: string };
      return text(by ? `${formatMoment(at)} · ${by}` : formatMoment(at));
    }
  }
}

/** A number as the property says: plain, a bar or a ring. A computed value may
 *  also be the server's "⚠ …" sentence, or words. */
function Figure({ prop, value, text }: { prop: PropDef; value: unknown; text: (s: string, tone?: 'plain' | 'late') => JSX.Element }) {
  if (typeof value !== 'number' && prop.type !== 'number') {
    const s = String(value);
    return text(s, s.startsWith('⚠') ? 'late' : 'plain');
  }
  const n = typeof value === 'number' ? value : parseFloat(String(value));
  const label = typeof value === 'number' ? formatNumber(value) : String(value);
  const shape = prop.numberDisplay;
  if ((shape !== 'bar' && shape !== 'ring') || !Number.isFinite(n)) return text(label);
  const whole = prop.numberMax && prop.numberMax > 0 ? prop.numberMax : 100;
  return <Meter shape={shape} share={n / whole} text={label} title={`${label} / ${formatNumber(whole)}`} />;
}
