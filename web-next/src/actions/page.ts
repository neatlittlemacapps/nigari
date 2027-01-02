import type { MenuFunction } from '../editor/menuIcons';

// Everything a person can do to a page from a menu, listed once (spec 034,
// T022, plan R5; spec 037, R6; the Content actions row in
// .specify/memory/surfaces.md, as actions/block.ts does for a block). Each
// action names the menus it stands in: the sidebar's (a row's ⋯ and a right
// click on it) and the page's own, the ⋯ in its top bar. Both are drawn from
// this list, so the two cannot drift.
//
// The order is the spec's: put something in it, write about it, keep it at
// hand, change it, place it, how it looks, then set apart at the end the one
// that takes it away. Groups of at most three, so none needs a submenu
// (Content actions).
//
// Left out for now, each with its reason (PAGE_LEFT_OUT, held by
// check-editor.mjs), rather than shown and dead. That nothing web/'s two menus
// offer is missing from both lists is held by web/scripts/check-content-actions.mjs.

export type PagePlace = 'sidebar' | 'page';

export type PageAction = {
  id:
    | 'addInside'
    | 'newDatabaseInside'
    | 'description'
    | 'comments'
    | 'versionHistory'
    | 'favourite'
    | 'visibility'
    | 'shareToWeb'
    | 'openInNewTab'
    | 'rename'
    | 'duplicate'
    | 'saveAsTemplate'
    | 'moveToTop'
    | 'moveToWorkspace'
    | 'fullWidth'
    | 'trash';
  fn: MenuFunction;
  group: 'add' | 'about' | 'keep' | 'change' | 'place' | 'look' | 'danger';
  in: readonly PagePlace[];
  /** Changes the page or its place: not for a page the person may only read
   *  (FR-006). A favourite is the person's own, and so is a tab. */
  changes?: true;
  /** A button in the page's top bar: in its menu only where that bar is too
   *  narrow for it. */
  bar?: true;
  /** A choice among values: drawn as a submenu. */
  choice?: true;
};

export const PAGE_ACTIONS: readonly PageAction[] = [
  // The keyboard's way to what the row's + does (ui/Tree.tsx).
  { id: 'addInside', fn: 'addInside', group: 'add', in: ['sidebar'], changes: true },
  { id: 'newDatabaseInside', fn: 'newDatabase', group: 'add', in: ['sidebar'], changes: true },
  { id: 'description', fn: 'description', group: 'about', in: ['page'], changes: true },
  { id: 'comments', fn: 'toComments', group: 'about', in: ['page'] },
  // Changes nothing by itself: a reader may look too.
  { id: 'versionHistory', fn: 'versionHistory', group: 'about', in: ['page'] },
  { id: 'favourite', fn: 'favourite', group: 'keep', in: ['sidebar', 'page'], bar: true },
  { id: 'visibility', fn: 'visibility', group: 'keep', in: ['page'], changes: true, bar: true },
  // A reader sees how it is shared, and cannot change it.
  { id: 'shareToWeb', fn: 'shareToWeb', group: 'keep', in: ['page'], bar: true },
  { id: 'openInNewTab', fn: 'openInNewTab', group: 'keep', in: ['sidebar'] },
  { id: 'rename', fn: 'edit', group: 'change', in: ['sidebar'], changes: true },
  { id: 'duplicate', fn: 'duplicate', group: 'change', in: ['sidebar'], changes: true },
  { id: 'saveAsTemplate', fn: 'saveAsTemplate', group: 'change', in: ['sidebar'], changes: true },
  { id: 'moveToTop', fn: 'moveToTop', group: 'place', in: ['sidebar'], changes: true },
  { id: 'moveToWorkspace', fn: 'moveToWorkspace', group: 'place', in: ['sidebar'], changes: true, choice: true },
  { id: 'fullWidth', fn: 'fullWidth', group: 'look', in: ['page'], changes: true },
  { id: 'trash', fn: 'delete', group: 'danger', in: ['sidebar', 'page'], changes: true },
];

/** What web/'s two page menus have that these leave for a later slice of spec
 *  037, and why. An entry without a reason fails check-editor.mjs. */
export const PAGE_LEFT_OUT: readonly { id: string; reason: string }[] = [
  { id: 'saveAsDatabaseTemplate', reason: 'Spec 037, slice 7: a database’s own templates.' },
  { id: 'importFile', reason: 'Spec 037, slice 8: in and out.' },
  { id: 'exportMarkdown', reason: 'Spec 037, slice 8: in and out.' },
  { id: 'exportHtml', reason: 'Spec 037, slice 8: in and out.' },
  { id: 'print', reason: 'Spec 037, slice 8: in and out.' },
  { id: 'filesInSubtree', reason: 'Spec 037, slice 9: files below a page.' },
];

export type PageMenuFor = {
  place: PagePlace;
  /** The person may change it: their role in its workspace is not viewer. */
  canWrite: boolean;
  /** They may make it private: it is theirs, or they are an admin there. */
  mayHide?: boolean;
  /** At the top of its workspace already: nowhere higher to move it. */
  topLevel: boolean;
  /** Straight in a database, as a row of it: a template made from it would
   *  land beside it, as one more row. A database's own templates are what is
   *  wanted there (PAGE_LEFT_OUT). */
  inDatabase?: boolean;
  /** A database: its rows are made in it, not as pages inside it here; it has
   *  no text, and so no comments, versions or width of its own. */
  collection: boolean;
  /** Another workspace this person may write in. */
  elsewhere?: boolean;
  /** Its top bar has no room for the buttons that stand there. */
  narrow?: boolean;
  /** Its comments can be opened: not where its text did not load. */
  comments?: boolean;
};

const GROUPS: readonly PageAction['group'][] = ['add', 'about', 'keep', 'change', 'place', 'look', 'danger'];

/** The menu for one page, in groups: a separator goes between groups, and a
 *  group with nothing in it is dropped. */
export function pageMenuSections(page: PageMenuFor): PageAction[][] {
  const fits = PAGE_ACTIONS.filter(
    (a) =>
      a.in.includes(page.place) &&
      (page.canWrite || !a.changes) &&
      !(a.bar && page.place === 'page' && !page.narrow) &&
      !(a.id === 'visibility' && !page.mayHide) &&
      !(a.id === 'moveToTop' && page.topLevel) &&
      !(a.id === 'saveAsTemplate' && page.inDatabase) &&
      !(a.id === 'moveToWorkspace' && !page.elsewhere) &&
      !(a.id === 'comments' && (page.collection || !page.comments)) &&
      !((a.id === 'fullWidth' || a.id === 'versionHistory') && page.collection) &&
      !(a.group === 'add' && page.collection),
  );
  return GROUPS.map((g) => fits.filter((a) => a.group === g)).filter((s) => s.length > 0);
}
