import type { TElement } from 'platejs';
import { useEditorRef, useReadOnly, type PlateElementProps } from 'platejs/react';
import { equalWidths, formatWidths, parseWidths } from '../../../../web/src/columnWidths';
import { t } from '../../i18n';
import { Column, ColumnRow } from '../../ui/ColumnRow';
import { useColumnDrop } from '../dragStore';

// Blocks side by side (spec 033, T051): a `column_group` holding 2 to 4
// `column`s, each holding blocks, the shape the server converts to and from
// web/'s columns block (server/blockshape.go). The split is the group's
// `widths`, percents as web/ writes them ("70,30", empty for equal), and
// `count` beside it, which web/ and the export read. Dragging a divider
// writes both once, when it ends (D4); the drag itself is ui/ColumnRow's.

type GroupElement = TElement & { widths?: string; count?: number };

export function ColumnGroup({ attributes, children, element }: PlateElementProps) {
  const editor = useEditorRef();
  const readOnly = useReadOnly();
  const n = Math.max(1, element.children.length);
  const widths = parseWidths((element as GroupElement).widths, n) ?? equalWidths(n);
  const resize = (w: number[]) => {
    const at = editor.api.findPath(element);
    if (at) editor.tf.setNodes({ widths: formatWidths(w), count: w.length }, { at });
  };
  return (
    <ColumnRow
      {...attributes}
      widths={widths}
      onResize={readOnly ? undefined : resize}
      splitLabel={(left, right) => t('{left} / {right}', { left: String(left), right: String(right) })}
      dividerLabel={t('Column width')}
    >
      {children}
    </ColumnRow>
  );
}

export function ColumnElement({ attributes, children, element }: PlateElementProps) {
  const editor = useEditorRef();
  const path = editor.api.findPath(element);
  const index = path ? path[path.length - 1] : 0;
  const group = path ? editor.api.node<GroupElement>(path.slice(0, -1))?.[0] : undefined;
  // A block dragged to this column's edge opens a new column there (T062).
  const drop = useColumnDrop(group?.id as string | undefined, index, group?.children.length ?? 0);
  return (
    <Column {...attributes} index={index} drop={drop}>
      {children}
    </Column>
  );
}
