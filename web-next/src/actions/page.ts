import type { MenuFunction } from '../editor/menuIcons';

// Everything a person can do to a page from the sidebar, listed once (spec
// 034, T022, plan R5; the Content actions row in .specify/memory/surfaces.md,
// as actions/block.ts does for a block). The row's ⋯ and a right-click on the
// row open the same menu, drawn from this list, so the two cannot drift.
//
// The order is the spec's: put it somewhere or keep it at hand, change it,
// then set apart at the end the one that takes it away. Three groups of at
// most three, so none needs a submenu (Content actions).
//
// Left out for now, each with its reason (PAGE_LEFT_OUT, held by
// check-editor.mjs), rather than shown and dead.

export type PageAction = {
  id: 'addInside' | 'favourite' | 'openInNewTab' | 'rename' | 'duplicate' | 'moveToTop' | 'trash';
  fn: MenuFunction;
  group: 'keep' | 'change' | 'danger';
  /** Changes the page or its place: not for a page the person may only read
   *  (FR-006). A favourite is the person's own, and so is a tab. */
  changes?: true;
};

export const PAGE_ACTIONS: readonly PageAction[] = [
  // The keyboard's way to what the row's + does (ui/Tree.tsx).
  { id: 'addInside', fn: 'addInside', group: 'keep', changes: true },
  { id: 'favourite', fn: 'favourite', group: 'keep' },
  { id: 'openInNewTab', fn: 'openInNewTab', group: 'keep' },
  { id: 'rename', fn: 'edit', group: 'change', changes: true },
  { id: 'duplicate', fn: 'duplicate', group: 'change', changes: true },
  { id: 'moveToTop', fn: 'moveToTop', group: 'change', changes: true },
  { id: 'trash', fn: 'delete', group: 'danger', changes: true },
];

/** What web/'s page menu has that this one leaves for a later group of
 *  #1211, and why. An entry without a reason fails check-editor.mjs. */
export const PAGE_LEFT_OUT: readonly { id: string; reason: string }[] = [
  { id: 'exportMarkdown', reason: 'Page extras (group 4), with the page’s own ⋯ menu that offers it too.' },
  { id: 'moveToWorkspace', reason: 'Settings and admin (group 5), with the workspace screens that name where a page may go.' },
  { id: 'saveAsTemplate', reason: 'Page extras (group 4), with the database screens (group 2) its templates open in.' },
  { id: 'newCollectionInside', reason: 'Databases core (group 2): a database opens on a screen not built yet.' },
  { id: 'filesInSubtree', reason: 'Page extras (group 4), with the files view.' },
];

export type PageMenuFor = {
  /** The person may change it: their role in its workspace is not viewer. */
  canWrite: boolean;
  /** At the top of its workspace already: nowhere higher to move it. */
  topLevel: boolean;
  /** A database: its rows are made in it, not as pages inside it here. */
  collection: boolean;
};

/** The menu for one page, in groups: a separator goes between groups, and a
 *  group with nothing in it is dropped. */
export function pageMenuSections(page: PageMenuFor): PageAction[][] {
  const fits = PAGE_ACTIONS.filter(
    (a) =>
      (page.canWrite || !a.changes) &&
      !(a.id === 'moveToTop' && page.topLevel) &&
      !(a.id === 'addInside' && page.collection),
  );
  const groups: PageAction['group'][] = ['keep', 'change', 'danger'];
  return groups.map((g) => fits.filter((a) => a.group === g)).filter((s) => s.length > 0);
}
