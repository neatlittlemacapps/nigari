import { lazy, StrictMode, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import '../src/styles.css';
import { Alert } from '../src/ui/Alert';
import { Button, type ButtonEmphasis, type ButtonSize, type ButtonTone } from '../src/ui/Button';
import { Field } from '../src/ui/Field';
import { focusField, FormCard, FormField, FormHeading, FormPage, FormSent, FormShare, halfTyped } from '../src/ui/Form';
import { CodeField } from '../src/ui/CodeField';
import { ColumnRow, Column } from '../src/ui/ColumnRow';
import { Page } from '../src/ui/Page';
import { Checkbox } from '../src/ui/Checkbox';
import { Board, type BoardCell, type BoardColumn, type BoardLane } from '../src/ui/Board';
import { Card, type CardContent } from '../src/ui/Card';
import { Gallery } from '../src/ui/Gallery';
import { Toolbar, ToolbarSeparator, ToolbarSpacer } from '../src/ui/Toolbar';
import { KeyboardBar } from '../src/ui/KeyboardBar';
import { Floating } from '../src/ui/Floating';
import { Calendar, type CalendarWords } from '../src/ui/Calendar';
import { barDragged, type Bar } from '../../web/src/timelineBars';
import type { TimelineScale } from '../../web/src/timelineScale';
import { RowList } from '../src/ui/RowList';
import { Timeline, type TimelineWords } from '../src/ui/Timeline';
import { Chart, ChartFrame, ChartNumber, ChartTable, type ChartPart, type ChartShape } from '../src/ui/Chart';
import { ToggleGroup } from '../src/ui/ToggleGroup';
import { Carried } from '../src/ui/Carried';
import { DropLine } from '../src/ui/DropLine';
import { Menu, MenuItem, MenuSeparator, MenuSubmenu } from '../src/ui/Menu';
import { OptionList, type OptionGroup } from '../src/ui/OptionList';
import { Avatar, AvatarStack, TONES as AVATAR_TONES } from '../src/ui/Avatar';
import { RemoteCaret, RemoteSelection } from '../src/ui/RemoteCursor';
import { TextSurface } from '../src/ui/TextSurface';
import { IconPicker, type IconPickerLabels } from '../src/ui/IconPicker';
import { SymbolGlyph } from '../src/ui/SymbolGlyph';
import { HeadField } from '../src/ui/HeadField';
import { Cover } from '../src/ui/Cover';
import { CoverPicker } from '../src/ui/CoverPicker';
import { GradientFill } from '../src/ui/GradientFill';
import { TagChips, type Tag } from '../src/ui/TagChips';
import { TagField } from '../src/ui/TagField';
import { Breadcrumbs } from '../src/ui/Breadcrumbs';
import { COVER_GRADIENTS } from '../../web/src/covers';
import type { Hue } from '../src/ui/hues';
import { Tabs } from '../src/ui/Tabs';
import { ChecklistEditor, ChoiceEditor, EditorPanel, FilesEditor, LiveField, SavedField, type ChecklistEntry } from '../src/ui/ValueEditor';
import { EditableValue } from '../src/database/EditableValue';
import { NAME, Table, type TableColumn, type TableGroup } from '../src/ui/Table';
import { ChipRow, OptionChip } from '../src/ui/OptionChip';
import { Meter } from '../src/ui/Meter';
import { FileChips } from '../src/ui/FileChips';
import { hasValue, isLong, Value, type Names } from '../src/database/Value';
import type { PropDef } from '../../web/src/types';
import { HUE_ORDER } from '../src/ui/hues';
import { ChipPopover } from '../src/ui/ChipPopover';
import { FilterBar, OwnButtons } from '../src/ui/FilterBar';
import { TextArea } from '../src/ui/TextArea';
import { SidePanel } from '../src/ui/SidePanel';
import { Tree, type TreeNode } from '../src/ui/Tree';
import { Drawer } from '../src/ui/Drawer';
import { Peek } from '../src/ui/Peek';
import { PropertyList } from '../src/ui/PropertyList';
import { AddLine, ColourList, PanelAction, PanelButtons, PanelInput, PanelNote, PanelSection, PanelStep, PLUS, SelectSetting, Setting } from '../src/ui/PanelParts';
import { SortList } from '../src/ui/SortList';
import { NavRow } from '../src/ui/NavRow';
import { SearchBox, type SearchRow } from '../src/ui/SearchBox';
import { ConfirmDialog } from '../src/ui/ConfirmDialog';
import { DocTabs } from '../src/ui/DocTabs';
import { FullScreen } from '../src/ui/FullScreen';
import { VersionList, type VersionListProps } from '../src/ui/VersionList';
import { TemplateList, type TemplateCard } from '../src/ui/TemplateList';
import { PlainText } from '../src/ui/PlainText';
import { NoteList } from '../src/ui/NoteList';
import { OnDemand } from '../src/ui/OnDemand';
import { Plate, usePlateEditor } from 'platejs/react';

// OnDemand's part that arrives. The one that does not is drawn as what
// OnDemand shows then, its `failed`: a real rejected import here would be
// reported as a page error by React's development build (it replays caught
// render errors), and the catalogue's test fails on any. The failure itself
// is tested against the built app in web/tests/next-shell-lazy.mjs.
const Arrives = lazy(async () => ({ default: () => <p className="text-sm text-text-default">The part, loaded on demand.</p> }));

// The component catalogue of web-next/ (spec 032, R6). Every component in
// src/ui/, every state its props allow, on nothing but styles.css: the tokens,
// the theme and Tailwind, as the app has them.
//
// ?theme=dark picks the theme (the test screenshots both); each section is a
// [data-section] the test photographs and runs axe on. check-ui.mjs reads this
// folder too, so the page itself keeps to token classes. Demo text is English
// and untranslated on purpose: this page is never shipped.

const params = new URLSearchParams(location.search);
document.documentElement.dataset.theme = params.get('theme') === 'dark' ? 'dark' : 'light';

const EMPHASES: ButtonEmphasis[] = ['high', 'medium', 'low'];
const TONES: ButtonTone[] = ['neutral', 'primary', 'destructive'];
const SIZES: ButtonSize[] = ['md', 'sm'];

const DOT = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className="size-button-icon-size-md">
    <circle cx="12" cy="12" r="4" />
  </svg>
);
const CHEVRON = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className="size-button-icon-size-md">
    <path d="M9 6l6 6-6 6" />
  </svg>
);
const CHEVRON_DOWN = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className="size-button-icon-size-md">
    <path d="M6 9l6 6 6-6" />
  </svg>
);

const TAB_ITEMS = [
  { value: 'table', label: 'Table' },
  { value: 'board', label: 'Board' },
  { value: 'calendar', label: 'Calendar' },
];

const TREE: TreeNode[] = [
  {
    id: 'handbook',
    title: 'Handbook',
    children: [
      { id: 'onboarding', title: 'Onboarding', children: [{ id: 'first-week', title: 'First week' }] },
      { id: 'holidays', title: 'Holidays', mark: 'Shared' },
    ],
  },
  { id: 'projects', title: 'Projects', mark: 'Collection', children: [{ id: 'q4', title: 'Q4 launch' }] },
  { id: 'notes', title: 'Meeting notes' },
];

const SEARCH_ROWS: SearchRow[] = [
  { id: 'q4', title: 'Q4 launch', hint: 'in Projects' },
  { id: 'onboarding', title: 'Onboarding', hint: 'in Handbook' },
  { id: 'first-week', title: 'First week', hint: 'in Handbook / Onboarding' },
];

// The trash's rows: a long title and a long name, which give way to when.
const TRASH_ROWS: SearchRow[] = [
  { id: 'old', title: 'Old draft', hint: 'Deleted by Ann Writer', time: '3 days ago' },
  { id: 'agent', title: 'Notes', hint: 'Deleted by the agent Quarterly reporting assistant', time: 'yesterday' },
  { id: 'long', title: 'Everything we decided about the launch in the third quarter', hint: 'Deleted by Ann Writer', time: '12 minutes ago' },
];

const OPTION_GROUPS: OptionGroup[] = [
  {
    label: 'Text',
    options: [
      { key: 'h1', label: 'Heading 1', icon: DOT, hint: '#' },
      { key: 'h2', label: 'Heading 2', icon: DOT, hint: '##' },
      { key: 'todo', label: 'To-do', icon: DOT, hint: '[]' },
    ],
  },
  { label: 'Media', options: [{ key: 'img', label: 'Image', icon: DOT }] },
];

const PICKER_LABELS: IconPickerLabels = {
  open: 'Change the symbol',
  panel: 'Symbol and colour',
  emoji: 'Emoji',
  icons: 'Icons',
  search: 'Search',
  none: 'Nothing found',
  iconColour: 'Icon colour',
  noColour: 'No colour',
  remove: 'Remove symbol',
  hues: { gray: 'Grey', red: 'Red', orange: 'Orange', yellow: 'Yellow', green: 'Green', teal: 'Teal', blue: 'Blue', purple: 'Purple', pink: 'Pink' },
};

const PAGE_ICON = {
  onUpload: () => new Promise<void>((done) => window.setTimeout(done, 400)),
  labels: { upload: 'Upload', pick: 'Upload picture', uploading: 'Loading…', hint: 'PNG, JPG, GIF or SVG. Shown square, as an icon.', style: 'Icon style', outline: 'Lucide', material: 'Material', loading: 'Loading Material icons…' },
};
const COVER_LABELS = { panel: 'Cover', upload: 'Upload image', uploading: 'Loading…', gradient: (n: number) => `Gradient ${n}` };
const TAGS: Tag[] = [
  { name: 'launch', hue: 'green', colour: 'green' },
  { name: 'q4', hue: 'purple', colour: '' },
  { name: 'a-tag-somebody-wrote-as-a-whole-sentence-about-the-launch-in-the-third-quarter', hue: 'orange', colour: '' },
];

// A page's head: what is changed on it stays here.
function HeadDemo({ finger = false }: { finger?: boolean }) {
  const [title, setTitle] = useState('Q4 launch');
  const [note, setNote] = useState('');
  const [cover, setCover] = useState(COVER_GRADIENTS[0]);
  const [icon, setIcon] = useState('🚀');
  const [tags, setTags] = useState(TAGS);
  return (
    <div className="flex flex-col gap-200">
      <Cover value={cover} finger={finger}>
        <CoverPicker label="Change cover" finger={finger} value={cover} gradients={COVER_GRADIENTS} onPick={setCover} onUpload={PAGE_ICON.onUpload} labels={COVER_LABELS} />
        <Button emphasis="low" size={finger ? 'finger' : 'sm'}>
          Remove
        </Button>
      </Cover>
      <div className="flex">
        <IconPicker trigger="page" page={PAGE_ICON} finger={finger} value={icon} onPick={setIcon} onRemove={() => setIcon('')} labels={PICKER_LABELS} />
      </div>
      <HeadField kind="title" level={2} label="Title" value={title} placeholder="Untitled" onChange={setTitle} />
      <HeadField kind="description" label="Description" value={note} placeholder="Add a description…" onChange={setNote} />
      <TagField
        finger={finger}
        tags={tags}
        suggest={(d) => ['launch-plan', 'later'].filter((x) => x.startsWith(d)).map((tag, i) => ({ tag, hint: i ? 'similar' : '12' }))}
        onAdd={(name) => setTags((all) => [...all, { name, hue: 'blue', colour: '' }])}
        onRemove={(name) => setTags((all) => all.filter((x) => x.name !== name))}
        colours={[{ key: '', name: 'Default', hue: null }, { key: 'green', name: 'Green', hue: 'green' }, { key: 'orange', name: 'Orange', hue: 'orange' }]}
        onColour={(name, colour) => setTags((all) => all.map((x) => (x.name === name ? { ...x, colour, hue: (colour || 'gray') as Hue } : x)))}
        labels={{ field: 'Add a tag', placeholder: '+ Tag', suggestions: 'Tags', colour: 'Colour', changeColour: 'Change colour', remove: (x) => `Remove tag ${x}`, back: 'Back' }}
      />
    </div>
  );
}

const LONG = 'A name that goes on for much longer than the place it stands in has room for';
const FILES = [
  { url: 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4"%3E%3Crect width="4" height="4" fill="teal"/%3E%3C/svg%3E', name: 'cover.svg', image: true },
  { url: '/files/a.pdf', name: 'offer.pdf', image: false },
  { url: '/files/b.pdf', name: 'the signed contract with every appendix.pdf', image: false },
];

// One property of each of the 16 types, and a value for each.
const PROPS: PropDef[] = [
  { id: 'text', name: 'Text', type: 'text' },
  { id: 'number', name: 'Number', type: 'number' },
  { id: 'bar', name: 'Bar', type: 'number', numberDisplay: 'bar', numberMax: 60 },
  { id: 'ring', name: 'Ring', type: 'rollup', numberDisplay: 'ring' },
  { id: 'select', name: 'Select', type: 'select', options: [{ id: 'web', name: 'Website', color: '#337ea9' }] },
  { id: 'multi', name: 'Multi', type: 'multiselect', options: ['Red', 'Brown', 'Green', 'Odd'].map((n, i) => ({ id: n, name: n, color: ['#d44c47', '#9f6b53', '#448361', '#00c8ff'][i] })) },
  { id: 'status', name: 'Status', type: 'status', options: [{ id: 'doing', name: 'In progress', color: '#cb912f', group: 'in_progress' }] },
  { id: 'date', name: 'Date', type: 'date' },
  { id: 'check', name: 'Checkbox', type: 'checkbox' },
  { id: 'list', name: 'Checklist', type: 'checklist' },
  { id: 'url', name: 'Link', type: 'url' },
  { id: 'bad', name: 'Not a link', type: 'url' },
  { id: 'files', name: 'Files', type: 'files' },
  { id: 'person', name: 'Person', type: 'person', personMultiple: true },
  { id: 'rel', name: 'Relation', type: 'relation', relationCollection: 'c' },
  { id: 'back', name: 'Back', type: 'backrelation', backrelationCollection: 'c' },
  { id: 'formula', name: 'Formula', type: 'formula' },
  { id: 'wrong', name: 'Broken', type: 'formula' },
  { id: 'last', name: 'Activity', type: 'lastActivity' },
  { id: 'none', name: 'Empty', type: 'text' },
];
const SAMPLE: Record<string, unknown> = {
  text: LONG,
  number: 1234.5,
  bar: 40,
  ring: 72,
  select: 'web',
  multi: ['Red', 'Brown', 'Green', 'Odd'],
  status: ['doing'],
  date: '2020-03-14',
  check: true,
  list: [{ id: 'a', text: 'One', done: true }, { id: 'b', text: 'Two', done: false }, { id: 'c', text: 'Three', done: true }],
  url: 'https://www.example.com/a/long/path?with=more',
  bad: 'javascript:alert(1)',
  files: FILES.slice(1).map(({ url, name }) => ({ url, name })),
  person: ['u1', 'Someone without an account'],
  rel: ['r1', 'gone'],
  back: 'r1',
  formula: 13.0000000001,
  wrong: '⚠ Division by zero',
  last: { at: '2020-03-14T09:30:00Z', by: 'Ann Writer' },
};
const NAMES: Names = { people: [{ userId: 'u1', name: 'Ann Writer' }], rows: () => new Map([['r1', { title: 'Website', icon: '🌐' }]]) };

type Task = { id: string; title: string; status?: string; owner?: string; due?: string; estimate?: number; done?: boolean; partOf?: string };
const TASK_COLUMNS: TableColumn[] = [
  { key: 'status', label: 'Status', width: 120 },
  { key: 'owner', label: 'Owner', width: 120 },
  { key: 'due', label: 'Due', width: 110 },
  { key: 'estimate', label: 'Estimate', width: 90, align: 'end' },
];
const TASKS: Task[] = [
  { id: 'launch', title: 'Launch the website', status: 'Doing', owner: 'Mila', due: '23 Dec', estimate: 8 },
  { id: 'contact', title: 'Contact page', status: 'Doing', owner: 'Mila', due: '22 Dec', estimate: 2, partOf: 'Launch the website' },
  { id: 'notes', title: `Write the release notes. ${LONG}`, status: 'Doing', due: 'Whenever the last change is in and somebody read it', estimate: 3 },
];
const NEXT: Task[] = [{ id: 'spring', title: 'Plan the spring release', status: 'Next', owner: 'Frank' }];
const THOUSAND: Task[] = Array.from({ length: 1000 }, (_, i) => ({ id: `t${i + 1}`, title: `Task ${i + 1}`, status: 'Next', estimate: i }));
const taskKey = (r: Task) => r.id;
const taskName = (r: Task) => ({ title: r.title, href: `#${r.id}`, depth: r.partOf ? 1 : 0, partOf: r.partOf && `Part of ${r.partOf}` });
function taskCell(r: Task, column: string): ReactNode {
  switch (column) {
    case 'status':
      return r.status ? <OptionChip kind="option" hue={r.status === 'Doing' ? 'blue' : 'yellow'} label={r.status} /> : null;
    case 'owner':
      return r.owner ? <OptionChip kind="person" id={r.owner} label={r.owner} /> : null;
    case 'due':
      return r.due ? <span className="min-w-0 truncate text-sm text-text-default">{r.due}</span> : null;
  }
  return r.estimate === undefined ? null : <span className="text-sm text-text-default">{r.estimate}</span>;
}
// Forty columns: every type, twice over. The second row has no values.
const FORTY: TableColumn[] = Array.from({ length: 40 }, (_, i) => ({ key: String(i), label: `${PROPS[i % PROPS.length].name} ${i + 1}` }));
const WIDE_ROWS: Task[] = [{ id: 'all', title: LONG }, { id: 'nothing', title: 'Nothing filled in' }];
const propAt = (column: string) => PROPS[Number(column) % PROPS.length];
function wideCell(r: Task, column: string): ReactNode {
  const p = propAt(column);
  const value = r.id === 'all' ? SAMPLE[p.id] : undefined;
  return hasValue(p, value) ? <Value prop={p} value={value} names={NAMES} line /> : null;
}
// On a phone a long value has the full width, and wraps.
function phoneCell(r: Task, column: string): ReactNode {
  const p = propAt(column);
  return hasValue(p, SAMPLE[p.id]) ? <Value prop={p} value={SAMPLE[p.id]} names={NAMES} finger /> : null;
}
const wideLong = (_: Task, column: string) => isLong(propAt(column), SAMPLE[propAt(column).id]);

// Rows arriving from elsewhere, as in a database others work in.
function LiveDemo({ stacked }: { stacked?: boolean }) {
  const [rows, setRows] = useState(() => THOUSAND.slice(0, 199));
  return (
    <div className="flex w-full flex-col gap-200">
      <div className="flex flex-wrap gap-200">
        <Button size={stacked ? 'finger' : 'sm'} onClick={() => setRows([{ id: `new${rows.length}`, title: `New ${rows.length}` }, ...rows])}>
          Add a row on top
        </Button>
        <Button size={stacked ? 'finger' : 'sm'} onClick={() => setRows(rows.filter((r) => r.id !== 't150'))}>
          Remove task 150
        </Button>
        <Button size={stacked ? 'finger' : 'sm'} onClick={() => setRows(rows.filter((r) => r.id !== 't151'))}>
          Remove task 151
        </Button>
      </div>
      <div role="group" aria-label={stacked ? 'A phone table that grows' : 'A table that grows'} className="h-popover-list-height overflow-y-auto">
        <Table<Task> stacked={stacked} label={stacked ? 'Live on a phone' : 'Live'} nameLabel="Name" columns={TASK_COLUMNS} rows={rows} rowKey={taskKey} name={taskName} cell={taskCell} empty="No rows" />
      </div>
    </div>
  );
}

/** A table as a list: grouped, or its rows alone. */
function ListDemo({ finger, flat, onLast }: { finger?: boolean; flat?: boolean; onLast: (what: string) => void }) {
  const [folded, setFolded] = useState<string[]>([]);
  const [done, setDone] = useState<string[]>([]);
  const group = (key: string, rows: Task[]): TableGroup<Task> => ({ key, label: key, heading: <OptionChip kind="option" hue={key === 'Doing' ? 'blue' : 'yellow'} label={key} />, count: String(rows.length), countLabel: `${rows.length} rows`, rows, open: !folded.includes(key), toggleLabel: `Rows of ${key}` });
  return (
    <Table<Task>
      quiet
      finger={finger}
      label={`A list${flat ? '' : ', grouped'}${finger ? ', on a phone' : ''}`}
      nameLabel="Name"
      columns={TASK_COLUMNS.slice(0, 3)}
      rows={flat ? TASKS : undefined}
      groups={flat ? undefined : [group('Doing', TASKS), group('Next', NEXT)]}
      rowKey={taskKey}
      name={flatName}
      cell={taskCell}
      lead={{ heading: 'Done', label: (r) => `Done: ${r.title}`, checked: (r) => done.includes(r.id), onChange: (r, on) => setDone(on ? [...done, r.id] : done.filter((x) => x !== r.id)) }}
      onOpen={(r, e) => (e.preventDefault(), onLast(`list open ${r.id}`))}
      menu={{ label: (r) => `Actions for ${r.title}`, open: (r) => onLast(`list menu ${r.id}`) }}
      onToggleGroup={(key) => setFolded(folded.includes(key) ? folded.filter((x) => x !== key) : [...folded, key])}
      addToGroup={{ text: 'New', label: (g) => `New in ${g.label}`, add: (key) => onLast(`list new ${key}`) }}
      empty="No rows"
    />
  );
}
const flatName = (r: Task) => ({ title: r.title, href: `#${r.id}` });

function TableDemo({ stacked, onLast }: { stacked?: boolean; onLast: (what: string) => void }) {
  const [folded, setFolded] = useState<string[]>([]);
  const [done, setDone] = useState<string[]>([]);
  const group = (key: string, rows: Task[], foot?: Record<string, string>): TableGroup<Task> => ({
    key,
    label: key,
    heading: <OptionChip kind="option" hue={key === 'Doing' ? 'blue' : 'yellow'} label={key} />,
    count: String(rows.length),
    countLabel: rows.length === 1 ? '1 row' : `${rows.length} rows`,
    rows,
    open: !folded.includes(key),
    toggleLabel: `Rows of ${key}`,
    foot,
  });
  return (
    <div className="w-full min-w-0">
      <Table<Task>
        stacked={stacked}
        label={stacked ? 'Tasks on a phone' : 'Tasks'}
        nameLabel="Name"
        columns={TASK_COLUMNS}
        groups={[group('Doing', TASKS, { [NAME]: '3 rows', due: 'earliest 22 Dec', estimate: 'average 4.3' }), group('Next', NEXT, { [NAME]: '1 row' }), group(`Waiting. ${LONG}`, [])]}
        rowKey={taskKey}
        name={taskName}
        cell={taskCell}
        long={(r, c) => c === 'due' && (r.due?.length ?? 0) > 24}
        lead={{ heading: 'Done', label: (r) => `Done: ${r.title}`, checked: (r) => done.includes(r.id), onChange: (r, on) => setDone(on ? [...done, r.id] : done.filter((x) => x !== r.id)) }}
        onOpen={(r, e) => {
          e.preventDefault();
          onLast(`table open ${r.id}${e.ctrlKey ? ' in a tab' : ''}`);
        }}
        menu={{ label: (r) => `Actions for ${r.title}`, open: (r) => onLast(`table menu ${r.id}`) }}
        groupMenu={{ label: (g) => `Actions for the group ${g.label}`, open: (key) => onLast(`group menu ${key}`) }}
        newGroup={{ text: 'New group', open: () => onLast('new group') }}
        calculate={{ text: 'Calculate', hint: 'Choose what is calculated', label: (c) => `Calculate ${c}`, open: (c) => onLast(`calculate ${c}`) }}
        columnMenu={stacked ? undefined : { label: (c) => `Calculate ${c}`, open: (c) => onLast(`column menu ${c}`) }}
        addColumn={stacked ? undefined : { label: 'New property', open: () => onLast('add column') }}
        onToggleGroup={(key) => setFolded(folded.includes(key) ? folded.filter((x) => x !== key) : [...folded, key])}
        addToGroup={{ text: 'New', label: (g) => `New in ${g.label}`, add: (key) => onLast(`table new ${key}`) }}
        foot={{ [NAME]: '4 rows', estimate: 'average 4.3' }}
        empty="No rows"
      />
    </div>
  );
}

/** Columns and rows that are moved, sized and folded. */
function ArrangedDemo({ onLast }: { onLast: (what: string) => void }) {
  const [order, setOrder] = useState(TASK_COLUMNS);
  const [folded, setFolded] = useState(false);
  const [rows, setRows] = useState([...TASKS, ...NEXT]);
  const top = rows.filter((r) => !r.partOf);
  const moved = (id: string, to: number) => {
    const rest = top.filter((r) => r.id !== id);
    rest.splice(Math.max(0, to), 0, top.find((r) => r.id === id)!);
    setRows(rest.flatMap((r) => [r, ...rows.filter((x) => x.partOf === r.title)]));
    onLast(`table moved ${id}`);
  };
  const shown = rows.filter((r) => !r.partOf || !folded);
  const place = (id: string) => top.findIndex((r) => r.id === id);
  return (
    <div className="w-full min-w-0">
      <Table<Task>
        label="Tasks to arrange"
        nameLabel="Name"
        columns={order}
        rows={shown}
        rowKey={taskKey}
        name={(r) => ({ ...taskName(r), fold: rows.some((x) => x.partOf === r.title) ? { open: !folded, label: `Sub-items of ${r.title}`, toggle: () => setFolded(!folded) } : undefined })}
        cell={taskCell}
        tree
        columnMenu={{ label: (c) => `Column ${c}`, open: (c) => onLast(`column menu ${c}`) }}
        arrange={{
          hint: 'Drag to resize',
          move: (key, gap) => {
            const from = order.findIndex((c) => c.key === key);
            const rest = order.filter((c) => c.key !== key);
            rest.splice(gap > from ? gap - 1 : gap, 0, order[from]);
            setOrder(rest);
          },
          resize: (widths) => setOrder(order.map((c) => ({ ...c, width: widths[c.key] ?? (widths[c.key] === null ? 120 : c.width) }))),
        }}
        moveRow={{
          start: () => {},
          can: (id) => place(id) >= 0,
          move: (id, _from, _to, gap) => {
            const before = shown.slice(0, gap).filter((r) => !r.partOf && r.id !== id).length;
            moved(id, before);
          },
          step: (id, _group, by) => place(id) >= 0 && moved(id, place(id) + by),
        }}
        empty="No rows"
      />
    </div>
  );
}

function PeekDemo() {
  const [form, setForm] = useState<'' | 'side' | 'center' | 'full'>('');
  const [typed, setTyped] = useState('');
  const from = useRef<HTMLElement | null>(null);
  const open = (next: 'side' | 'center' | 'full') => (e: { currentTarget: HTMLElement }) => {
    from.current = e.currentTarget;
    setForm(next);
  };
  return (
    <>
      <Button onClick={open('side')}>Open beside</Button>
      <Button onClick={open('center')}>Open over the middle</Button>
      <Button onClick={open('full')}>Fill the screen</Button>
      {form && (
        <Peek form={form} label="Page preview" shows="launch" onClose={() => setForm('')} returnTo={() => from.current}>
          <div className="flex shrink-0 gap-100 border-b-(length:--border-width-hairline) border-border-default p-100">
            <Button emphasis="low" onClick={() => setForm('')}>
              Close the row
            </Button>
          </div>
          <div className="flex h-full min-h-0 flex-col gap-200 overflow-y-auto p-400">
            <h2 className="m-0 font-mono text-xl font-button">Launch the website</h2>
            <TextArea label="The row's text" value={typed} onChange={(e) => setTyped(e.target.value)} />
          </div>
        </Peek>
      )}
    </>
  );
}

const VERSIONS: VersionListProps['days'] = [
  {
    label: 'Today',
    versions: [
      { id: 'now', time: '14:20', who: 'Mila', tone: 'green', hint: 'The page now' },
      { id: 'agent', time: '11:48', who: 'Agent', tone: 'blue', hint: 'for Mila' },
    ],
  },
  { label: '28 December', versions: [{ id: 'long', time: '09:02', who: 'Maximiliane Oppenheimer-Schwarzenberg', tone: 'purple', hint: 'for somebody with a long name' }] },
];

const TEMPLATES: TemplateCard[] = [
  {
    id: 'brief',
    title: 'Project brief',
    icon: <SymbolGlyph value="🚀" />,
    description: 'What we make, for whom, and by when: to be filled in before the first meeting, not after it.',
    tags: [
      { name: 'project', hue: 'blue', colour: 'blue' },
      { name: 'planning', hue: 'green', colour: 'green' },
    ],
  },
  { id: 'retro', title: 'Looking back', icon: DOT, tags: [] },
  { id: 'long', title: 'A template with a title that is long enough to go on below, with averylongwordthatfitsnowhereonalineofthislist', icon: DOT, description: 'Short.', tags: [] },
];

function FullScreenDemo() {
  const [form, setForm] = useState<'' | 'wide' | 'list' | 'version'>('');
  const [on, setOn] = useState('agent');
  const from = useRef<HTMLElement | null>(null);
  const open = (next: 'wide' | 'list') => (e: { currentTarget: HTMLElement }) => {
    from.current = e.currentTarget;
    setForm(next);
  };
  const finger = form !== 'wide';
  const list = (
    <VersionList
      days={VERSIONS}
      current={on}
      follow={!finger}
      autoFocus
      touch={finger}
      onPick={(id) => {
        setOn(id);
        if (finger) setForm('version');
      }}
    />
  );
  return (
    <>
      <Button onClick={open('wide')}>Fill the window</Button>
      <Button onClick={open('list')}>In two steps, on a phone</Button>
      {form && (
        <FullScreen
          title="Version history"
          note="A page with a title that is long enough to be cut off in the head of a screen"
          closeLabel="Close"
          onClose={() => setForm('')}
          back={form === 'version' ? { label: 'Back to the versions', onBack: () => setForm('list') } : undefined}
          returnTo={() => from.current}
          touch={finger}
          aside={form === 'version' ? undefined : list}
          asideLabel="Versions"
          asideFoot="The newest 50 versions are kept."
          bodyLabel="The chosen version"
          shows={on}
          bar={<span className="mr-auto text-md font-button">Today, 11:48</span>}
          foot={
            form === 'version' && (
              <Button emphasis="high" tone="primary" size="finger">
                Restore this version
              </Button>
            )
          }
        >
          {form !== 'list' && (
            <>
              <h2 className="m-0 font-mono text-xl font-button">Launch the website</h2>
              <p className="m-0 text-lg leading-body">{LONG}</p>
            </>
          )}
        </FullScreen>
      )}
    </>
  );
}

const SELECT_LABELS = { search: 'Search…', empty: 'Nothing to choose from.', more: (n: number) => `${n} more`, done: 'Done', back: 'Back' };
const SORT_LABELS = { move: (n: string) => `Move ${n}`, up: 'Move up', down: 'Move down', back: 'Back' };

/** One list, and one in two groups with a way to add to each. */
function SortDemo({ finger = false, onLast }: { finger?: boolean; onLast: (what: string) => void }) {
  const at = finger ? ' on a phone' : '';
  const [plain, setPlain] = useState(['Status', 'Due', LONG]);
  const [groups, setGroups] = useState({ todo: ['Next', LONG], done: ['Done'] });
  const [shown, setShown] = useState(['Next', LONG, 'Done']);
  const [off, setOff] = useState([LONG]);
  const eye = (name: string) => ({ on: !off.includes(name), label: `${off.includes(name) ? 'Show' : 'Hide'} ${name}` });
  const chip = (name: string) => ({ key: name, name, content: <OptionChip kind="option" hue={name === 'Done' ? 'green' : 'blue'} label={name} /> });
  const move = (key: string, group: string, index: number) => {
    const rest = { todo: groups.todo.filter((x) => x !== key), done: groups.done.filter((x) => x !== key) };
    setGroups({ ...rest, [group]: [...rest[group as 'todo'].slice(0, index), key, ...rest[group as 'todo'].slice(index)] });
  };
  return (
    <div className="flex w-full flex-wrap items-start gap-300">
      <div className="w-popover-width max-w-full">
        <SortList
          label={`Properties to sort${at}`}
          finger={finger}
          groups={[{ key: 'all', entries: plain.map((name) => ({ key: name, name, detail: 'Multi-select', content: <><span className="flex text-text-muted">{DOT}</span><span className="truncate">{name}</span></> })) }]}
          labels={SORT_LABELS}
          onOpen={(k) => onLast(`sort open ${k}`)}
          onMove={(key, _, index) => {
            const rest = plain.filter((x) => x !== key);
            setPlain([...rest.slice(0, index), key, ...rest.slice(index)]);
          }}
        />
      </div>
      <div className="w-popover-width max-w-full">
        <SortList
          label={`Options to sort${at}`}
          finger={finger}
          groups={(['todo', 'done'] as const).map((g) => ({ key: g, label: g === 'todo' ? `To-do${at}` : `Complete${at}`, entries: groups[g].map(chip), end: <AddLine label="Option" name={`Option in ${g}`} finger={finger} onAdd={(name) => setGroups({ ...groups, [g]: [...groups[g], name] })} /> }))}
          labels={SORT_LABELS}
          onOpen={(k) => onLast(`sort open ${k}`)}
          onMove={move}
        />
      </div>
      <div className="w-popover-width max-w-full">
        <SortList
          label={`Groups to show${at}`}
          finger={finger}
          groups={[{ key: 'all', label: `Order, for everyone${at}`, entries: [...shown.map((name) => ({ ...chip(name), eye: eye(name) })), { key: 'none', name: 'No Status', content: <span className="truncate">No Status</span>, fixed: true, eye: eye('No Status') }] }]}
          labels={SORT_LABELS}
          onEye={(k) => {
            const name = k === 'none' ? 'No Status' : k;
            onLast(`sort eye ${name}`);
            setOff(off.includes(name) ? off.filter((x) => x !== name) : [...off, name]);
          }}
          onMove={(key, _, index) => {
            const rest = shown.filter((x) => x !== key);
            setShown([...rest.slice(0, index), key, ...rest.slice(index)]);
          }}
        />
      </div>
    </div>
  );
}

function PartsDemo({ finger = false, onLast }: { finger?: boolean; onLast: (what: string) => void }) {
  const at = finger ? ' on a phone' : '';
  const [type, setType] = useState('b');
  const [several, setSeveral] = useState(['o1']);
  const [secret, setSecret] = useState('');
  const [hue, setHue] = useState<'gray' | 'orange' | 'blue'>('blue');
  const [step, setStep] = useState<'list' | 'one'>('list');
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const common = { finger, labels: SELECT_LABELS };
  return (
    <div className="flex w-full flex-wrap items-start gap-300">
      <div className="w-popover-width max-w-full">
        <PanelSection>
          <SavedField label={`A name${at}`} value="Estimate" finger={finger} refuse={(x) => (x ? undefined : 'Enter a name.')} onSave={(x) => onLast(`saved ${x}`)} />
          <Setting label="Type" finger={finger}>
            <SelectSetting {...common} label={`Type${at}`} choices={[{ key: 'a', text: 'Text' }, { key: 'b', text: LONG }]} value={[type]} placeholder="Choose" onPick={setType} />
          </Setting>
          <Setting label="Only rows where the name is long" finger={finger}>
            <SelectSetting {...common} label={`Several${at}`} multiple choices={MANY} value={several} placeholder="Choose" onPick={(k) => setSeveral(several.includes(k) ? several.filter((x) => x !== k) : [...several, k])} />
            <SelectSetting {...common} label={`Empty${at}`} choices={[]} value={[]} placeholder="Choose a relation" onPick={() => {}} />
            <SelectSetting {...common} label={`Off${at}`} disabled choices={[]} value={[]} placeholder="Choose a property" onPick={() => {}} />
          </Setting>
          <ColourList label={`Colour${at}`} hues={[{ hue: 'gray', name: 'Gray' }, { hue: 'orange', name: 'Orange' }, { hue: 'blue', name: 'Blue' }]} value={hue} finger={finger} onPick={(h) => setHue(h as 'gray')} />
          <PanelStep label="Columns" value={`Status${at}`} finger={finger} onClick={() => onLast('step columns')} />
          <PanelStep label="Sub-group" value={LONG} finger={finger} onClick={() => onLast('step lanes')} />
          <PanelAction icon={DOT} label="Duplicate property" finger={finger} onClick={() => onLast('duplicate')} />
          <PanelAction icon={DOT} label="Delete property" tone="danger" finger={finger} onClick={() => onLast('delete')} />
          <PanelNote>Anyone with this link can view this page (read-only).</PanelNote>
          <PanelInput
            label={`Address${at}`}
            value="https://nigari.example.com/public/4f9c2ab1e07d3856c2f1a904bb73e5d81c6a"
            finger={finger}
            action={
              <Button size={finger ? 'finger' : 'md'} onClick={() => onLast('copy')}>
                Copy link
              </Button>
            }
          />
          <Setting label="Password (optional)" finger={finger}>
            <PanelInput label={`Password${at}`} secret value={secret} finger={finger} onChange={setSecret} onEnter={() => onLast('enter')} />
          </Setting>
          <PanelNote tone="danger">{`Sharing failed${at}`}</PanelNote>
          <PanelButtons>
            <Button size={finger ? 'finger' : 'sm'} onClick={() => onLast('new link')}>
              New link
            </Button>
            <Button size={finger ? 'finger' : 'sm'} tone="destructive" onClick={() => onLast('stop')}>
              Stop sharing
            </Button>
          </PanelButtons>
        </PanelSection>
      </div>
      <Button ref={button} size={finger ? 'finger' : 'sm'} onClick={() => setOpen(true)}>
        {`A panel in steps${at}`}
      </Button>
      <EditorPanel
        open={open}
        onClose={() => setOpen(false)}
        from={button}
        sheet={finger}
        label={step === 'list' ? 'Properties' : 'Edit property'}
        doneLabel="Done"
        step={step}
        head={{ detail: step === 'list' ? LONG : undefined, back: step === 'one' ? { label: 'Back', onBack: () => setStep('list') } : undefined }}
        foot={<PanelAction icon={PLUS} label="New property" finger={finger} onClick={() => onLast('new property')} />}
      >
        {step === 'list' ? (
          <SortList label="Steps" finger={finger} returnTo="due" groups={[{ key: 'all', entries: [{ key: 'due', name: 'Due', content: 'Due', detail: 'Date' }] }]} labels={SORT_LABELS} onOpen={() => setStep('one')} onMove={() => {}} />
        ) : (
          <PanelSection>
            <SavedField first label="Property name" value="Due" finger={finger} onSave={() => {}} />
          </PanelSection>
        )}
      </EditorPanel>
    </div>
  );
}

function PropertiesDemo({ finger, menu }: { finger?: boolean; menu?: (what: string) => void }) {
  const [open, setOpen] = useState(!!finger);
  const at = finger ? ' on a phone' : '';
  return (
    <div className="w-dialog-width-sm max-w-full">
      <PropertyList
        label={`Properties${at}`}
        finger={finger}
        items={[
          { key: 'status', label: 'Status', value: <OptionChip kind="option" hue="blue" label="Doing" /> },
          { key: 'note', label: 'A property name that is longer than its column', value: <span className="min-w-0 text-sm break-words">{LONG}</span> },
          { key: 'due', label: 'Due', value: <span className="text-sm text-text-muted">Empty</span> },
        ]}
        folded={[
          { key: 'estimate', label: 'Estimate', value: <span className="text-sm">8</span> },
          { key: 'owner', label: 'Owner', value: <OptionChip kind="person" id="mila" label="Mila" /> },
        ]}
        more={{ text: `2 more properties${at}`, open, onToggle: () => setOpen(!open) }}
        menu={menu && { hint: 'Property actions', open: (key) => menu(`property menu ${key}`) }}
        add={menu && { text: `Add a property${at}`, open: () => menu('add a property') }}
      />
    </div>
  );
}

// Every type with its editor, in a cell's form and a phone's.
const EDIT_NAMES = { ...NAMES, refresh: () => {}, failed: () => undefined };
function EditDemo({ finger }: { finger?: boolean }) {
  const [values, setValues] = useState<Record<string, unknown>>(SAMPLE);
  const [empty, setEmpty] = useState<Record<string, unknown>>({});
  const row = (held: Record<string, unknown>, set: (next: Record<string, unknown>) => void, what: string) =>
    PROPS.map((p) => (
      <div key={p.id} data-prop={`${what} ${p.id}`} className="flex w-popover-width max-w-full flex-col gap-50">
        <span className="text-xs text-text-muted">{p.name}</span>
        <EditableValue
          prop={{ ...p, name: finger ? `${p.name}, on a phone, ${what}` : `${p.name}, ${what}` }}
          value={held[p.id]}
          names={EDIT_NAMES}
          line={!finger}
          finger={finger}
          onChange={(v) => set({ ...held, [p.id]: v })}
          place={`${what} ${p.id} ${finger}`}
          onAmend={(next) => set({ ...held, [p.id]: next(held[p.id]) })}
          onNewOption={async (_, name) => name.toLowerCase()}
          onError={() => {}}
        />
      </div>
    ));
  return (
    <div className="flex w-full flex-wrap gap-300">
      {row(values, setValues, 'filled')}
      {row(empty, setEmpty, 'empty')}
    </div>
  );
}

const MANY = Array.from({ length: 140 }, (_, i) => ({ key: `o${i}`, text: `Option ${i + 1}`, checked: i === 1 || i === 3, content: <OptionChip kind="option" hue={i % 2 ? 'blue' : 'yellow'} label={i === 2 ? LONG : `Option ${i + 1}`} /> }));
const LIST_LABELS = { moveUp: (n: string) => `Move ${n} up`, moveDown: (n: string) => `Move ${n} down`, remove: (n: string) => `Remove ${n}` };
function FilterBarDemo({ label, own, finger = false, onLast }: { label: string; own?: boolean; finger?: boolean; onLast: (what: string) => void }) {
  const phone = { sheet: finger, doneLabel: 'Done' };
  const names = ['Status', 'Owner', 'Due', 'Kind'];
  return (
    <FilterBar
      label={label}
      finger={finger}
      sort={own && <ChipPopover {...phone} icon={DOT} name="Due" text="earliest first" panelLabel="Sort">Sort</ChipPopover>}
      add={{
        label: 'Filter',
        searchLabel: 'Filter by…',
        empty: 'No properties',
        more: (n) => `${n} more`,
        doneLabel: 'Done',
        groups: [{ choices: names.map((n) => ({ key: n, text: n, checked: false, content: <span>{n}</span> })) }],
        onPick: (key) => onLast(`filter ${key}`),
      }}
      own={own ? { label: 'Only you see these changes', resetLabel: 'Reset', onReset: () => onLast('reset'), save: { label: 'Save for everyone', busy: false, onSave: () => onLast('save') } } : undefined}
    >
      {own && (
        <>
          <ChipPopover {...phone} name="Status" text="is not Done" panelLabel="Status filter">
            <OwnButtons wide finger={finger} label="Only you see these changes" resetLabel="Reset" onReset={() => onLast('reset')} save={{ label: 'Save for everyone', busy: false, onSave: () => onLast('save') }} />
          </ChipPopover>
          <ChipPopover {...phone} look="unset" name="Owner" panelLabel="Owner filter">
            Nothing yet
          </ChipPopover>
        </>
      )}
    </FilterBar>
  );
}

function ListsDemo({ finger, onLast }: { finger?: boolean; onLast: (what: string) => void }) {
  const [items, setItems] = useState<ChecklistEntry[]>([
    { id: 'a', text: 'Write the text', done: true },
    { id: 'b', text: LONG, done: false },
  ]);
  const at = finger ? ' on a phone' : '';
  return (
    <div className="flex w-full flex-wrap items-start gap-300">
      <div className="w-popover-width max-w-full">
        <ChoiceEditor label={`Many${at}`} finger={finger} multiple groups={[{ label: 'First', choices: MANY.slice(0, 2) }, { choices: MANY.slice(2) }]} searchLabel="Search or create…" empty="Nothing" more={(n) => `${n} more`} onPick={(k) => onLast(`choice ${k}`)} create={{ label: (n) => `Create “${n}”`, onCreate: (n) => onLast(`create ${n}`), first: true }} clear={{ label: 'Remove', onClear: () => onLast('choice cleared') }} />
      </div>
      <div className="w-popover-width max-w-full">
        <ChoiceEditor label={`None${at}`} finger={finger} multiple={false} groups={[]} searchLabel="Search…" empty="No options. Type to create one." more={String} onPick={() => {}} />
      </div>
      <div className="w-popover-width max-w-full">
        <ChecklistEditor
          items={items}
          finger={finger}
          labels={{ ...LIST_LABELS, item: `Sub-task${at}`, add: `Add sub-task${at}`, progress: `${items.filter((i) => i.done).length} / ${items.length}` }}
          onTick={(id, done) => setItems(items.map((i) => (i.id === id ? { ...i, done } : i)))}
          onRename={(id, text) => setItems(items.map((i) => (i.id === id ? { ...i, text } : i)))}
          onRemove={(id) => setItems(items.filter((i) => i.id !== id))}
          onAdd={(text) => setItems([...items, { id: text, text, done: false }])}
          onMove={(id, to) => {
            const rest = items.filter((i) => i.id !== id);
            setItems([...rest.slice(0, to), items.find((i) => i.id === id)!, ...rest.slice(to)]);
          }}
        />
      </div>
      <div className="w-popover-width max-w-full">
        <FilesEditor
          label={`Files${at}`}
          finger={finger}
          files={[
            { url: '/files/plan.pdf', name: 'plan.pdf', image: false },
            { url: '/files/long.txt', name: `${LONG}.txt`, image: false },
          ]}
          uploads={[
            { key: 'u', name: 'photo.png', share: 0.4 },
            { key: 'e', name: 'film.mov', share: 0, error: 'File too large (80 MB), 50 MB max.' },
          ]}
          labels={{ ...LIST_LABELS, add: `Add files${at}`, uploading: (n) => `Uploading ${n}`, dismiss: (n) => `Dismiss ${n}` }}
          onAdd={(f) => onLast(`files ${f.length}`)}
          onMove={(from, to) => onLast(`file ${from} to ${to}`)}
          onRemove={(i) => onLast(`file ${i} removed`)}
          onDismiss={(k) => onLast(`dismissed ${k}`)}
        />
      </div>
    </div>
  );
}

function NamingDemo({ stacked }: { stacked?: boolean }) {
  const [rows, setRows] = useState(NEXT);
  const [naming, setNaming] = useState(false);
  return (
    <div className="flex w-full min-w-0 flex-col gap-200">
      <Button size={stacked ? 'finger' : 'sm'} onClick={() => setNaming(true)}>
        {stacked ? 'Rename on a phone' : 'Rename'}
      </Button>
      <Table<Task>
        stacked={stacked}
        label={stacked ? 'Named on a phone' : 'Named'}
        nameLabel="Name"
        columns={TASK_COLUMNS}
        rows={rows}
        rowKey={taskKey}
        name={taskName}
        cell={taskCell}
        empty="No rows"
        naming={naming ? { row: 'spring', label: stacked ? 'Name on a phone' : 'Name', value: rows[0].title, onSave: (title) => setRows([{ ...rows[0], title }]), onClose: () => setNaming(false) } : undefined}
      />
    </div>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section data-section={id} aria-labelledby={`cat-${id}`} className="flex flex-col gap-300 py-400">
      <h2 id={`cat-${id}`} className="text-lg font-button text-text-default">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-150">
      <span className="text-xs text-text-muted">{label}</span>
      <div className="flex flex-wrap items-center gap-200">{children}</div>
    </div>
  );
}

// A picture for a card, with no file to fetch.
const PICTURE = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 9"><path fill="#7aa" d="M0 0h16v9H0z"/><path fill="#355" d="M0 9l5-5 3 3 3-4 5 6z"/></svg>')}`;
const chip = (label: string, hue: Hue, key = label) => ({ key, label: 'Tags', value: <OptionChip kind="option" hue={hue} label={label} /> });
const LONG_CARD: CardContent = {
  name: `Write the release notes. ${LONG}`,
  href: '#long',
  chips: [chip('Site', 'teal'), chip(LONG, 'orange')],
  facts: [
    { key: 'owner', label: 'Owner', value: <OptionChip kind="person" id="u1" label={`Ann. ${LONG}`} /> },
    { key: 'due', label: 'Due', value: 'Whenever the last change is in and somebody has read it' },
    { key: 'estimate', label: 'Estimate', value: '5', named: true },
  ],
  rest: { more: '+2 more', less: 'Show less', values: [{ key: 'where', label: 'Where', value: 'Ghent', named: true }, { key: 'note', label: 'Note', value: LONG, named: true }] },
};
/** A card's values that are changed on it: one filled, one without. */
function CardField({ prop, first, finger }: { prop: PropDef; first?: unknown; finger?: boolean }) {
  const [value, setValue] = useState(first);
  return <EditableValue prop={prop} value={value} names={EDIT_NAMES} line finger={finger} empty={prop.name} place={`card ${prop.id} ${finger}`} onChange={setValue} onAmend={(next) => setValue(next(value))} onNewOption={async (_, name) => name.toLowerCase()} onError={() => {}} />;
}
const cardFields = (finger?: boolean) =>
  (['status', 'select'] as const).map((id) => {
    const prop = PROPS.find((p) => p.id === id)!;
    return { key: id, label: prop.name, value: <CardField prop={prop} first={id === 'status' ? 'doing' : undefined} finger={finger} /> };
  });

const PICTURES: CardContent['picture'][] = [PICTURE, { gradient: 'linear-gradient(120deg,#4fa872,#2f7d4f)' }, { symbol: '📦' }, { symbol: '' }];
/** `many`: five hundred cards. */
function GalleryDemo({ label, finger, many, onLast }: { label: string; finger?: boolean; many?: boolean; onLast: (what: string) => void }) {
  const [named, setNamed] = useState<string | null>(null);
  const card = useMemo(() => (j: Job): CardContent => ({ ...jobCard(j), rest: undefined, picture: PICTURES[(many ? MANY_JOBS : JOBS).indexOf(j) % 4], fields: cardFields(finger) }), [many, finger]);
  const stable = useMemo(() => ({ open: (j: Job, e: MouseEvent) => (e.preventDefault(), onLast(`gallery open ${j.id}`)), menu: { label: (j: Job) => `Actions for ${j.title || 'the notes'}`, open: (j: Job) => (onLast(`gallery menu ${j.id}`), setNamed(j.id)) } }), [onLast]);
  return <Gallery<Job> label={label} rows={many ? MANY_JOBS : JOBS} cardKey={jobKey} card={card} onOpen={stable.open} menu={stable.menu} naming={named ? { card: named, label: 'Name', value: '', onSave: (name) => onLast(`gallery name ${name}`), onClose: () => setNamed(null) } : undefined} current="links" finger={finger} />;
}

function CardsDemo({ finger, onLast }: { finger?: boolean; onLast: (what: string) => void }) {
  const [open, setOpen] = useState(false);
  const menu = (of: string) => ({ label: `Actions for ${of}`, open: () => onLast(`card menu ${of}`) });
  return (
    <div className="flex w-popover-width max-w-full flex-col gap-200">
      <Card name="Only a name" href="#only" finger={finger} />
      <Card {...LONG_CARD} finger={finger} open={open} onToggle={() => setOpen(!open)} menu={menu('the long one')} />
      <Card name="With a picture" href="#picture" picture={PICTURE} icon="🌐" facts={[{ key: 'due', label: 'Due', value: '23 Dec' }]} finger={finger} menu={menu('the picture')} />
      <Card name="A gradient, and values to change" href="#gradient" picture={{ gradient: 'linear-gradient(135deg,#a1c4fd,#c2e9fb 45%,#6aa9e0)' }} fields={cardFields(finger)} finger={finger} menu={menu('the gradient')} />
      <Card name="An emoji" href="#emoji" picture={{ symbol: '🚀' }} finger={finger} />
      <Card name="An icon" href="#icon" picture={{ symbol: 'lucide:Rocket:blue' }} finger={finger} />
      <Card name="No picture, or one that does not load" href="#broken" picture="data:image/png;base64,AA" finger={finger} />
      <Card name="Its page is open beside it" href="#current" current finger={finger} />
      <Card name="Held by a finger" href="#held" drag="held" finger={finger} />
      <Card name="On its way from here" href="#lifted" drag="lifted" finger={finger} />
    </div>
  );
}

type Job = { id: string; title: string; column: string; lane: string; /** A second column it stands in. */ also?: string; tags?: string[]; owner?: string; due?: string; long?: boolean };
const COLUMN_HUES: [string, Hue][] = [['Doing', 'blue'], ['Next', 'yellow'], ['Review', 'purple'], ['Done', 'green']];
const JOBS: Job[] = [
  { id: 'launch', title: 'Launch the website', column: 'Doing', lane: 'Site', tags: ['Site'], owner: 'Mila', due: '23 Dec' },
  { id: 'notes', title: '', column: 'Doing', lane: 'Site', long: true },
  { id: 'backups', title: 'Check the backups', column: 'Doing', lane: 'Office', tags: ['Ops'], owner: 'Sam', due: '28 Dec' },
  { id: 'spring', title: 'Plan the spring release', column: 'Next', lane: 'Site', owner: 'Frank', due: '5 Jan' },
  { id: 'links', title: 'Check the links', column: 'Next', also: 'Doing', lane: 'Site' },
  { id: 'handbook', title: 'Tidy the handbook', column: 'Next', lane: 'Office', owner: 'Mila', due: '8 Jan' },
  { id: 'mail', title: 'Move the mail server', column: 'Done', lane: 'Office', tags: ['Ops'], owner: 'Sam', due: '18 Dec' },
];
const jobKey = (j: Job) => j.id;
const jobCard = (j: Job): CardContent =>
  j.long
    ? LONG_CARD
    : {
        name: j.title,
        href: `#${j.id}`,
        chips: j.tags?.map((x) => chip(x, x === 'Site' ? 'teal' : 'orange')),
        facts: [...(j.owner ? [{ key: 'owner', label: 'Owner', value: <OptionChip kind="person" id={j.owner} label={j.owner} /> }] : []), ...(j.due ? [{ key: 'due', label: 'Due', value: j.due }] : [])],
      };
/** Five hundred cards in the first of forty columns, two in each other. */
const FORTY_COLUMNS = Array.from({ length: 40 }, (_, i): [string, Hue] => [`Column ${i + 1}`, COLUMN_HUES[i % 4][1]]);
const MANY_JOBS: Job[] = Array.from({ length: 578 }, (_, i) => ({ id: `j${i + 1}`, title: `Job ${i + 1}`, column: `Column ${i < 500 ? 1 : 2 + ((i - 500) % 39)}`, lane: i % 2 ? 'Site' : 'Office' }));

function BoardDemo({ label, finger, reader, laned, many, arranged, onLast }: { label: string; finger?: boolean; reader?: boolean; laned?: boolean; many?: boolean; /** Its headings are buttons, and all but the last can be moved. */ arranged?: boolean; onLast: (what: string) => void }) {
  const [jobs, setJobs] = useState(many ? MANY_JOBS : JOBS);
  const [folded, setFolded] = useState<string[]>([]);
  const [order, setOrder] = useState(() => COLUMN_HUES.map(([key]) => key));
  const count = (n: number) => ({ count: String(n), countLabel: n === 1 ? '1 card' : `${n} cards` });
  const { columns, lanes, cards } = useMemo(() => {
    const cells = new Map<string, Job[]>();
    for (const j of [...jobs, ...jobs.flatMap((x) => (x.also ? [{ ...x, column: x.also }] : []))]) for (const at of [j.column, `${j.lane}/${j.column}`]) cells.set(at, [...(cells.get(at) ?? []), j]);
    const none: Job[] = [];
    return {
      columns: (many ? FORTY_COLUMNS : order.map((key) => COLUMN_HUES.find((c) => c[0] === key)!)).map(([key, hue]): BoardColumn => ({ key, label: key, fixed: key === order[order.length - 1], heading: <OptionChip kind="option" hue={hue} label={key} />, ...count(cells.get(key)?.length ?? 0) })),
      lanes: ['Site', 'Office', LONG].map((key): BoardLane => ({ key, label: key, heading: <OptionChip kind="option" hue="gray" label={key} />, ...count(jobs.filter((j) => j.lane === key).length), open: !folded.includes(key), toggleLabel: `Cards of ${key}` })),
      cards: ({ column, lane }: BoardCell) => cells.get(lane === undefined ? column : `${lane}/${column}`) ?? none,
    };
  }, [jobs, folded, many, order]);
  const stable = useMemo(() => ({ open: (j: Job, e: MouseEvent) => (e.preventDefault(), onLast(`card open ${j.id}`)), menu: { label: (j: Job) => `Actions for ${j.title || 'the notes'}`, open: (j: Job) => onLast(`card menu ${j.id}`) } }), [onLast]);
  return (
    <Board<Job>
      label={label}
      finger={finger}
      columns={columns}
      lanes={laned ? lanes : undefined}
      onToggleLane={(key) => setFolded(folded.includes(key) ? folded.filter((x) => x !== key) : [...folded, key])}
      columnMenu={arranged ? { label: (c) => `Column actions: ${c.label}`, open: (key) => onLast(`column menu ${key}`) } : undefined}
      moveColumn={
        arranged
          ? (key, gap) => {
              onLast(`column move ${key} ${gap}`);
              const rest = order.filter((k) => k !== key);
              const next = order.slice(gap).find((k) => k !== key);
              const at = next === undefined ? rest.length : rest.indexOf(next);
              setOrder([...rest.slice(0, at), key, ...rest.slice(at)]);
            }
          : undefined
      }
      cards={cards}
      cardKey={jobKey}
      card={jobCard}
      onOpen={stable.open}
      menu={stable.menu}
      current={many ? undefined : 'handbook'}
      add={reader ? undefined : { label: (c, l) => `New in ${c.label}${l ? `, ${l.label}` : ''}`, add: (at) => onLast(`card new ${at.lane ?? ''} ${at.column}`) }}
      // Done takes no card here, as a refusal; elsewhere a card lands on top.
      move={reader ? undefined : { place: (_, _from, to) => (to.column === 'Done' ? null : 0), move: (j, from, to) => {
        onLast(`card move ${j.id} ${from.column} ${to.column}${to.lane ? ` ${to.lane}` : ''}`);
        const was = jobs.find((x) => x.id === j.id)!;
        setJobs([{ ...was, ...(was.also === from.column ? { also: to.column } : { column: to.column }), lane: to.lane ?? was.lane }, ...jobs.filter((x) => x !== was)]);
      } }}
      hidden={many ? undefined : { text: '1 column is hidden: Dropped, 2 cards.', show: { text: 'Show', onClick: () => onLast('show hidden') } }}
    />
  );
}

type Dated = { id: string; title: string; day: string | null; hue?: Hue; icon?: string };
const DATED: Dated[] = [
  { id: 'c-offer', title: 'Send the offer', day: '2026-12-01', hue: 'green' },
  { id: 'c-long', title: `Print the brochure. ${LONG}`, day: '2026-12-08', hue: 'yellow' },
  { id: 'c-plain', title: 'Without a colour', day: '2026-12-08' },
  { id: 'c-pages', title: 'Contact page', day: '2026-12-24', hue: 'blue', icon: '📮' },
  { id: 'c-launch', title: 'Launch the website', day: '2026-12-24', hue: 'purple' },
  { id: 'c-backups', title: 'Check the backups', day: '2026-12-24', hue: 'blue' },
  { id: 'c-mail', title: 'Move the mail server', day: '2026-12-24', hue: 'red' },
  { id: 'c-party', title: 'Order for the party', day: '2026-12-24', hue: 'teal' },
  { id: 'c-spring', title: 'Plan the spring release', day: '2027-01-02', hue: 'orange' },
  { id: 'c-idea', title: 'An idea', day: null, hue: 'gray' },
  { id: 'c-later', title: 'Some day', day: null },
];
const inUtc = (style: Intl.DateTimeFormatOptions) => (d: string) => new Intl.DateTimeFormat('en-GB', { ...style, timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`));
const dayMonth = inUtc({ day: 'numeric', month: 'long' });
const WORDS: CalendarWords = {
  month: inUtc({ month: 'long', year: 'numeric' }),
  weekdays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((long) => ({ long, short: long.slice(0, 3) })),
  previous: 'Previous month',
  next: 'Next month',
  today: 'Today',
  number: (d) => String(Number(d.slice(8))),
  day: inUtc({ weekday: 'long', day: 'numeric', month: 'long' }),
  marks: (d, n) => `${dayMonth(d)}, ${n} rows`,
  add: (d) => `New on ${dayMonth(d)}`,
  more: (n, d) => ({ text: `${n} more`, label: `${n} more on ${dayMonth(d)}` }),
  showMore: 'Show more',
  none: 'Nothing on this day.',
  done: 'Done',
};
function CalendarDemo({ label, finger, reader, bare, onLast }: { label: string; finger?: boolean; reader?: boolean; /** No rows at all. */ bare?: boolean; onLast: (what: string) => void }) {
  const [rows, setRows] = useState(bare ? [] : DATED);
  const [day, setDay] = useState('2026-12-24');
  const [named, setNamed] = useState<string | null>(null);
  const undated = rows.filter((r) => !r.day);
  return (
    <Calendar<Dated>
      label={label}
      day={day}
      onDay={setDay}
      today="2026-12-21"
      weekStart={1}
      words={WORDS}
      rows={(d) => rows.filter((r) => r.day === d)}
      rowKey={(r) => r.id}
      row={(r) => ({ name: r.title, href: `#${r.id}`, icon: r.icon, hue: r.hue, about: r.hue && `Status: ${r.hue}`, line: r.hue && <span className="flex"><OptionChip kind="option" hue={r.hue} label={r.hue} /></span> })}
      undated={{ rows: undated, text: `${undated.length} without a date`, title: 'Without a date' }}
      onOpen={(r, e) => (e.preventDefault(), onLast(`day open ${r.id}`))}
      menu={{ label: (r) => `Actions for ${r.title}`, open: (r) => (onLast(`day menu ${r.id}`), !reader && setNamed(r.id)) }}
      naming={named ? { row: named, label: 'Name', value: rows.find((r) => r.id === named)!.title, onSave: (title) => setRows(rows.map((r) => (r.id === named ? { ...r, title } : r))), onClose: () => setNamed(null) } : undefined}
      current="c-offer"
      add={reader ? undefined : (d) => onLast(`day new ${d}`)}
      move={reader ? undefined : (r, to) => (onLast(`day move ${r.id} ${to}`), setRows(rows.map((x) => (x.id === r.id ? { ...x, day: to } : x))))}
      empty={bare ? 'No rows yet.' : undefined}
      finger={finger}
    />
  );
}

type Spanned = Dated & { bar: Bar | null };
const SPANS: Spanned[] = [
  { id: 't-offer', title: 'Send the offer', hue: 'green', bar: { from: '2026-12-01', to: '2026-12-04' }, day: null },
  { id: 't-long', title: `Print the brochure. ${LONG}`, hue: 'yellow', bar: { from: '2026-12-08', to: '2026-12-22' }, day: null },
  { id: 't-day', title: 'One day, without a colour', bar: { from: '2026-12-24', to: '2026-12-24' }, day: null },
  { id: 't-pages', title: 'Contact page', hue: 'blue', icon: '📮', bar: { from: '2026-12-21', to: '2027-01-08' }, day: null },
  { id: 't-spring', title: 'Plan the spring release', hue: 'orange', bar: { from: '2027-02-02', to: '2027-03-19' }, day: null },
  { id: 't-idea', title: 'An idea', hue: 'gray', bar: null, day: null },
];
const SPAN_WORDS: TimelineWords = {
  period: (a, b) => (a === b ? inUtc({ month: 'long', year: 'numeric' })(a) : `${inUtc({ month: 'long', year: 'numeric' })(a)} to ${inUtc({ month: 'long', year: 'numeric' })(b)}`),
  tick: (d, scale) => inUtc(scale === 'month' ? { month: 'short', year: 'numeric' } : { day: 'numeric', month: 'short' })(d),
  span: (a, b) => (a === b ? dayMonth(a) : `${dayMonth(a)} to ${dayMonth(b)}`),
  add: (d) => `New on ${dayMonth(d)}`,
  scale: 'Scale',
  scales: { day: 'Day', week: 'Week', month: 'Month' },
  today: 'Today',
  name: 'Name',
  showMore: 'Show more',
  done: 'Done',
};
const spanKey = (r: Spanned) => r.id;
const spanOf = (r: Spanned) => r.bar!;
const spanRow = (r: Spanned) => ({ name: r.title, href: `#${r.id}`, icon: r.icon, hue: r.hue, about: r.hue && `Status: ${r.hue}` });
const CHARTED: ChartPart[] = [
  { key: 'todo', label: 'To do', value: 12, text: '12', token: '--color-data-1', hint: 'Click to view data' },
  { key: 'doing', label: 'In progress, waiting for an answer from the printer before anything else can be done', value: 7, text: '7', token: '--color-data-2', hint: 'Click to view data' },
  { key: 'done', label: 'Done', value: 1204, text: '1,204', token: '--color-data-3', hint: 'Click to view data' },
  { key: 'none', label: 'No value', value: null, text: '—', token: '--color-data-gray-medium', hint: 'Click to view data' },
];
function ChartDemo({ caption, shape, legend = 'bottom', values, still, finger, table, onLast }: { caption: string; shape: ChartShape; legend?: 'bottom' | 'right' | 'none'; values?: boolean; /** Its parts do nothing. */ still?: boolean; finger?: boolean; table?: boolean; onLast: (what: string) => void }) {
  const [chosen, setChosen] = useState<string | null>(still ? null : 'done');
  const parts = useMemo(() => (still ? CHARTED.map((p) => ({ ...p, hint: undefined })) : CHARTED), [still]);
  return (
    <ChartFrame
      caption={caption}
      flush
      actions={<Button emphasis="low" size={finger ? 'finger' : 'sm'} icon={DOT} label={`Settings of ${caption}`} onClick={() => onLast(`settings ${caption}`)} />}
      notes={[{ key: 'sum', text: '4 groups · largest: Done, 1,204' }]}
      below={
        table && (
          <ChartTable
            caption={`${caption}, in rows`}
            head={['Status', 'Count of rows', 'Rows']}
            rows={[...CHARTED.map((p) => ({ key: p.key, name: p.label, value: p.text, rows: p.text })), { key: 'gone', name: 'Dropped (hidden)', value: '3', rows: '3', hidden: true }]}
          />
        )
      }
    >
      <Chart
        shape={shape}
        parts={parts}
        height="small"
        partsLabel={`Groups of ${caption}`}
        legend={legend}
        values={values ? (v) => String(v) : undefined}
        centre={shape === 'donut' ? { value: '1,223', label: 'Total' } : undefined}
        chosen={still ? undefined : chosen}
        onChoose={(key) => (onLast(`chart ${key}`), setChosen(key === chosen ? null : key))}
        finger={finger}
      />
    </ChartFrame>
  );
}
function TimelineDemo({ label, finger, reader, bare, onLast }: { label: string; finger?: boolean; reader?: boolean; /** No rows at all. */ bare?: boolean; onLast: (what: string) => void }) {
  const [rows, setRows] = useState(bare ? [] : SPANS);
  const [scale, setScale] = useState<TimelineScale | undefined>();
  const [named, setNamed] = useState<string | null>(null);
  const undated = rows.filter((r) => !r.bar);
  return (
    <Timeline<Spanned>
      label={label}
      today="2026-12-21"
      weekStart={1}
      scale={scale}
      onScale={(to) => (onLast(`span scale ${to}`), setScale(to))}
      words={SPAN_WORDS}
      rows={rows.filter((r) => r.bar)}
      rowKey={spanKey}
      row={spanRow}
      bar={spanOf}
      undated={{ rows: undated, text: `${undated.length} without a date`, title: 'Without a date' }}
      onOpen={(r, e) => (e.preventDefault(), onLast(`span open ${r.id}`))}
      menu={{ label: (r) => `Actions for ${r.title}`, open: (r) => (onLast(`span menu ${r.id}`), !reader && r.bar && setNamed(r.id)) }}
      naming={named ? { row: named, label: 'Name', value: rows.find((r) => r.id === named)!.title, onSave: (title) => setRows(rows.map((r) => (r.id === named ? { ...r, title } : r))), onClose: () => setNamed(null) } : undefined}
      current="t-offer"
      add={reader ? undefined : (d) => onLast(`span new ${d}`)}
      move={reader ? undefined : { ends: true, drag: (r, part, by) => barDragged(r.bar!, part, by, r.bar!.from, r.bar!.to), to: (r, bar) => (onLast(`span move ${r.id} ${bar.from} ${bar.to}`), setRows(rows.map((x) => (x.id === r.id ? { ...x, bar } : x)))) }}
      empty={bare ? 'No rows yet.' : undefined}
      finger={finger}
    />
  );
}

const SCALE_ITEMS = [
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
] as const;
function ToggleGroupDemo({ label, finger, onLast }: { label: string; finger?: boolean; onLast: (what: string) => void }) {
  const [value, setValue] = useState<TimelineScale>('week');
  return <ToggleGroup label={label} items={SCALE_ITEMS} value={value} finger={finger} onChange={(to) => (onLast(`toggle ${to}`), setValue(to))} />;
}

const dayRow = (r: Dated) => ({ name: r.title, href: `#list-${r.id}`, icon: r.icon, hue: r.hue, about: r.hue && `Status: ${r.hue}`, line: r.hue && <span className="flex"><OptionChip kind="option" hue={r.hue} label={r.hue} /></span> });
const FORM_CHOICES = [
  { value: 'a', label: 'Workshop' },
  { value: 'b', label: 'Talk' },
  { value: 'c', label: LONG },
];

/** `wide`: who made it sees it, and changes its heading. `visitor`: what is
 *  wrong is said. `phone`: for a finger. */
function FormDemo({ at, onLast }: { at: 'wide' | 'visitor' | 'phone'; onLast: (what: string) => void }) {
  const [text, setText] = useState<Record<string, string>>({ long: at === 'visitor' ? LONG : '' });
  const [several, setSeveral] = useState<string[]>(['a']);
  const [tick, setTick] = useState(at !== 'wide');
  const [head, setHead] = useState({ title: 'Sign up', description: '' });
  const finger = at === 'phone';
  const field = (name: string) => ({ name, finger, value: text[name] ?? '', onChange: (next: string) => setText((now) => ({ ...now, [name]: next })) });
  const wrong = at === 'visitor';
  const form = (
    <FormCard
      label={`Sign up, ${at}`}
      finger={finger}
      busy={false}
      top={
        at === 'wide' && (
          <FormShare label="Sharing" state="Public: anyone with the link can fill it in." note="The link opens the first form, “Intake”." link="https://nigari.example.com/form/8c1f4a2e" linkLabel="Public link">
            <Button size="sm" onClick={() => onLast('form copy')}>
              Copy link
            </Button>
            <Button size="sm" onClick={() => onLast('form revoke')}>
              Revoke
            </Button>
          </FormShare>
        )
      }
      heading={
        <FormHeading
          level={2}
          title={head.title}
          description={at === 'wide' ? head.description : 'Tell us what you would like to bring.\nWe answer within a week.'}
          symbol={at === 'wide' ? undefined : <SymbolGlyph value="🎪" large />}
          edit={at === 'wide' ? { titleLabel: 'Heading', titleHint: 'Events', descriptionLabel: 'Description', descriptionHint: 'Description (optional): explains what the form is for.', onTitle: (title) => setHead((now) => ({ ...now, title })), onDescription: (description) => setHead((now) => ({ ...now, description })) } : undefined}
        />
      }
      submit="Submit"
      message={wrong && <Alert>The form was not sent: the server could not be reached. What you filled in is still here.</Alert>}
      foot={at !== 'wide' && 'Made with nigari'}
      onSubmit={(el) => {
        const half = halfTyped(el);
        if (half) focusField(el, half);
        onLast(half ? `form half ${half}` : 'form sent');
      }}
    >
      <FormField kind="text" label="Title" required="Required" hint="Name of the entry" error={wrong ? 'Fill in the title.' : undefined} {...field('title')} />
      <FormField kind="text" label={LONG} {...field('long')} />
      <FormField kind="number" label="How many people" error={wrong ? 'This is not complete. Finish it, or empty it.' : undefined} {...field('number')} />
      <FormField kind="date" label="Day" {...field('date')} />
      <FormField kind="one" label="Kind" choices={[{ value: 'x', label: 'New', group: 'To-do' }, { value: 'y', label: 'Done', group: 'Complete' }, { value: 'z', label: 'Other' }]} none="No choice" {...field('one')} />
      <FormField kind="several" name="several" label="Topics" choices={FORM_CHOICES} empty="No options defined" value={several} onChange={setSeveral} finger={finger} />
      <FormField kind="several" name="none" label="Without options" choices={[]} empty="No options defined" value={[]} onChange={() => {}} finger={finger} />
      <FormField kind="tick" name="tick" label="I have read the rules" value={tick} onChange={setTick} finger={finger} />
      <FormField kind="other" name="files" label="Slides" finger={finger}>
        <FilesEditor label={`Slides, ${at}`} closed finger={finger} files={[{ url: '/files/plan.pdf', name: 'plan.pdf', image: false }]} uploads={[{ key: 'u', name: 'photo.png', share: 0.4 }]} labels={{ ...LIST_LABELS, add: 'Add files', uploading: (n) => `Uploading ${n}`, dismiss: (n) => `Dismiss ${n}` }} onAdd={(f) => onLast(`form files ${f.length}`)} onMove={() => {}} onRemove={() => onLast('form file removed')} onDismiss={() => {}} />
      </FormField>
    </FormCard>
  );
  return finger ? <FormPage finger>{form}</FormPage> : form;
}

function RowListDemo({ finger, onLast }: { finger?: boolean; onLast: (what: string) => void }) {
  return (
    <RowList<Dated>
      rows={DATED}
      rowKey={(r) => r.id}
      row={dayRow}
      showMore="Show more"
      current="c-offer"
      onOpen={(r, e) => (e.preventDefault(), onLast(`list open ${r.id}`))}
      menu={{ label: (r) => `Actions for ${r.title}`, open: (r) => onLast(`list menu ${r.id}`) }}
      finger={finger}
    />
  );
}

/** Picked up by a button, as no pointer holds it here. */
function CarriedDemo() {
  const [from, setFrom] = useState<{ width: number; x: number; y: number } | null>(null);
  const follow = useRef<((x: number, y: number) => void) | null>(null);
  return (
    <>
      <Button
        onClick={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          setFrom(from ? null : { width: 240, x: box.right + 16, y: box.top });
        }}
      >
        {from ? 'Put the card down' : 'Pick a card up'}
      </Button>
      {from && (
        <Carried from={from} follow={follow}>
          <Card name="On its way" href="#carried" drag="carried" tab="none" />
        </Carried>
      )}
    </>
  );
}

const NAMED_COLUMNS: BoardColumn[] = [{ key: 'Next', label: 'Next', heading: <OptionChip kind="option" hue="yellow" label="Next" />, count: '1', countLabel: '1 card' }];
function NamedCardDemo({ finger }: { finger?: boolean }) {
  const [jobs, setJobs] = useState([JOBS[0]]);
  const [naming, setNaming] = useState(false);
  const what = finger ? 'Named on a phone board' : 'Named on a board';
  return (
    <div className="flex w-full min-w-0 flex-col gap-200">
      <Button size={finger ? 'finger' : 'sm'} onClick={() => setNaming(true)}>
        {finger ? 'Name a card on a phone' : 'Name a card'}
      </Button>
      <Board<Job>
        label={what}
        finger={finger}
        columns={NAMED_COLUMNS}
        cards={() => jobs}
        cardKey={jobKey}
        card={jobCard}
        naming={naming ? { card: jobs[0].id, label: `${what}: name`, value: jobs[0].title, onSave: (title) => setJobs([{ ...jobs[0], title }]), onClose: () => setNaming(false) } : undefined}
      />
    </div>
  );
}

function Catalog() {
  // The last button pressed, so the test can tell a press from none.
  const [last, setLast] = useState('');
  const [ticked, setTicked] = useState(true);
  const [tabValue, setTabValue] = useState('board');
  const [split, setSplit] = useState<number[]>([70, 30]);
  const [bold, setBold] = useState(true);
  const [active, setActive] = useState<string | null>('h2');
  const [open, setOpen] = useState(false);
  const [floating, setFloating] = useState(false);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [menuAt, setMenuAt] = useState<HTMLElement | null>(null);
  const [menu, setMenu] = useState<'' | 'beside' | 'sheet'>('');
  const [symbol, setSymbol] = useState('lucide:TriangleAlert:yellow');
  const [tint, setTint] = useState<Hue | undefined>('yellow');
  const [note, setNote] = useState('A second line\nmakes the box grow.');
  const [panel, setPanel] = useState(true);
  const [sheet, setSheet] = useState(false);
  const [treeOpen, setTreeOpen] = useState<string[]>(['handbook']);
  const [drawer, setDrawer] = useState(false);
  const [search, setSearch] = useState<'' | 'search' | 'phone' | 'trash' | 'phone-trash'>('');
  const [confirm, setConfirm] = useState<'' | 'pointer' | 'touch'>('');
  const [treeRenaming, setTreeRenaming] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [tabs, setTabs] = useState(['q4', 'onboarding', 'notes']);
  const [tabOn, setTabOn] = useState('onboarding');
  return (
    <div className="mx-auto flex max-w-dialog-width-lg flex-col px-400 py-600">
      <h1 className="text-xl font-button text-text-default">nigari components (next)</h1>
      <p data-testid="last" className="text-xs text-text-muted">
        {last}
      </p>

      <Section id="button" title="Button">
        <Row label="a label of any length, cut off">
          <div className="flex w-popover-width gap-200">
            <Button cut>{LONG}</Button>
            <Button emphasis="high">New</Button>
          </div>
        </Row>
        {SIZES.map((size) =>
          EMPHASES.map((emphasis) => (
            <Row key={`${size}-${emphasis}`} label={`${emphasis}, ${size}`}>
              {TONES.map((tone) => (
                <Button key={tone} emphasis={emphasis} tone={tone} size={size} onClick={() => setLast(`${emphasis} ${tone} ${size}`)}>
                  {tone}
                </Button>
              ))}
            </Row>
          )),
        )}
        <Row label="with an icon; icon only, xs to touch">
          <Button emphasis="medium" icon={DOT} onClick={() => setLast('icon and label')}>
            With an icon
          </Button>
          {(['xs', 'sm', 'md', 'touch'] as const).map((size) => (
            <Button key={size} emphasis="low" size={size} icon={DOT} label={`More (${size})`} onClick={() => setLast(`icon ${size}`)} />
          ))}
        </Row>
        <Row label="pressed off and on; disclosure">
          <Button emphasis="low" size="sm" icon="B" label="Bold" pressed={bold} onClick={() => setBold(!bold)} />
          <Button emphasis="low" size="xs" icon={open ? CHEVRON_DOWN : CHEVRON} label={open ? 'Close' : 'Open'} aria-expanded={open} onClick={() => setOpen(!open)} />
        </Row>
        <Row label="disabled">
          {EMPHASES.map((emphasis) => (
            <Button key={emphasis} emphasis={emphasis} disabled onClick={() => setLast(`disabled ${emphasis}`)}>
              {`Disabled ${emphasis}`}
            </Button>
          ))}
        </Row>
      </Section>

      <Section id="field" title="Field">
        <Field name="cat-empty" label="Empty" />
        <Field name="cat-placeholder" label="With a placeholder" placeholder="you@example.com" />
        <Field name="cat-filled" label="Filled" defaultValue="Ada Lovelace" />
        <Field name="cat-error" label="With an error" defaultValue="ada@" error="Enter a whole email address" />
        <Field name="cat-shared-email" label="Shares the next field's error" defaultValue="ada@example.com" errorFrom="cat-shared-password" />
        <Field name="cat-shared-password" label="Password" type="password" defaultValue="secret" error="Wrong email or password" />
        <Field name="cat-disabled" label="Disabled" defaultValue="Read only here" disabled />
      </Section>

      <Section id="code-field" title="CodeField">
        <CodeField name="cat-code-empty" label="Empty" placeholder={'graph TD\n  A[Start] --> B[Done]'} />
        <CodeField name="cat-code-filled" label="With a hint" defaultValue={'graph LR\n  Draft --> Review --> Published'} hint="Leave the box to draw it." />
        <CodeField name="cat-code-error" label="Source that does not parse" defaultValue={'graph LR\n  A -->'} error="Parse error on line 2" />
      </Section>

      <Section id="column-row" title="ColumnRow">
        <Row label="two columns, 70 / 30, drag or arrow the divider">
          <ColumnRow widths={split} onResize={setSplit} splitLabel={(a, b) => `${a} / ${b}`} dividerLabel="Column width">
            <Column index={0}>
              <p className="text-md text-text-default">The wider column holds the main text.</p>
            </Column>
            <Column index={1}>
              <p className="text-md text-text-muted">A note beside it.</p>
            </Column>
          </ColumnRow>
        </Row>
        <Row label="three equal columns, read only">
          <ColumnRow widths={[33, 33, 34]} splitLabel={(a, b) => `${a} / ${b}`} dividerLabel="Column width">
            {['One', 'Two', 'Three'].map((x, i) => (
              <Column key={x} index={i}>
                <p className="text-md text-text-default">{x}</p>
              </Column>
            ))}
          </ColumnRow>
        </Row>
        <Row label="stacked, as on a phone">
          <ColumnRow widths={[50, 50]} stacked onResize={() => {}} splitLabel={(a, b) => `${a} / ${b}`} dividerLabel="Column width">
            <Column index={0}>
              <p className="text-md text-text-default">First</p>
            </Column>
            <Column index={1}>
              <p className="text-md text-text-default">Second, under it</p>
            </Column>
          </ColumnRow>
        </Row>
      </Section>

      <Section id="tabs" title="Tabs">
        <Row label="second open">
          <Tabs label="Views" items={TAB_ITEMS} value={tabValue} onValueChange={setTabValue}>
            <p className="text-sm text-text-muted">The panel of {tabValue}</p>
          </Tabs>
        </Row>
        <Row label="on a phone, 44 px">
          <Tabs label="Views on a phone" items={TAB_ITEMS} value={tabValue} onValueChange={setTabValue} finger>
            <p className="text-sm text-text-muted">The panel of {tabValue}</p>
          </Tabs>
        </Row>
        <Row label="each with a menu, another at the end">
          <Tabs
            label="Views with menus"
            items={TAB_ITEMS}
            value={tabValue}
            onValueChange={setTabValue}
            menu={{ hint: 'Press again for its settings', open: (value) => setLast(`tab menu ${value}`) }}
            add={{ label: 'New view', onAdd: () => setLast('new view') }}
            after={<Button size="sm">Locked</Button>}
          >
            <p className="text-sm text-text-muted">The settings of {tabValue} are on its tab</p>
          </Tabs>
        </Row>
        <Row label="quiet: the buttons under the pointer or with the focus inside">
          <Tabs label="Quiet views" items={TAB_ITEMS} value={tabValue} onValueChange={setTabValue} add={{ label: 'New quiet view', onAdd: () => setLast('new quiet view') }} end={<Button size="sm">Filter</Button>} quiet resting={<span className="text-xs text-text-muted">Filtered</span>}>
            <p className="text-sm text-text-muted">Between lines of text</p>
          </Tabs>
        </Row>
      </Section>

      <Section id="option-chip" title="OptionChip">
        <Row label="an option in every hue">
          {HUE_ORDER.map((hue) => (
            <OptionChip key={hue} kind="option" hue={hue} label={hue} />
          ))}
        </Row>
        <Row label="a person; a row of another database, one that is not shown">
          <OptionChip kind="person" id="ann" label="Ann Writer" />
          <OptionChip kind="row" label="Website" symbol={<SymbolGlyph value="🌐" />} />
          <OptionChip kind="row" label="No symbol" />
          <OptionChip kind="row" muted label="Row not shown" />
        </Row>
        <Row label="too long for its place; several, and the rest counted">
          <span className="flex w-popover-width">
            <OptionChip kind="option" hue="blue" label={LONG} />
          </span>
          <span className="flex w-popover-width">
            <ChipRow more="+4">
              <OptionChip kind="option" hue="green" label="Waiting for the printer" />
              <OptionChip kind="person" id="ann" label="Ann Writer of the second floor" />
            </ChipRow>
          </span>
        </Row>
      </Section>

      <Section id="meter" title="Meter">
        {(['bar', 'ring'] as const).map((shape) => (
          <Row key={shape} label={`${shape}: none, part, whole, more than whole`}>
            {[0, 40, 100, 140].map((n) => (
              <Meter key={n} shape={shape} share={n / 100} text={String(n)} title={`${n} / 100`} />
            ))}
          </Row>
        ))}
      </Section>

      <Section id="file-chips" title="FileChips">
        <Row label="a picture, a file, a long name, and two more">
          <FileChips label="Files" files={FILES} more="+2" />
        </Row>
      </Section>

      <Section id="value" title="Value (database/)">
        <Row label="every type, as on a row's page">
          <dl className="flex w-full flex-col gap-150">
            {PROPS.map((p) => (
              <div key={p.id} className="flex gap-200">
                <dt className="w-button-height-finger shrink-0 truncate text-xs text-text-muted">{p.name}</dt>
                <dd className="flex min-w-0">{hasValue(p, SAMPLE[p.id]) ? <Value prop={p} value={SAMPLE[p.id]} names={NAMES} /> : 'none'}</dd>
              </div>
            ))}
          </dl>
        </Row>
      </Section>

      <Section id="table" title="Table">
        <Row label="groups, a checkbox in front, totals">
          <TableDemo onLast={setLast} />
        </Row>
        <Row label="columns and rows that can be dragged, sub-items that fold">
          <ArrangedDemo onLast={setLast} />
        </Row>
        <Row label="a row open beside it, with a value that is a chip">
          <div className="w-full">
            <Table<Task> label="A row open" nameLabel="Name" columns={TASK_COLUMNS} rows={[...TASKS.slice(0, 2), ...NEXT]} rowKey={taskKey} name={taskName} cell={taskCell} empty="No rows" openRow="launch" />
          </div>
        </Row>
        <Row label="no rows">
          <div className="w-full">
            <Table<Task> label="No tasks" nameLabel="Name" columns={TASK_COLUMNS} rows={[]} rowKey={taskKey} name={taskName} cell={taskCell} empty="No rows" />
          </div>
        </Row>
        <Row label="forty columns, long text, every type">
          <div className="w-full min-w-0">
            <Table<Task> label="Forty columns" nameLabel="Name" columns={FORTY} rows={WIDE_ROWS} rowKey={taskKey} name={taskName} cell={wideCell} empty="No rows" />
          </div>
        </Row>
        <Row label="a table that grows past 200 rows">
          <LiveDemo />
        </Row>
        <Row label="a thousand rows, drawn near the screen only">
          <div role="group" aria-label="A thousand rows" className="h-popover-list-height w-full overflow-y-auto">
            <Table<Task> label="Thousand" nameLabel="Name" columns={TASK_COLUMNS} rows={THOUSAND} rowKey={taskKey} name={taskName} cell={taskCell} empty="No rows" />
          </div>
        </Row>
      </Section>

      <Section id="table-stacked" title="Table, stacked">
        <Row label="a phone's rows: groups, a sub-item, a long value, one without">
          <div className="w-dialog-width-sm max-w-full border-(length:--border-width-hairline) border-border-default">
            <TableDemo stacked onLast={setLast} />
          </div>
        </Row>
        <Row label="a table that grows past 200 rows">
          <div className="w-dialog-width-sm max-w-full">
            <LiveDemo stacked />
          </div>
        </Row>
        <Row label="every type; no rows">
          <div className="w-dialog-width-sm max-w-full">
            <Table<Task> stacked label="Every type" nameLabel="Name" columns={FORTY.slice(0, PROPS.length)} rows={WIDE_ROWS.slice(0, 1)} rowKey={taskKey} name={taskName} cell={phoneCell} long={wideLong} empty="No rows" />
            <Table<Task> stacked label="No tasks here" nameLabel="Name" columns={TASK_COLUMNS} rows={[]} rowKey={taskKey} name={taskName} cell={taskCell} empty="No rows" />
          </div>
        </Row>
      </Section>

      <Section id="table-quiet" title="Table, as a list">
        <Row label="rows alone; groups; no rows">
          <div className="w-full min-w-0">
            <ListDemo flat onLast={setLast} />
            <ListDemo onLast={setLast} />
            <Table<Task> quiet label="An empty list" nameLabel="Name" columns={TASK_COLUMNS} rows={[]} rowKey={taskKey} name={taskName} cell={taskCell} empty="No rows" />
          </div>
        </Row>
        <Row label="on a phone: a row stays one line, and the list scrolls sideways">
          <div className="w-dialog-width-sm max-w-full">
            <ListDemo finger flat onLast={setLast} />
            <ListDemo finger onLast={setLast} />
          </div>
        </Row>
      </Section>

      <Section id="table-naming" title="Table, a name as a field">
        <Row label="a grid; a phone's rows">
          <NamingDemo />
          <div className="w-dialog-width-sm max-w-full">
            <NamingDemo stacked />
          </div>
        </Row>
      </Section>

      <Section id="value-editor" title="ValueEditor">
        <Row label="every type in a cell, filled and empty; press one to edit it">
          <EditDemo />
        </Row>
        <Row label="the lists its panels hold">
          <ListsDemo onLast={setLast} />
        </Row>
      </Section>

      <Section id="value-editor-phone" title="ValueEditor, on a phone">
        <Row label="every type, 44 px high; panels open as sheets">
          <EditDemo finger />
        </Row>
        <Row label="the lists its panels hold">
          <ListsDemo finger onLast={setLast} />
        </Row>
      </Section>

      <Section id="chip-popover" title="ChipPopover">
        <Row label="set, with a glyph, without a value (press to open)">
          <ChipPopover icon={DOT} text="Status is Next" panelLabel="Filter">
            <Button emphasis="low" size="sm" onClick={() => setLast('chip panel')}>
              Clear the filter
            </Button>
          </ChipPopover>
          <ChipPopover name="Status" text="is not Done" panelLabel="Status filter">
            <LiveField first kind="text" label="Status" hint="Value" value="Done" onChange={() => setLast('chip field')} />
          </ChipPopover>
          <ChipPopover look="unset" name="Owner" panelLabel="Owner filter">
            <p className="text-sm text-text-muted">Nothing yet</p>
          </ChipPopover>
        </Row>
        <Row label="on a phone; a long value">
          <ChipPopover sheet doneLabel="Done" name="Due" text="before in 7 days" panelLabel="Due filter">
            <LiveField finger kind="date" label="Due" value="2026-12-24" onChange={() => setLast('chip field')} />
          </ChipPopover>
          <ChipPopover sheet doneLabel="Done" look="unset" name="Owner" panelLabel="Owner, phone">
            <p className="text-sm text-text-muted">Nothing yet</p>
          </ChipPopover>
          <ChipPopover name="Kind" text="is any of Website, App, Print, Radio, Newsletter, Exhibition, Conference, Leaflet, Podcast, Interview" panelLabel="Kind filter">
            <p className="text-sm text-text-muted">Many</p>
          </ChipPopover>
        </Row>
      </Section>

      <Section id="filter-bar" title="FilterBar">
        <Row label="a sort, filters, one's own change; nothing yet">
          <div className="w-full">
            <FilterBarDemo label="Filters" own onLast={setLast} />
          </div>
          <div className="w-full">
            <FilterBarDemo label="No filters" onLast={setLast} />
          </div>
        </Row>
        <Row label="on a phone: one line that scrolls">
          <div className="w-dialog-width-sm max-w-full">
            <FilterBarDemo label="Filters, phone" own finger onLast={setLast} />
          </div>
        </Row>
      </Section>

      <Section id="text-area" title="TextArea">
        <Row label="empty, with text">
          <TextArea label="Comment" placeholder="Write a comment…" value="" onChange={() => setLast('text area typed')} />
          <TextArea label="Comment with text" value={note} onChange={(e) => setNote(e.target.value)} />
        </Row>
      </Section>

      <Section id="side-panel" title="SidePanel">
        <Row label="beside the page (held in this box), and as a phone's sheet">
          {/* contain-layout makes this box the panel's frame: it is fixed to
              the window in the app. */}
          <div className="relative h-popover-list-height w-full contain-layout overflow-hidden border-(length:--border-width-hairline) border-border-default">
            <SidePanel
              open={panel}
              sheet={false}
              title="Comments"
              count="3"
              closeLabel="Close comments"
              onClose={() => setPanel(false)}
              bar={<Checkbox checked={false} onCheckedChange={() => setLast('show resolved')} label="Show 1 resolved" />}
              foot={<TextArea label="Comment on the page" placeholder="Comment on the page…" value="" onChange={() => setLast('panel box typed')} />}
            >
              <p className="px-100 text-sm text-text-muted">The body scrolls; the foot stays.</p>
            </SidePanel>
          </div>
          <Button onClick={() => setSheet(true)}>Open as a sheet</Button>
          <SidePanel open={sheet} sheet title="Comments" count="3" closeLabel="Close comments" onClose={() => setSheet(false)}>
            <p className="px-100 text-sm text-text-muted">A phone's form, over the page.</p>
          </SidePanel>
        </Row>
      </Section>

      <Section id="peek" title="Peek">
        <Row label="a row beside its table, over it, and filling a phone">
          <PeekDemo />
        </Row>
      </Section>

      <Section id="property-list" title="PropertyList">
        <Row label="a row's properties, two folded; a long name and a long value">
          <PropertiesDemo />
        </Row>
        <Row label="on a phone, unfolded, 44 px high, its names opening a menu; and nothing but folded ones">
          <PropertiesDemo finger menu={setLast} />
          <PropertyList label="Only folded" items={[]} folded={[{ key: 'a', label: 'Estimate', value: '8' }]} more={{ text: '1 more property', open: false, onToggle: () => setLast('unfold') }} />
        </Row>
      </Section>

      <Section id="sort-list" title="SortList">
        <Row label="one list, and one in groups; a grip is dragged, or pressed for its menu">
          <SortDemo onLast={setLast} />
        </Row>
        <Row label="on a phone, 44 px high">
          <SortDemo finger onLast={setLast} />
        </Row>
      </Section>

      <Section id="panel-parts" title="PanelParts">
        <Row label="a name, selects, a colour, actions; and an EditorPanel with steps">
          <PartsDemo onLast={setLast} />
        </Row>
        <Row label="on a phone, 44 px high">
          <PartsDemo finger onLast={setLast} />
        </Row>
      </Section>

      <Section id="tree" title="Tree">
        <Row label="rows with a mark, open and closed branches, the current page; + and ⋯ on hover or focus; dragging">
          <div className="w-popover-width">
            <Tree
              label="Pages"
              nodes={TREE}
              expanded={treeOpen}
              onExpandedChange={setTreeOpen}
              current="onboarding"
              onOpen={(id) => setLast(`tree open ${id}`)}
              onAdd={(id) => setLast(`tree add ${id}`)}
              onMenu={(id) => setLast(`tree menu ${id}`)}
              addLabel={(title) => `Add a page inside ${title}`}
              menuLabel={(title) => `Actions for ${title}`}
              onDrop={(id, target, place) => setLast(`tree drop ${id} ${place} ${target}`)}
            />
          </div>
        </Row>
        <Row label="renaming a row in place (Enter keeps, Escape cancels), and a row that takes nothing inside (no +)">
          <div className="w-popover-width">
            <Tree
              label="Pages being renamed"
              nodes={TREE}
              expanded={[]}
              onExpandedChange={() => setLast('rename tree toggled')}
              onOpen={(id) => setLast(`rename tree open ${id}`)}
              onAdd={(id) => setLast(`rename tree add ${id}`)}
              addLabel={(title) => `Add a page inside ${title}`}
              acceptsInside={(id) => id !== TREE[TREE.length - 1].id}
              renaming={treeRenaming}
              renameLabel="Title"
              onRename={(id, title) => {
                setLast(title === null ? `rename ${id} cancelled` : `rename ${id} to ${title}`);
                setTreeRenaming(null);
              }}
            />
            <Button size="sm" onClick={() => setTreeRenaming(TREE[0].id)}>
              Rename the first
            </Button>
          </div>
        </Row>
        <Row label="on a phone: finger-high rows, the buttons always shown, no dragging, the indent stops after one level">
          <div className="w-popover-width">
            <Tree
              label="Pages on a phone"
              nodes={TREE}
              expanded={['handbook', 'onboarding']}
              onExpandedChange={() => setLast('phone tree toggled')}
              onOpen={(id) => setLast(`phone tree open ${id}`)}
              onMenu={(id) => setLast(`phone tree menu ${id}`)}
              menuLabel={(title) => `Actions for ${title}`}
              touch
              indentUpTo={1}
            />
          </div>
        </Row>
      </Section>

      <Section id="nav-row" title="NavRow">
        <Row label="a sidebar's commands: plain, with a hint, current, opening a menu, on a phone, in a tree's columns, and a switch on and off">
          <div className="flex w-popover-width flex-col gap-50 bg-surface-sidebar p-150">
            <NavRow label="nigari" strong menu expanded={false} icon={<Avatar name="nigari" tone="blue" />} onClick={() => {}} />
            <NavRow label="New page" icon={<span>＋</span>} onClick={() => {}} />
            <NavRow label="Search" icon={<span>⌕</span>} hint="Ctrl K" onClick={() => {}} />
            <NavRow label="Trash" icon={<span>🗑</span>} current onClick={() => {}} />
            <NavRow label="A name long enough to be cut off at the sidebar's edge" icon={<span>＋</span>} onClick={() => {}} />
            <NavRow label="New page" icon={<span>＋</span>} touch onClick={() => {}} />
            <NavRow label="New page, in a tree's columns" icon={<span>＋</span>} inTree onClick={() => {}} />
            <NavRow label="#ideas" hint="3" pressed onClick={() => {}} />
            <NavRow label="#later" hint="1" pressed={false} onClick={() => {}} />
          </div>
        </Row>
      </Section>

      <Section id="drawer" title="Drawer">
        <Row label="a phone's sidebar, from the left over the page">
          <Button onClick={() => setDrawer(true)}>Open the drawer</Button>
          <Drawer open={drawer} onClose={() => setDrawer(false)} label="Sidebar">
            <div className="flex flex-col gap-200 p-300">
              <p className="m-0 text-sm text-text-muted">The caller fills it: the switcher, search, the tree.</p>
              <Button onClick={() => setDrawer(false)}>Close</Button>
            </div>
          </Drawer>
        </Row>
      </Section>

      <Section id="search-box" title="SearchBox">
        <Row label="search (a listbox the field drives), and the trash (rows with their own buttons)">
          <Button onClick={() => setSearch('search')}>Open search</Button>
          <Button onClick={() => setSearch('phone')}>Open search on a phone</Button>
          <Button onClick={() => setSearch('trash')}>Open the trash</Button>
          <Button onClick={() => setSearch('phone-trash')}>Open the trash on a phone</Button>
          <SearchBox
            open={search === 'phone-trash'}
            onClose={() => setSearch('')}
            label="Trash on a phone"
            placeholder="Search the trash…"
            query=""
            onQueryChange={() => setLast('phone trash typed')}
            rows={TRASH_ROWS}
            onPick={(id) => setLast(`phone trash open ${id}`)}
            empty="The trash is empty"
            touch
            actions={(row) => (
              <>
                <Button emphasis="low" size="finger" icon={DOT} label={`Restore ${row.title}`} onClick={() => setLast(`phone trash restore ${row.id}`)} />
                <Button emphasis="low" tone="destructive" size="finger" icon={DOT} label={`Delete ${row.title} for ever`} onClick={() => setLast(`phone trash delete ${row.id}`)} />
              </>
            )}
          />
          <SearchBox
            open={search === 'phone'}
            onClose={() => setSearch('')}
            label="Search pages on a phone"
            placeholder="Search pages…"
            query=""
            onQueryChange={() => setLast('phone search typed')}
            rows={SEARCH_ROWS}
            onPick={(id) => {
              setLast(`phone search pick ${id}`);
              setSearch('');
            }}
            heading="Recently opened"
            empty="No page matches"
            touch
          />
          <SearchBox
            open={search === 'search'}
            onClose={() => setSearch('')}
            label="Search pages"
            placeholder="Search pages…"
            query={query}
            onQueryChange={setQuery}
            rows={SEARCH_ROWS.filter((r) => r.title.toLowerCase().includes(query.toLowerCase()))}
            onPick={(id) => {
              setLast(`search pick ${id}`);
              setSearch('');
            }}
            heading={query ? undefined : 'Recently opened'}
            empty="No page matches"
            keys={[
              { keys: '↑↓', label: 'to move' },
              { keys: 'Enter', label: 'to open' },
              { keys: 'Esc', label: 'to close' },
            ]}
          />
          <SearchBox
            open={search === 'trash'}
            onClose={() => setSearch('')}
            label="Trash"
            placeholder="Search the trash…"
            query=""
            onQueryChange={() => setLast('trash typed')}
            rows={TRASH_ROWS}
            onPick={(id) => setLast(`trash open ${id}`)}
            empty="The trash is empty"
            actions={(row) => (
              <>
                <Button emphasis="low" size="sm" aria-label={`Restore ${row.title}`} onClick={() => setLast(`trash restore ${row.id}`)}>
                  Restore
                </Button>
                <Button emphasis="low" size="sm" tone="destructive" aria-label={`Delete ${row.title} for ever`} onClick={() => setLast(`trash delete ${row.id}`)}>
                  Delete
                </Button>
              </>
            )}
          />
        </Row>
      </Section>

      <Section id="confirm-dialog" title="ConfirmDialog">
        <Row label="asked before what cannot be taken back; Cancel has the focus">
          <Button onClick={() => setConfirm('pointer')}>Delete forever…</Button>
          <Button onClick={() => setConfirm('touch')}>On a phone…</Button>
          <ConfirmDialog
            open={confirm !== ''}
            touch={confirm === 'touch'}
            title="Delete “Meeting notes” forever?"
            body="It and the pages inside it cannot be restored."
            confirmLabel="Delete forever"
            cancelLabel="Cancel"
            destructive
            onConfirm={() => {
              setLast('confirm: deleted');
              setConfirm('');
            }}
            onCancel={() => {
              setLast('confirm: cancelled');
              setConfirm('');
            }}
          />
        </Row>
      </Section>

      <Section id="doc-tabs" title="DocTabs">
        <Row label="open pages, the one on screen marked; × or a middle click closes one">
          <div className="w-full">
            <DocTabs
              label="Open pages"
              tabs={tabs.map((id) => ({ id, title: ({ q4: 'Q4 launch', onboarding: 'Onboarding', notes: 'Meeting notes' } as Record<string, string>)[id] }))}
              current={tabOn}
              onSelect={(id) => {
                setTabOn(id);
                setLast(`tab ${id}`);
              }}
              onClose={(id) => {
                setTabs((list) => list.filter((x) => x !== id));
                setLast(`tab closed ${id}`);
              }}
              closeLabel={(title) => `Close tab ${title}`}
            />
          </div>
        </Row>
      </Section>

      <Section id="full-screen" title="FullScreen">
        <Row label="over the window, a list beside what was chosen; on a phone one after the other">
          <FullScreenDemo />
        </Row>
      </Section>

      <Section id="version-list" title="VersionList">
        <Row label="by day, the one on the screen marked; a long name cut; with a finger's room">
          <div className="w-popover-width bg-surface-sidebar p-100">
            <VersionList days={VERSIONS} current="agent" follow onPick={(id) => setLast(`version ${id}`)} />
          </div>
          <div className="w-popover-width bg-surface-default p-100">
            <VersionList days={VERSIONS} touch onPick={(id) => setLast(`version ${id}`)} />
          </div>
        </Row>
      </Section>

      <Section id="template-list" title="TemplateList">
        <Row label="the one shown beside it marked; a long description cut, a long title; with a finger's room">
          <div className="w-popover-width bg-surface-sidebar p-100">
            <TemplateList label="Templates" templates={TEMPLATES} current="brief" follow onPick={(id) => setLast(`template ${id}`)} />
          </div>
          <div className="w-popover-width bg-surface-default p-100">
            <TemplateList label="Templates on a phone" templates={TEMPLATES} touch onPick={(id) => setLast(`template ${id}`)} />
          </div>
        </Row>
      </Section>

      <Section id="plain-text" title="PlainText">
        <Row label="lines and spaces as they are; a long line goes on below">
          <div className="w-popover-width bg-surface-default p-150">
            <PlainText text={'# Meeting notes\n\n- Who was there\n  - and who was not\n\n| Title | Status |\n| --- | --- |\n| A row with a name that is wider than this place | Done |'} />
          </div>
        </Row>
      </Section>

      <Section id="note-list" title="NoteList">
        <Row label="notes, newest first, the one on screen marked; a long title cut, a note with no text; none">
          <div className="flex w-popover-width flex-col gap-200 bg-surface-default p-150">
            <NoteList
              label="Notes"
              notes={[
                { id: 'q4', title: 'Q4 launch', line: 'The plan for the launch week: who does what, and the dates we agreed on Monday.', when: '5 minutes ago' },
                { id: 'long', title: 'A title long enough to be cut off at the column’s edge, as titles are', line: 'One line.', when: 'yesterday' },
                { id: 'empty', title: 'Untitled', when: '3 Dec' },
              ]}
              current="q4"
              href={(id) => `#${id}`}
              onOpen={(id) => setLast(`note ${id}`)}
              empty="No notes yet."
            />
            <NoteList label="Notes" notes={[]} href={(id) => `#${id}`} onOpen={() => {}} empty="No notes tagged #later." />
          </div>
        </Row>
      </Section>

      <Section id="checkbox" title="Checkbox">
        <Row label="unticked, ticked, disabled">
          <Checkbox checked={false} onCheckedChange={() => setLast('checkbox unticked')} label="Unticked" />
          <Checkbox checked={ticked} onCheckedChange={setTicked} label="Ticked" />
          <Checkbox checked disabled onCheckedChange={() => setLast('disabled checkbox')} label="Disabled" />
        </Row>
      </Section>

      <Section id="toolbar" title="Toolbar">
        <Row label="floating, sm (one pressed)">
          <Toolbar label="Text" surface="floating">
            <Button inToolbar keepFocus emphasis="low" size="sm" pressed={bold} icon="B" label="Bold" onClick={() => setBold(!bold)} />
            <Button inToolbar keepFocus emphasis="low" size="sm" pressed={false} icon="I" label="Italic" onClick={() => setLast('italic')} />
            <ToolbarSeparator />
            <Button inToolbar keepFocus emphasis="low" size="sm" icon={DOT} onClick={() => setLast('link')}>
              Link
            </Button>
          </Toolbar>
        </Row>
        <Row label="bar, touch">
          <Toolbar label="Text on a phone" surface="bar">
            <Button inToolbar keepFocus emphasis="low" size="touch" icon={DOT} label="Add a block" onClick={() => setLast('add')} />
            <Button inToolbar keepFocus emphasis="low" size="touch" pressed={false} icon="B" label="Bold" onClick={() => setLast('bold touch')} />
            <ToolbarSpacer />
            <Button inToolbar keepFocus emphasis="low" size="touch" icon={CHEVRON_DOWN} label="Close the keyboard" onClick={() => setLast('close')} />
          </Toolbar>
        </Row>
      </Section>

      <Section id="keyboard-bar" title="KeyboardBar">
        {/* On a page it is fixed to the bottom of the screen, above the
            keyboard; contain-layout holds it inside this section instead. */}
        <div className="contain-layout">
          <KeyboardBar>
            <Toolbar label="Text on a phone, above the keyboard" surface="bar">
              <Button inToolbar keepFocus emphasis="low" size="touch" icon={DOT} label="Add a block" onClick={() => setLast('add above keyboard')} />
              <ToolbarSpacer />
              <Button inToolbar keepFocus emphasis="low" size="touch" icon={CHEVRON_DOWN} label="Close the keyboard" onClick={() => setLast('close above keyboard')} />
            </Toolbar>
          </KeyboardBar>
        </div>
      </Section>

      <Section id="option-list" title="OptionList">
        <Row label="one active">
          <div className="rounded-lg bg-surface-raised shadow-overlay">
            <OptionList id="cat-options" label="Blocks" groups={OPTION_GROUPS} active={active} onActivate={setActive} onPick={(k) => setLast(`picked ${k}`)} empty="No block matches" />
          </div>
        </Row>
        <Row label="nothing left">
          <div className="rounded-lg bg-surface-raised shadow-overlay">
            <OptionList id="cat-options-empty" label="Blocks" groups={[]} active={null} onActivate={setActive} onPick={() => {}} empty="No block matches" />
          </div>
        </Row>
      </Section>

      <Section id="floating" title="Floating">
        <Row label="held to the button below it">
          <span ref={setAnchor}>
            <Button onClick={() => setFloating(!floating)}>{floating ? 'Hide the panel' : 'Show the panel'}</Button>
          </span>
          <Floating open={floating} side="bottom" anchor={() => anchor?.getBoundingClientRect() ?? null} onDismiss={() => setFloating(false)}>
            <Toolbar label="In a floating panel" surface="floating">
              <Button inToolbar keepFocus emphasis="low" size="sm" pressed={false} icon="B" label="Bold" onClick={() => setLast('floating bold')} />
            </Toolbar>
          </Floating>
        </Row>
      </Section>

      <Section id="menu" title="Menu">
        <Row label="beside a button, with a submenu, a shortcut, a ticked choice and a danger item; as a phone's sheet">
          <span ref={setMenuAt}>
            <Button onClick={() => setMenu('beside')}>Open the menu</Button>
          </span>
          <Button onClick={() => setMenu('sheet')}>Open as a sheet</Button>
          <Menu
            open={menu !== ''}
            sheet={menu === 'sheet'}
            onClose={() => setMenu('')}
            anchor={() => menuAt?.getBoundingClientRect() ?? null}
            label="Block menu"
            title="Text"
            backLabel="Back"
          >
            <MenuSubmenu id="turn" icon="⇄" label="Turn into">
              <MenuItem icon="T" label="Text" checked onClick={() => setLast('menu text')} />
              <MenuItem icon="H" label="Heading 1" onClick={() => setLast('menu heading')} />
            </MenuSubmenu>
            <MenuSubmenu id="shown" icon="◉" label="Properties" value="2 of 3" long>
              <MenuItem icon="·" label="Status" checked multiple keepOpen onClick={() => setLast('menu status')} />
              <MenuItem icon="·" label="Owner" checked multiple keepOpen onClick={() => setLast('menu owner')} />
              <MenuItem icon="·" label="Due" checked={false} multiple keepOpen onClick={() => setLast('menu due')} />
            </MenuSubmenu>
            <MenuItem icon="+" label="Duplicate" hint="Ctrl+D" onClick={() => setLast('menu duplicate')} />
            <MenuItem icon="↑" label="Move up" disabled onClick={() => setLast('menu up')} />
            <MenuSeparator />
            <MenuItem icon="×" label="Delete" danger onClick={() => setLast('menu delete')} />
          </Menu>
        </Row>
      </Section>

      <Section id="drop-line" title="DropLine">
        <Row label="at each edge of the box it stands in: above, below, left, right">
          {(['top', 'bottom', 'left', 'right'] as const).map((edge) => (
            <div key={edge} className="relative rounded-md p-300 text-sm text-text-default">
              A block
              <DropLine edge={edge} />
            </div>
          ))}
        </Row>
      </Section>

      <Section id="icon-picker" title="IconPicker">
        <Row label="an icon with a colour and a background; an emoji; none; read only">
          <IconPicker
            value={symbol}
            onPick={setSymbol}
            onRemove={() => setSymbol('')}
            background={{ label: 'Background', value: tint, onPick: setTint }}
            labels={PICKER_LABELS}
          />
          <IconPicker value="💡" onPick={() => setLast('picked emoji')} labels={PICKER_LABELS} />
          <IconPicker value="" onPick={() => setLast('picked first')} labels={PICKER_LABELS} />
          <IconPicker value="lucide:Info:blue" onPick={() => {}} readOnly labels={PICKER_LABELS} />
        </Row>
        <Row label="SymbolGlyph: Material, a picture, one that does not load; at a page's head">
          <SymbolGlyph value="mdi:Rocket:purple" />
          <SymbolGlyph value={FILES[0].url} />
          <SymbolGlyph value="data:image/png;base64,broken" />
          <SymbolGlyph value="🚀" large="page" />
          <SymbolGlyph value="lucide:Info:blue" large="page" />
          <SymbolGlyph value={FILES[0].url} large="page" />
        </Row>
        <Row label="SymbolGlyph: every hue">
          {(['gray', 'red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink'] as Hue[]).map((h) => (
            <SymbolGlyph key={h} value={`lucide:Star:${h}`} />
          ))}
        </Row>
      </Section>

      <Section id="page-head" title="HeadField, Cover, CoverPicker, TagField">
        <HeadDemo />
        <Row label="nothing written yet; long; a reader's">
          <div className="flex w-full flex-col gap-200">
            <HeadField kind="title" level={2} label="Title of an empty page" value="" placeholder="Untitled" />
            <HeadField kind="title" level={2} label="Long title" value={`${LONG}, and then goes on over a second line and perhaps a third`} placeholder="Untitled" />
            <HeadField kind="title" level={2} label="Title" value="What a reader sees" placeholder="Untitled" readOnly />
            <HeadField kind="description" label="Description" value={`${LONG}, and says what the page is for.`} placeholder="" readOnly />
            <div className="flex flex-wrap gap-100">
              <TagChips tags={TAGS} />
            </div>
          </div>
        </Row>
        <Row label="Cover: a picture; one that does not load">
          <div className="flex w-full flex-col gap-200">
            <Cover value={FILES[0].url} />
            <Cover value="data:image/png;base64,broken" />
          </div>
        </Row>
        <Row label="GradientFill: every cover">
          {COVER_GRADIENTS.map((g) => (
            <span key={g} className="relative h-button-height-md w-button-height-finger overflow-hidden rounded-sm">
              <GradientFill css={g.slice('gradient:'.length)} shape="swatch" />
            </span>
          ))}
        </Row>
        <Row label="adding an icon or a cover">
          <IconPicker trigger={{ label: 'Emoji', icon: DOT }} page={PAGE_ICON} value="" onPick={() => setLast('picked icon')} labels={PICKER_LABELS} />
          <CoverPicker label="Cover" icon={DOT} value="" gradients={COVER_GRADIENTS} onPick={() => setLast('picked cover')} onUpload={PAGE_ICON.onUpload} labels={COVER_LABELS} />
        </Row>
      </Section>
      <Section id="page-head-finger" title="HeadField, Cover, TagField, on a phone">
        <HeadDemo finger />
      </Section>
      <Section id="breadcrumbs" title="Breadcrumbs">
        <div className="flex w-full">
          <Breadcrumbs label="Path 1" above={[{ key: 'a', title: 'Handbook', icon: <SymbolGlyph value="📘" />, href: '#a' }, { key: 'b', title: 'Onboarding', href: '#b' }]} current={{ title: 'First week', icon: <SymbolGlyph value="lucide:Info:blue" /> }} onOpen={(e) => e.preventDefault()} />
        </div>
        <div className="flex w-full">
          <Breadcrumbs label="Path 2" above={[{ key: 'a', title: LONG, href: '#a' }, { key: 'b', title: 'Onboarding', href: '#b' }]} current={{ title: `${LONG} ${LONG}` }} onOpen={(e) => e.preventDefault()} />
        </div>
        <div className="flex w-full">
          <Breadcrumbs label="Path 3" above={[]} current={{ title: 'A page at the top' }} />
        </div>
      </Section>

      <Section id="avatar" title="Avatar">
        <Row label="every tone">
          {AVATAR_TONES.map((tone) => (
            <Avatar key={tone} name={`${tone} person`} tone={tone} />
          ))}
        </Row>
        <Row label="a stack">
          <AvatarStack label="3 people here" people={[{ key: 'a', name: 'Anna' }, { key: 'f', name: 'Frank' }, { key: 'z', name: 'Zoë' }]} />
        </Row>
      </Section>

      <Section id="text-surface" title="TextSurface">
        <Row label="a short text, editable">
          <SurfaceDemo />
        </Row>
      </Section>

      <Section id="remote-cursor" title="RemoteCursor">
        <Row label="a caret in every tone">
          {AVATAR_TONES.map((tone) => (
            <p key={tone} className="w-full pt-300 text-lg leading-body text-text-default">
              Typing here
              <RemoteCaret name={`${tone} person`} tone={tone} />
            </p>
          ))}
        </Row>
        <Row label="at the end of its line, where the name runs back">
          <p className="w-full pt-300 text-right text-lg leading-body text-text-default">
            Typing at the end of a line
            <RemoteCaret name="Ann Writer" tone="blue" />
          </p>
        </Row>
        <Row label="in a box that scrolls, as a wide table does">
          <div role="group" aria-label="A wide table" tabIndex={0} className="w-full overflow-x-auto">
            <table className="w-max text-lg leading-body whitespace-nowrap text-text-default">
              <tbody>
                <tr>
                  <td className="pt-300 pr-200">First</td>
                  <td className="pt-300 pr-200">
                    Typing
                    <RemoteCaret name="Ann Writer" tone="blue" /> in the middle of a cell
                  </td>
                  <td className="pt-300">and more columns than the page has room for, so that it scrolls sideways in a box of its own</td>
                </tr>
              </tbody>
            </table>
          </div>
        </Row>
        <Row label="a selection">
          <p className="text-lg leading-body text-text-default">
            The three goals, and what we <RemoteSelection tone="blue">turned down</RemoteSelection>.
          </p>
        </Row>
      </Section>

      <Section id="alert" title="Alert">
        <Alert>Too many attempts. Wait a minute, then try again.</Alert>
        <Alert tone="note">“Launch” is in the trash.</Alert>
      </Section>

      <Section id="on-demand" title="OnDemand">
        <Row label="loaded">
          <OnDemand>
            <Arrives />
          </OnDemand>
        </Row>
        <Row label="did not load">
          <Alert>The editor could not be loaded. Reload the page and try again.</Alert>
        </Row>
      </Section>

      <Section id="page" title="Page">
        <Page heading="A page heading">
          <Field name="cat-page-field" label="A field on the page" />
          <Button emphasis="high" tone="primary">
            The main action
          </Button>
        </Page>
      </Section>

      <Section id="card" title="Card">
        <Row label="a name alone, long values, a picture, open beside it, held, on its way">
          <CardsDemo onLast={setLast} />
        </Row>
      </Section>
      <Section id="card-finger" title="Card, on a phone">
        <Row label="the same with controls of 44px">
          <CardsDemo finger onLast={setLast} />
        </Row>
      </Section>

      <Section id="gallery" title="Gallery">
        <Row label="pictures of every kind, values to change, a long card; ⋯ makes the name a field">
          <div className="w-full min-w-0">
            <GalleryDemo label="Jobs in a gallery" onLast={setLast} />
          </div>
        </Row>
        <Row label="five hundred cards, drawn near the screen only">
          <div role="group" aria-label="Many cards scroll" className="h-embed-height w-full min-w-0 overflow-y-auto">
            <GalleryDemo label="Many cards" many onLast={setLast} />
          </div>
        </Row>
      </Section>
      <Section id="gallery-finger" title="Gallery, on a phone">
        <Row label="one card wide, controls of 44px">
          <div className="w-dialog-width-sm max-w-full">
            <GalleryDemo label="Jobs in a gallery on a phone" finger onLast={setLast} />
          </div>
        </Row>
      </Section>

      <Section id="calendar" title="Calendar">
        <Row label="a full day, today, one open beside it, rows without a date; ⋯ makes the name a field">
          <div className="w-full min-w-0">
            <CalendarDemo label="Jobs by date" onLast={setLast} />
          </div>
        </Row>
        <Row label="for somebody who may only read, without rows">
          <div className="w-full min-w-0">
            <CalendarDemo label="Dates to read" reader bare onLast={setLast} />
          </div>
        </Row>
      </Section>
      <Section id="calendar-finger" title="Calendar, on a phone">
        <Row label="marks on the days, the chosen day's rows below">
          <div className="w-dialog-width-sm max-w-full">
            <CalendarDemo label="Jobs by date on a phone" finger onLast={setLast} />
          </div>
        </Row>
      </Section>
      <Section id="timeline" title="Timeline">
        <Row label="a long name, a single day, one open beside it, one without a date; ⋯ makes the name a field">
          <div className="w-full min-w-0">
            <TimelineDemo label="Jobs over time" onLast={setLast} />
          </div>
        </Row>
        <Row label="for somebody who may only read, without rows">
          <div className="w-full min-w-0">
            <TimelineDemo label="Bars to read" reader bare onLast={setLast} />
          </div>
        </Row>
      </Section>
      <Section id="timeline-finger" title="Timeline, on a phone">
        <Row label="the name above its bar">
          <div className="w-dialog-width-sm max-w-full">
            <TimelineDemo label="Jobs over time on a phone" finger onLast={setLast} />
          </div>
        </Row>
      </Section>
      <Section id="chart" title="Chart">
        <Row label="bars with their values, one part chosen, a long name; every group in rows under it">
          <div className="w-full min-w-0">
            <ChartDemo caption="Rows by status" shape="bar" values table onLast={setLast} />
          </div>
        </Row>
        <Row label="bars on their side, the parts doing nothing">
          <div className="w-full min-w-0">
            <ChartDemo caption="Rows by status, sideways" shape="hbar" still onLast={setLast} />
          </div>
        </Row>
        <Row label="a line, its legend hidden until the focus is in it">
          <div className="w-full min-w-0">
            <ChartDemo caption="Rows by status, as a line" shape="line" legend="none" onLast={setLast} />
          </div>
        </Row>
        <Row label="a donut, its legend beside it">
          <div className="w-full min-w-0">
            <ChartDemo caption="Rows by status, as a donut" shape="donut" legend="right" onLast={setLast} />
          </div>
        </Row>
        <Row label="one number">
          <div className="w-full min-w-0">
            <ChartFrame caption="Rows in all" flush notes={[]}>
              <ChartNumber title="Rows" value="1,223" height="small" />
            </ChartFrame>
          </div>
        </Row>
      </Section>
      <Section id="chart-finger" title="Chart, on a phone">
        <Row label="a donut with its legend below">
          <div className="w-dialog-width-sm max-w-full">
            <ChartDemo caption="Rows by status on a phone" shape="donut" legend="right" finger onLast={setLast} />
          </div>
        </Row>
      </Section>
      <Section id="row-list" title="RowList">
        <Row label="as wide as its panel">
          <div className="w-dialog-width-sm max-w-full">
            <RowListDemo onLast={setLast} />
          </div>
        </Row>
      </Section>
      <Section id="row-list-finger" title="RowList, on a phone">
        <Row label="under a calendar's month">
          <div className="w-dialog-width-sm max-w-full">
            <RowListDemo finger onLast={setLast} />
          </div>
        </Row>
      </Section>
      <Section id="toggle-group" title="ToggleGroup">
        <Row label="one of a few, at once; and for a finger">
          <ToggleGroupDemo label="Scale of an example" onLast={setLast} />
          <ToggleGroupDemo label="Scale for a finger" finger onLast={setLast} />
        </Row>
      </Section>
      <Section id="form" title="Form">
        <Row label="shared, its heading typed in place, every kind of field">
          <FormDemo at="wide" onLast={setLast} />
        </Row>
        <Row label="as a visitor reads it, with what is wrong; and what stands there after">
          <FormDemo at="visitor" onLast={setLast} />
          <FormSent level={2} title="Thank you!" body="Your answer has been submitted." again="Send another answer" onAgain={() => setLast('form again')} />
        </Row>
      </Section>
      <Section id="form-finger" title="Form, on a phone">
        <Row label="44px controls; the page around it">
          <FormDemo at="phone" onLast={setLast} />
        </Row>
      </Section>
      <Section id="carried" title="Carried">
        <Row label="what is under the pointer on its way">
          <CarriedDemo />
        </Row>
      </Section>

      <Section id="board" title="Board">
        <Row label="cards that can be dragged; one column takes none; a hidden column">
          <div className="w-full min-w-0">
            <BoardDemo label="Jobs" onLast={setLast} />
          </div>
        </Row>
        <Row label="lanes that fold">
          <div className="w-full min-w-0">
            <BoardDemo label="Jobs in lanes" laned onLast={setLast} />
          </div>
        </Row>
        <Row label="columns to put in order, by their headings, which open a menu; the last stays last">
          <div className="w-full min-w-0">
            <BoardDemo label="Jobs to arrange" laned arranged onLast={setLast} />
          </div>
        </Row>
        <Row label="for somebody who may only read">
          <div className="w-full min-w-0">
            <BoardDemo label="Jobs to read" reader onLast={setLast} />
          </div>
        </Row>
        <Row label="forty columns, five hundred cards in the first, drawn near the screen only">
          <div role="group" aria-label="Many jobs scroll" className="h-embed-height w-full min-w-0 overflow-y-auto">
            <BoardDemo label="Many jobs" many onLast={setLast} />
          </div>
        </Row>
        <Row label="a card whose name is a field: a new one, or Rename">
          <NamedCardDemo />
        </Row>
      </Section>
      <Section id="board-finger" title="Board, on a phone">
        <Row label="the next column at the edge; a finger holds a card to drag it">
          <div className="w-dialog-width-sm max-w-full">
            <BoardDemo label="Jobs on a phone" finger onLast={setLast} />
          </div>
        </Row>
        <Row label="lanes">
          <div className="w-dialog-width-sm max-w-full">
            <BoardDemo label="Lanes on a phone" finger laned arranged onLast={setLast} />
          </div>
        </Row>
        <Row label="a card whose name is a field">
          <div className="w-dialog-width-sm max-w-full">
            <NamedCardDemo finger />
          </div>
        </Row>
      </Section>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Catalog />
  </StrictMode>,
);

// A plain Plate editor (paragraphs only) in the text surface: the surface's
// look, not the page editor's blocks.
function SurfaceDemo() {
  const editor = usePlateEditor({
    value: [{ type: 'p', children: [{ text: 'The three goals for the quarter, and what we turned down.' }] }],
  });
  return (
    <Plate editor={editor}>
      <TextSurface aria-label="Sample text" />
    </Plate>
  );
}
