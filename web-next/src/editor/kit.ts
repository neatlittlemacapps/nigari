import { KEYS } from 'platejs';
import {
  BlockquotePlugin,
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
  BlockquoteRules,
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
import * as N from './nodes';

// The default blocks of the new editor (spec 033, T034; data-model.md names
// each type and its fields), each drawn by nodes.tsx, with the Markdown
// shortcuts the slash menu shows as hints. Plate's own names are the stored
// types: `p`, `h1`–`h3`, `blockquote`, `code_block`/`code_line`, `table`/`tr`/
// `td`/`th`, `img`/`video`/`audio`/`file`, `hr`, `toggle`, `a`, and the list
// fields `listStyleType`/`indent` on a block.

/** Which blocks can be in a list or indented: the text blocks. */
const TEXT_BLOCKS = [KEYS.p, 'h1', 'h2', 'h3', KEYS.blockquote, KEYS.codeBlock, KEYS.toggle];

export const editorPlugins = [
  // Text blocks. A paragraph is Plate's default element: drawn by the
  // `components` below (Editor.tsx), not by a plugin of its own.
  H1Plugin.configure({ inputRules: [HeadingRules.markdown()] }).withComponent(N.H1),
  H2Plugin.withComponent(N.H2),
  H3Plugin.withComponent(N.H3),
  BlockquotePlugin.configure({ inputRules: [BlockquoteRules.markdown()] }).withComponent(N.Blockquote),
  HorizontalRulePlugin.configure({ inputRules: [HorizontalRuleRules.markdown()] }).withComponent(N.Divider),
  CodeBlockPlugin.configure({ inputRules: [CodeBlockRules.markdown({ on: 'match' })] }).withComponent(N.CodeBlock),
  CodeLinePlugin.withComponent(N.CodeLine),

  // Lists are a field on a text block, drawn around it.
  IndentPlugin.configure({ inject: { targetPlugins: TEXT_BLOCKS } }),
  ListPlugin.configure({
    inject: { targetPlugins: TEXT_BLOCKS },
    render: { belowNodes: N.ListWrapper },
    inputRules: [BulletedListRules.markdown(), OrderedListRules.markdown(), TaskListRules.markdown()],
  }),
  TogglePlugin.withComponent(N.Toggle),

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
  StrikethroughPlugin.configure({ inputRules: [StrikethroughRules.markdown()] }).withComponent(N.Strike),
  CodePlugin.configure({ inputRules: [CodeRules.markdown()] }).withComponent(N.InlineCode),
];
