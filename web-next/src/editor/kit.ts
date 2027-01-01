import { KEYS, createRuleFactory } from 'platejs';
import { createPlatePlugin } from 'platejs/react';
import {
  BoldPlugin,
  CodePlugin,
  H1Plugin,
  H2Plugin,
  H3Plugin,
  HorizontalRulePlugin,
  ItalicPlugin,
  StrikethroughPlugin,
  UnderlinePlugin,
} from '@platejs/basic-nodes/react';
import {
  BoldRules,
  CodeRules,
  HeadingRules,
  HorizontalRuleRules,
  ItalicRules,
  StrikethroughRules,
} from '@platejs/basic-nodes';
import { ListPlugin } from '@platejs/list/react';
import { BulletedListRules, OrderedListRules, TaskListRules } from '@platejs/list';
import { IndentPlugin } from '@platejs/indent/react';
import { TogglePlugin } from '@platejs/toggle/react';
import { TableCellHeaderPlugin, TableCellPlugin, TablePlugin, TableRowPlugin } from '@platejs/table/react';
import { AudioPlugin, FilePlugin, ImagePlugin, VideoPlugin } from '@platejs/media/react';
import { LinkPlugin } from '@platejs/link/react';
import { CodeBlockPlugin, CodeLinePlugin } from '@platejs/code-block/react';
import { CodeBlockRules } from '@platejs/code-block';
import { ListStartPlugin } from './listStart';
import * as N from './nodes';
import { Callout } from './blocks/Callout';
import { Toc } from './blocks/Toc';
import { Subpages } from './blocks/Subpages';
import { PageLink } from './blocks/PageLink';
import { Mermaid } from './blocks/Mermaid';
import { ColumnElement, ColumnGroup } from './blocks/Columns';
import { Bookmark } from './blocks/Bookmark';
import { DatabaseEmbed } from './blocks/Database';
import { EmbedEventsPlugin } from './blocks/embedEvents';

// The default blocks of the new editor (spec 033, T034; data-model.md names
// each type and its fields), each drawn by nodes.tsx, with the Markdown
// shortcuts the slash menu shows as hints. Plate's own names are the stored
// types: `p`, `h1`–`h3`, `blockquote`, `code_block`/`code_line`, `table`/`tr`/
// `td`/`th`, `img`/`video`/`audio`/`file`, `hr`, `toggle`, `a`, and the list
// fields `listStyleType`/`indent` on a block.

/** A quote is a text block, as the stored shape has it (server/blockshape.go:
 *  `blockquote` holding text, BlockNote's quote). Plate 53's own quote is a
 *  container: its normaliser wraps the text in a paragraph, which would
 *  change every converted quote the moment it was touched, and the slash
 *  menu's next block went inside it. So the quote is a plain element here,
 *  with the same "> " shortcut turning the block into a quote. */
const QuotePlugin = createPlatePlugin({
  key: KEYS.blockquote,
  node: { isElement: true, component: N.Blockquote },
  inputRules: [
    createRuleFactory({
      type: 'blockStart',
      trigger: ' ',
      enabled: ({ editor }) => !editor.api.some({ match: { type: [editor.getType(KEYS.codeBlock)] } }),
      match: '>',
    })(),
  ],
});

/** How a struck word is stored: as the current editor and every reader on the
 *  server have it, not under Plate's own `strikethrough` (#1702). That lost
 *  the line on a shared page, in an export and in a converted page. */
export const STRIKE = 'strike';
/** What this editor stored before that. Still drawn, as in a version or for a
 *  reader, and renamed once somebody who may edit opens the page (Editor.tsx). */
export const OLD_STRIKE = 'strikethrough';
const OldStrikePlugin = createPlatePlugin({ key: 'oldStrike', node: { type: OLD_STRIKE, isLeaf: true } });

/** Which blocks can be in a list or indented: the text blocks. */
const TEXT_BLOCKS = [KEYS.p, 'h1', 'h2', 'h3', KEYS.blockquote, KEYS.codeBlock, KEYS.toggle];

// Shift+Tab leaves the text when there is nothing to outdent. Plate's indent
// plugin takes Shift+Tab on any text block, indented or not, so focus could
// never move back from the text to the page's header by keyboard (a keyboard
// trap, WCAG 2.1.2; found in T043). Indented blocks and list items still
// outdent, and a table and a code block keep their own Shift+Tab.
//
// And Escape, then Tab or Shift+Tab, leaves the text from anywhere: an
// indented block, a list, a table, a code block (#1365). Tab itself indents,
// so without it focus could never move on from the text by keyboard, which
// is the trap WCAG 2.1.2 forbids. Escape is what other editors use for the
// same, and the text says so to a screen reader (aria-description, Editor.tsx).
// Any other key, a click or leaving the text forgets the Escape.
const leaving = new WeakSet<object>();

/** Escape was pressed in the text: the next Tab leaves it. */
export function markLeaving(editor: object) {
  leaving.add(editor);
}

/** Anything else happened: Tab indents again. */
export function forgetLeaving(editor: object) {
  leaving.delete(editor);
}

// While the slash or page-link menu is open, Tab picks from it (the menus'
// onKeyDown, Editor.tsx). Plate's own Tab handler runs before that, so the
// block was indented and then the pick made (#1369): it does nothing then.
const menuOpen = new WeakSet<object>();

/** Whether a menu at the caret takes Tab. */
export function setMenuOpen(editor: object, open: boolean) {
  if (open) menuOpen.add(editor);
  else menuOpen.delete(editor);
}

// Its Tab wraps every other plugin's: Plate wraps overrides in plugin order,
// the last one outermost, so it is listed last and sorts last (a priority
// under the default 100). Listed before the table plugins, a table's Tab ran
// first and moved to the next cell, so Escape, then Tab, never left a table
// (the review of #1365).
const LeaveOnShiftTab = createPlatePlugin({ key: 'leaveOnShiftTab', priority: 1 }).overrideEditor(({ editor, tf: { tab } }) => ({
  transforms: {
    tab(options) {
      if (menuOpen.has(editor)) return true; // handled: the menu picks
      if (leaving.has(editor)) {
        // Not handled: the browser moves focus, as for any other Tab.
        leaving.delete(editor);
        return false;
      }
      if (options.reverse) {
        const entry = editor.api.block();
        const own = editor.api.some({ match: { type: [KEYS.table, KEYS.codeBlock] } });
        if (entry && !own && !(entry[0] as { indent?: number }).indent) return false;
      }
      return tab(options);
    },
  },
}));

export const editorPlugins = [
  // First: what happens inside a database is not the text's.
  EmbedEventsPlugin,
  // Text blocks. A paragraph is Plate's default element: drawn by the
  // `components` below (Editor.tsx), not by a plugin of its own.
  H1Plugin.configure({ inputRules: [HeadingRules.markdown()] }).withComponent(N.H1),
  H2Plugin.withComponent(N.H2),
  H3Plugin.withComponent(N.H3),
  QuotePlugin,
  HorizontalRulePlugin.configure({ inputRules: [HorizontalRuleRules.markdown()] }).withComponent(N.Divider),
  CodeBlockPlugin.configure({ inputRules: [CodeBlockRules.markdown({ on: 'match' })] }).withComponent(N.CodeBlock),
  CodeLinePlugin.withComponent(N.CodeLine),

  // Lists are a field on a text block, drawn around it.
  // A list item's indent is drawn by its marker's wrapper (nodes.tsx
  // ListItem), so the margin is not put on the block inside as well: there it
  // moved the text away from a bullet that stayed in the first column (#1395).
  IndentPlugin.configure({
    inject: {
      targetPlugins: TEXT_BLOCKS,
      nodeProps: {
        nodeKey: 'indent',
        styleKey: 'marginLeft',
        query: ({ nodeProps }) => !nodeProps.element?.listStyleType,
        transformNodeValue: ({ getOptions, nodeValue }) => {
          const { offset = 24, unit = 'px' } = getOptions();
          return nodeValue * offset + unit;
        },
      },
    },
  }),
  ListPlugin.configure({
    inject: { targetPlugins: TEXT_BLOCKS },
    // Drawn outside the block (nodes.tsx ListWrapper); Plate's own marker,
    // drawn inside it with inline styles, is switched off.
    render: { aboveNodes: N.ListWrapper, belowNodes: () => undefined },
    inputRules: [BulletedListRules.markdown(), OrderedListRules.markdown(), TaskListRules.markdown()],
  }),
  ListStartPlugin,
  TogglePlugin.withComponent(N.Toggle),

  // Slice 3's blocks (spec 033, T046–T053), each drawn by its file in blocks/.
  // A callout holds text, as web/'s does (server/blockshape.go: callout is a
  // text type).
  createPlatePlugin({ key: 'callout', node: { isElement: true, component: Callout } }),
  // The rest hold no text: void blocks, as server/blockshape.go has them.
  createPlatePlugin({ key: 'toc', node: { isElement: true, isVoid: true, component: Toc } }),
  createPlatePlugin({ key: 'subpages', node: { isElement: true, isVoid: true, component: Subpages } }),
  createPlatePlugin({ key: 'bookmark', node: { isElement: true, isVoid: true, component: Bookmark } }),
  createPlatePlugin({ key: 'database', node: { isElement: true, isVoid: true, component: DatabaseEmbed } }),
  createPlatePlugin({ key: 'mermaid', node: { isElement: true, isVoid: true, component: Mermaid } }),
  createPlatePlugin({ key: 'column_group', node: { isElement: true, component: ColumnGroup } }),
  createPlatePlugin({ key: 'column', node: { isElement: true, component: ColumnElement } }),
  // Inline: it sits in a line of text, between words (T053).
  createPlatePlugin({ key: 'page_link', node: { isElement: true, isInline: true, isVoid: true, component: PageLink } }),

  TablePlugin.withComponent(N.Table),
  TableRowPlugin.withComponent(N.TableRow),
  TableCellPlugin.withComponent(N.TableCell),
  TableCellHeaderPlugin.withComponent(N.TableHeaderCell),

  ImagePlugin.withComponent(N.Media),
  VideoPlugin.withComponent(N.Media),
  AudioPlugin.withComponent(N.Media),
  FilePlugin.withComponent(N.Media),

  LinkPlugin.withComponent(N.Link),

  // Marks, with their Markdown shortcuts (**bold**, *italic*, ~~strike~~, `code`).
  BoldPlugin.configure({ inputRules: [BoldRules.markdown()] }).withComponent(N.Bold),
  ItalicPlugin.configure({ inputRules: [ItalicRules.markdown()] }).withComponent(N.Italic),
  UnderlinePlugin.withComponent(N.Underline),
  StrikethroughPlugin.configure({ node: { type: STRIKE }, inputRules: [StrikethroughRules.markdown()] }).withComponent(N.Strike),
  OldStrikePlugin.withComponent(N.Strike),
  CodePlugin.configure({ inputRules: [CodeRules.markdown()] }).withComponent(N.InlineCode),

  // Last, around every other plugin's Tab (its priority says so too).
  LeaveOnShiftTab,
];
