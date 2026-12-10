# Data model: the new body shape

The one table the Go converter (BlockNote to new), the Go reader (new to the
server's internal blocks) and the editor share. A change to it changes all
three, and the corpus test (SC-005) holds them together.

## Body

```json
{"format": "plate", "blocks": [ /* elements */ ]}
```

A JSON array is a BlockNote body (R1). Anything else is refused on write and
read as an empty page, as an unparsable body is today.

## Element

| Field | Meaning |
|-------|---------|
| `id` | The block id, copied from BlockNote unchanged (comments, links and embeds point at it). Unique in a body; the converter gives a repeated id a new one and reports it. |
| `type` | The block type (table below). |
| `children` | Text leaves (`{"text": "…", "bold": true, …}`) and inline elements; or, for container types, elements. |
| `indent` | Nesting depth, 1 and up, for a block that was a child of another block in BlockNote; absent (0) at the top level. A list item (any `listStyleType`) counts from 1: a top-level item has `indent` 1, its child 2, which is how the editor's list plugin reads it. |
| every other field | A BlockNote prop, under its BlockNote name, kept as it was (R7). Fields a type does not read stay on the element. |

**Nesting.** BlockNote nests blocks under a block that also has text; a Slate
element holds either text or elements, not both. So nesting becomes `indent`
on a flat list, in document order, and the reader rebuilds BlockNote's tree
from it for the readers that walk children. Columns and tables are true
containers and stay nested.

**Server writes.** A writer works on BlockNote's array (readBody) and stores
through `storeEdited`: every top-level block it left as it read it keeps the
elements it was stored as, byte for byte, and only what it added or changed is
converted. So a field the mapping cannot carry survives any write that does
not touch its block.

## Types

| BlockNote | New | Notes |
|-----------|-----|-------|
| paragraph | `p` | |
| heading (`level`, `isToggleable`) | `h1`–`h3` | `level` kept as a field too, so a heading turned into a paragraph and back keeps its level |
| bulletListItem / numberedListItem (`start`) / checkListItem (`checked`) | `p` with `listStyleType` `disc` / `decimal` / `todo` | `checked`, `start` kept as fields (the Notion test). Any other style the editor writes (`lower-alpha`, `circle`…) reads as a bulletListItem with the style in `props.listStyleType`, and comes back as it was |
| toggleListItem | `toggle` | children follow with `indent` |
| quote | `blockquote` | |
| codeBlock (`language`) | `code_block` with `code_line` children | |
| table | `table` > `tr` > `td` > `p` | column widths and header rows kept as fields; a cell in BlockNote's object form (`tableCell`, with props) is marked `tableCell: true`. On the way back (#1355), whatever else the editor writes is a prop BlockNote's readers ignore: a row's fields under the row's `props`, a cell's (`th`, spans, a background, several blocks) in a `tableCell` with `cellType` `th`/`td` and, for more than one block or a block with fields, `cellBlocks`; a cell's blocks read as lines of its content. Ids of rows, cells and a cell's one paragraph sit beside the props (`id`, `blockId`), so a Markdown edit keeps them (`carryIDs`) and refuses only a table with formatting Markdown cannot say |
| image, video, audio, file | `img`, `video`, `audio`, `file` | `url`, `caption`, `name`, `showPreview`, `previewWidth` kept |
| divider | `hr` | |
| callout | `callout` | tone, emoji kept |
| toc | `toc` | |
| subpages | `subpages` | |
| bookmark | `bookmark` | url and preview fields kept |
| database | `database` | `collectionId`, `local` (the embed's own views, spec 014), `chartKind` kept |
| columns (`count`, `widths`) > column | `column_group` > `column` | `count`, `widths` kept on the group; columns' blocks nested. A column's own fields and an empty column come back through the group's `plateColumns` prop (an empty column reads as an empty paragraph without an id), its id through `columnIds` beside the props (#1355) |
| mermaid | `mermaid` | `code`, `svg`, `rev` kept (the print view needs `svg`) |
| any other type, or a block a prop of which clashes with a field name above | `bn_block`, holding the BlockNote block whole (children included) under `bn`, with one empty text child | reported as kept whole (US5, 3); the editor shows it as a block it cannot edit, and it comes back exactly |
| (way back) an element the server does not know | `plate_unknown` for the readers, the element whole under `props.plate` | comes back exactly through any server write |

## Inline

| BlockNote | New |
|-----------|-----|
| text with styles (bold, italic, underline, strike, code, textColor, backgroundColor) | a text leaf with the same names as marks |
| link (`href`) | `a` element with `url`, its text as children |
| pageLink (`pageId`) | `page_link` inline void element with `pageId` |
| any other inline item | `bn_inline`, the item whole under `bn`, with one empty text child |
| (way back) an inline element the server does not know (a mention, a date) | `plate_inline` for the readers, the element whole under `props.plate` |

## Instance marker

`app_settings.block_format`: absent (BlockNote, today) or `plate`, written by
the run (R4) before the first page converts, so a run stopped half-way leaves
an instance the current frontend does not start on; the next run finishes it. The server reads it at start.
