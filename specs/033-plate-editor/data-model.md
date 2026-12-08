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
| `indent` | Nesting depth, 1 and up, for a block that was a child of another block in BlockNote. Absent at the top level. |
| every other field | A BlockNote prop, under its BlockNote name, kept as it was (R7). Fields a type does not read stay on the element. |

**Nesting.** BlockNote nests blocks under a block that also has text; a Slate
element holds either text or elements, not both. So nesting becomes `indent`
on a flat list, in document order, and the reader rebuilds BlockNote's tree
from it for the readers that walk children. Columns and tables are true
containers and stay nested.

## Types

| BlockNote | New | Notes |
|-----------|-----|-------|
| paragraph | `p` | |
| heading (`level`, `isToggleable`) | `h1`–`h3` | `level` kept as a field too, so a heading turned into a paragraph and back keeps its level |
| bulletListItem / numberedListItem (`start`) / checkListItem (`checked`) | `p` with `listStyleType` `disc` / `decimal` / `todo` | `checked`, `start` kept as fields (the Notion test) |
| toggleListItem | `toggle` | children follow with `indent` |
| quote | `blockquote` | |
| codeBlock (`language`) | `code_block` with `code_line` children | |
| table | `table` > `tr` > `td`/`th` | column widths and header rows kept as fields |
| image, video, audio, file | `img`, `video`, `audio`, `file` | `url`, `caption`, `name`, `showPreview`, `previewWidth` kept |
| divider | `hr` | |
| callout | `callout` | tone, emoji kept |
| toc | `toc` | |
| subpages | `subpages` | |
| bookmark | `bookmark` | url and preview fields kept |
| database | `database` | `collectionId`, `local` (the embed's own views, spec 014), `chartKind` kept |
| columns (`count`, `widths`) > column | `column_group` > `column` | `count`, `widths` kept on the group; columns' blocks nested |
| mermaid | `mermaid` | `code`, `svg`, `rev` kept (the print view needs `svg`) |
| any other type | same `type`, every prop kept, children kept | reported as not carried (US5, 3) |

## Inline

| BlockNote | New |
|-----------|-----|
| text with styles (bold, italic, underline, strike, code, textColor, backgroundColor) | a text leaf with the same names as marks |
| link (`href`) | `a` element with `url`, its text as children |
| pageLink (`pageId`) | `page_link` inline void element with `pageId` |

## Instance marker

`app_settings.block_format`: absent (BlockNote, today) or `plate`, written by
the run (R4) after the last page converts. The server reads it at start.
