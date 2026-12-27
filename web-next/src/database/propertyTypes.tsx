import type { StatusNames } from '../../../web/src/statusRules';
import type { PropDef, PropType, StatusGroup } from '../../../web/src/types';
import { t } from '../i18n';
import type { Hue } from '../ui/hues';
import { groupName } from './EditableValue';

// The types a property can have, in web/'s order and words (its
// components/propertyTypes.tsx), each with its icon, and which change of type
// leaves values that do not read any more.

const TYPES: Record<PropType, { label: () => string; d: string }> = {
  text: { label: () => t('Text'), d: 'M4 7h16M4 12h16M4 17h9' },
  number: { label: () => t('Number'), d: 'M9 4L7 20M17 4l-2 16M4 9h16M3 15h16' },
  select: { label: () => t('Select'), d: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM8.5 10.5l3.5 4 3.5-4' },
  multiselect: { label: () => t('Multi-select'), d: 'M4 6h.01M4 12h.01M4 18h.01M9 6h11M9 12h11M9 18h11' },
  status: { label: () => t('Status'), d: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM8 12l3 3 5-6' },
  date: { label: () => t('Date'), d: 'M5 6h14v14H5zM5 10h14M9 3v5M15 3v5' },
  checkbox: { label: () => t('Checkbox'), d: 'M5 5h14v14H5zM8.5 12l2.5 2.5 4.5-5' },
  checklist: { label: () => t('Checklist'), d: 'M3 6l2 2 3-4M3 16l2 2 3-4M12 7h9M12 17h9' },
  url: { label: () => t('URL'), d: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1' },
  files: { label: () => t('Files & media'), d: 'M20 11l-8 8a5 5 0 0 1-7-7l8-8a3.5 3.5 0 0 1 5 5l-8 8a2 2 0 0 1-3-3l7-7' },
  person: { label: () => t('Person'), d: 'M12 4a4 4 0 1 0 0 8a4 4 0 0 0 0-8zM5 20c0-4 3-6 7-6s7 2 7 6' },
  relation: { label: () => t('Relation'), d: 'M6 18L18 6M9 6h9v9' },
  backrelation: { label: () => t('Backrelation'), d: 'M18 6L6 18M15 18H6V9' },
  rollup: { label: () => t('Rollup'), d: 'M10 4a6 6 0 1 0 0 12a6 6 0 0 0 0-12zM14.5 14.5L20 20' },
  lastActivity: { label: () => t('Last activity'), d: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM12 7v5l3 2' },
  formula: { label: () => t('Formula'), d: 'M18 5h-3c-2 0-2.5 2-3 5l-1.5 6c-.5 2-1 3-3.5 3M8 11h8' },
};

export const TYPE_ORDER = Object.keys(TYPES) as PropType[];
export const typeName = (type: PropType): string => TYPES[type]?.label() ?? type;
export const TypeIcon = ({ type }: { type: PropType }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-menu-icon-size shrink-0 text-text-muted">
    <path d={TYPES[type]?.d ?? TYPES.text.d} />
  </svg>
);

/** What a new status calls its options, in the reader's language. */
export const statusNames: StatusNames = {
  group: groupName,
  option: (g: StatusGroup) => (g === 'todo' ? t('Not started') : g === 'in_progress' ? t('In progress') : t('Done')),
};

/** The colours an option can have. The palette's brown is drawn as orange
 *  (optionHue.ts), so it is not offered beside it. */
export const COLOURS: readonly { hue: Hue; hex: string; name: () => string }[] = [
  { hue: 'gray', hex: '#787774', name: () => t('Gray') },
  { hue: 'orange', hex: '#d9730d', name: () => t('Orange') },
  { hue: 'yellow', hex: '#cb912f', name: () => t('Yellow') },
  { hue: 'green', hex: '#448361', name: () => t('Green') },
  { hue: 'blue', hex: '#337ea9', name: () => t('Blue') },
  { hue: 'purple', hex: '#9065b0', name: () => t('Purple') },
  { hue: 'pink', hex: '#c14c8a', name: () => t('Pink') },
  { hue: 'red', hex: '#d44c47', name: () => t('Red') },
];

/** Worked out by the server, never typed: nothing in the rows is theirs. */
const COMPUTED = new Set<PropType>(['backrelation', 'rollup', 'lastActivity', 'formula']);
/** The types whose values read as this one's too. */
const READS: Partial<Record<PropType, readonly PropType[]>> = {
  text: ['url', 'number', 'date'],
  url: ['text'],
  select: ['status'],
  status: ['select'],
  multiselect: ['select', 'status'],
};

/** Whether values typed under one type stop showing under another. They stay
 *  stored, and show again when the type is changed back. */
export const hidesValues = (from: PropType, to: PropType): boolean => from !== to && !COMPUTED.has(from) && !READS[to]?.includes(from);

/** The database its links go to, or come from. */
export const relatedOf = (p: PropDef): string | undefined => (p.type === 'relation' ? p.relationCollection : p.type === 'backrelation' ? p.backrelationCollection : undefined) || undefined;
