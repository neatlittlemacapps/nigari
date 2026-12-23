import type { MenuFunction } from '../editor/menuIcons';

// What a person can do to a database's row from the table, listed once (spec
// 035, T016; the Content actions row in .specify/memory/surfaces.md), as
// actions/page.ts does for a page. The ⋯, a right click and Shift+F10 open
// the same menu, drawn from this list. A press on the name opens the row.
//
// The rest of web/'s row menu comes with the slice that builds it
// (ROW_LEFT_OUT, held by check-editor.mjs), rather than shown and dead.

export type RowAction = {
  id: 'openInNewTab' | 'rename';
  fn: MenuFunction;
  /** Changes the row: not for a person who may only read. */
  changes?: true;
};

export const ROW_ACTIONS: readonly RowAction[] = [
  { id: 'openInNewTab', fn: 'openInNewTab' },
  { id: 'rename', fn: 'edit', changes: true },
];

export const ROW_LEFT_OUT: readonly { id: string; reason: string }[] = [
  { id: 'favourite', reason: 'Slice 8 of spec 035, with the rest of the row’s actions.' },
  { id: 'copyLink', reason: 'Slice 8 of spec 035, with the rest of the row’s actions.' },
  { id: 'duplicate', reason: 'Slice 8 of spec 035, with the rest of the row’s actions.' },
  { id: 'addSubItem', reason: 'Slice 8 of spec 035: sub-items are not drawn yet.' },
  { id: 'trash', reason: 'Slice 8 of spec 035, with the way back out of the trash.' },
];

export const rowMenu = (canWrite: boolean) => ROW_ACTIONS.filter((a) => canWrite || !a.changes);
