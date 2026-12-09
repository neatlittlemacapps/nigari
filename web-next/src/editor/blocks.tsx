import type { ReactNode } from 'react';
import { KEYS, type SlateEditor, type TElement } from 'platejs';
import { toggleList } from '@platejs/list';
import { insertTable } from '@platejs/table';
import { toggleCodeBlock } from '@platejs/code-block';
import { t } from '../i18n';
import type { OptionGroup } from '../ui/OptionList';
import * as I from './icons';
import { newId } from './ids';

// The blocks the slash menu makes (spec 033, T035): every default block of
// data-model.md, in groups as web/'s menu has them, each with its Markdown
// shortcut where it has one. The menu filters on the label and on the extra
// words, in the reader's language and in English, so "/todo" finds To-do in
// every language.

export type BlockKind =
  | 'p'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'bullets'
  | 'numbers'
  | 'todo'
  | 'toggle'
  | 'quote'
  | 'callout'
  | 'code'
  | 'table'
  | 'toc'
  | 'subpages'
  | 'hr'
  | 'img'
  | 'video'
  | 'audio'
  | 'file'
  | 'bookmark'
  | 'mermaid'
  | 'columns'
  | 'database';

type Entry = { kind: BlockKind; label: () => string; icon: ReactNode; hint?: string; words: string };

const TEXT: Entry[] = [
  { kind: 'p', label: () => t('Text'), icon: <I.Text />, words: 'text paragraph plain' },
  { kind: 'h1', label: () => t('Heading 1'), icon: <I.Heading1 />, hint: '#', words: 'heading title h1' },
  { kind: 'h2', label: () => t('Heading 2'), icon: <I.Heading2 />, hint: '##', words: 'heading subtitle h2' },
  { kind: 'h3', label: () => t('Heading 3'), icon: <I.Heading3 />, hint: '###', words: 'heading h3' },
  { kind: 'bullets', label: () => t('Bulleted list'), icon: <I.Bullets />, hint: '-', words: 'bullet list unordered ul' },
  { kind: 'numbers', label: () => t('Numbered list'), icon: <I.Numbers />, hint: '1.', words: 'number list ordered ol' },
  { kind: 'todo', label: () => t('To-do'), icon: <I.Todo />, hint: '[]', words: 'todo check task checkbox' },
  { kind: 'toggle', label: () => t('Toggle'), icon: <I.ToggleIcon />, words: 'toggle collapse fold' },
  { kind: 'quote', label: () => t('Quote'), icon: <I.Quote />, hint: '>', words: 'quote blockquote citation' },
  { kind: 'callout', label: () => t('Callout'), icon: <I.CalloutIcon />, words: 'callout note info warning tip' },
  { kind: 'code', label: () => t('Code'), icon: <I.Code />, hint: '```', words: 'code snippet pre' },
];
const LAYOUT: Entry[] = [
  { kind: 'table', label: () => t('Table'), icon: <I.TableIcon />, words: 'table grid' },
  { kind: 'hr', label: () => t('Divider'), icon: <I.DividerIcon />, hint: '---', words: 'divider line separator hr' },
  { kind: 'toc', label: () => t('Table of contents'), icon: <I.TocIcon />, words: 'toc contents outline headings' },
  { kind: 'subpages', label: () => t('Sub-pages'), icon: <I.SubpagesIcon />, words: 'subpages sub-pages children pages' },
  { kind: 'columns', label: () => t('Columns'), icon: <I.ColumnsIcon />, words: 'columns side by side layout two' },
  { kind: 'database', label: () => t('Database'), icon: <I.DatabaseIcon />, words: 'database collection embed table rows' },
];
const MEDIA: Entry[] = [
  { kind: 'img', label: () => t('Image'), icon: <I.ImageIcon />, words: 'image picture photo img' },
  { kind: 'video', label: () => t('Video'), icon: <I.VideoIcon />, words: 'video movie' },
  { kind: 'audio', label: () => t('Audio'), icon: <I.AudioIcon />, words: 'audio sound music' },
  { kind: 'file', label: () => t('File'), icon: <I.FileIcon />, words: 'file attachment' },
  { kind: 'bookmark', label: () => t('Bookmark'), icon: <I.BookmarkIcon />, words: 'bookmark link embed youtube vimeo web' },
  { kind: 'mermaid', label: () => t('Diagram'), icon: <I.DiagramIcon />, words: 'diagram mermaid flow flowchart graph chart' },
];

/** The menu's groups for what has been typed after the slash. */
export function blockGroups(query: string): OptionGroup[] {
  const q = query.trim().toLowerCase();
  // A word of the label or of the extra words starts with what was typed:
  // "ordered" finds the numbered list, not "unordered" in the bulleted one.
  const starts = (text: string) => text.toLowerCase().split(/[\s-]+/).some((w) => w.startsWith(q));
  const pick = (entries: Entry[]) =>
    entries
      .filter((e) => !q || starts(e.label()) || starts(e.words))
      .map((e) => ({ key: e.kind, label: e.label(), icon: e.icon, hint: e.hint }));
  return [
    { label: t('Text'), options: pick(TEXT) },
    { label: t('Layout'), options: pick(LAYOUT) },
    { label: t('Media'), options: pick(MEDIA) },
  ];
}

/** The kinds in the order the menu shows them, for the arrow keys. */
export function blockOrder(groups: OptionGroup[]): string[] {
  return groups.flatMap((g) => g.options.map((o) => o.key));
}

const LIST_STYLE: Partial<Record<BlockKind, string>> = { bullets: 'disc', numbers: 'decimal', todo: 'todo' };
const VOID: Partial<Record<BlockKind, string>> = { toc: 'toc', subpages: 'subpages', bookmark: 'bookmark', mermaid: 'mermaid', database: 'database', hr: KEYS.hr, img: KEYS.img, video: KEYS.video, audio: KEYS.audio, file: KEYS.file };
/** A new diagram's source, as web/ starts one: it draws at once, and shows
 *  what the text looks like. */
const STARTER_DIAGRAM = 'graph TD\n  A[Start] --> B[Done]'; // i18n-ok: Mermaid source, not prose
const MEDIA_TYPES = new Set<string>([KEYS.img, KEYS.video, KEYS.audio, KEYS.file, 'bookmark']);
const TEXT_TYPE: Partial<Record<BlockKind, string>> = { p: KEYS.p, h1: 'h1', h2: 'h2', h3: 'h3', quote: KEYS.blockquote, toggle: KEYS.toggle, callout: 'callout' };

/** Makes the block at the selection a block of `kind`, or adds one after it
 *  when that kind holds no text (a divider, a table, an image). */
export function makeBlock(editor: SlateEditor, kind: BlockKind) {
  const entry = editor.api.block();
  if (!entry) return;
  const [node, path] = entry as [TElement, number[]];

  const style = LIST_STYLE[kind];
  if (style) {
    // Set on this block alone. Plate's toggleList restyles the block's
    // whole list when it is already in one, so a bullet item turned into a
    // to-do from the menu turned every bullet above it too. The list plugin
    // numbers the block (listStart) itself.
    if (node.type !== KEYS.p) editor.tf.setNodes({ type: KEYS.p }, { at: path });
    if (!node.listStyleType) {
      toggleList(editor, { listStyleType: style });
    } else if (node.listStyleType !== style) {
      editor.tf.setNodes({ listStyleType: style, ...(style === 'todo' ? { checked: false } : {}) }, { at: path });
      if (style !== 'todo') editor.tf.unsetNodes('checked', { at: path });
    }
    return;
  }

  const textType = TEXT_TYPE[kind];
  if (textType) {
    // Out of a list first: a heading made from the slash menu is a heading,
    // not a list item, so the list's own fields go with it (its indent and
    // a to-do's tick too, or the heading is drawn indented). Fields that are
    // not the list's stay on the block (research R7).
    if (node.listStyleType) editor.tf.unsetNodes(['listStyleType', 'listStart', 'indent', 'checked'], { at: path });
    editor.tf.setNodes({ type: textType }, { at: path });
    return;
  }

  if (kind === 'code') {
    toggleCodeBlock(editor);
    return;
  }

  const empty = editor.api.isEmpty(node);
  const at = empty ? path : [...path.slice(0, -1), path[path.length - 1] + 1];
  if (kind === 'table') {
    if (empty) editor.tf.removeNodes({ at: path });
    insertTable(editor, { rowCount: 3, colCount: 3 }, { at, select: true });
    return;
  }
  if (kind === 'columns') {
    // Never one row inside another: from inside a column the new row goes
    // after the row it is in (web/ allows no nesting either).
    const top = path.length > 1 ? [path[0] + 1] : at;
    if (empty && path.length === 1) editor.tf.removeNodes({ at: path });
    const column = () => ({ type: 'column', children: [{ type: KEYS.p, id: newId(), children: [{ text: '' }] }] });
    // A text block after it, so there is a line to type on below the row.
    editor.tf.insertNodes(
      [
        { type: 'column_group', id: newId(), count: 2, widths: '', children: [column(), column()] },
        { type: KEYS.p, id: newId(), children: [{ text: '' }] },
      ],
      { at: top },
    );
    editor.tf.select(editor.api.start([...top, 0, 0])!);
    return;
  }
  const type = VOID[kind];
  if (!type) return;
  if (empty) editor.tf.removeNodes({ at: path });
  editor.tf.insertNodes(
    [
      { type, id: newId(), ...(MEDIA_TYPES.has(type) ? { url: '' } : {}), ...(type === 'mermaid' ? { code: STARTER_DIAGRAM } : {}), ...(type === 'database' ? { collectionId: '', local: '' } : {}), children: [{ text: '' }] },
      // A text block after it, so the person can type on.
      { type: KEYS.p, id: newId(), children: [{ text: '' }] },
    ],
    { at },
  );
  // The text block's own path: `at` can be inside a table cell, where the
  // top-level block after `at[0]` is past the whole table, or missing.
  const after = [...at.slice(0, -1), at[at.length - 1] + 1];
  const start = editor.api.start(after);
  if (start) editor.tf.select(start);
}
