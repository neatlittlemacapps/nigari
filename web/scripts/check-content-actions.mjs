// Each kind of content lists its actions once, and its menus are built from
// that list (the Content actions row in .specify/memory/surfaces.md; spec 015
// research R11, R12; docs/decisions.md 2026-11-13).
//
//   node scripts/check-content-actions.mjs
//
// Why this exists: the code graph shows where menus are, not what belongs in
// them, and the same content had come to offer different actions in
// different places (a page's ⋯ and its sidebar row share 2 of their 12 and 11
// functions). Properties are the first kind with a list
// (src/actions/propertyActions.ts). This fails when:
//
//   1. an action neither applies to a place nor says why it is left out
//      there (or does both);
//   2. a group holds more than 3 related actions and is not a submenu, or a
//      submenu is not a choice among values or such a group;
//   3. the renderer (PropertyActionItems.tsx) does not draw an action of the
//      list with its function written as a literal (a choice is drawn by the
//      one file named for it in CHOICE_FILES, passed in by its place);
//   4. a menu of the content (RowProperties.tsx, TableColumnHead.tsx) has
//      items of its own instead of the renderer's, or does not use it for
//      its place.
//
// Rows (src/actions/rowActions.ts, spec 022) are held to all four with their
// own places, table and boardCard; a choice there is a submenu item inside
// its group (Open › Open in ›), as research R6 lays the menu out. Their
// renderer is RowActionItems.tsx; the board draws its columns (Move to)
// itself, as values whose reason names the function. The table's menu is
// <RowMenu place="table"> in CollectionView.tsx, the card's
// <RowMenuItems place="boardCard"> in BoardView.tsx, which has no menu
// items of its own.
//
// A page's actions are listed in the new frontend (web-next/src/actions/page.ts,
// spec 037): nothing web/'s two page menus offer may be missing there without
// a reason. That its own menus draw the list is check-editor.mjs's.
//
// A self-test runs first on lists that must fail: a check that finds nothing
// because it broke is worse than no check.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const web = join(here, '..');
const src = join(web, 'src');
const tmp = mkdtempSync(join(tmpdir(), 'nigari-contentactions-'));
const bundle = join(tmp, 'propertyActions.mjs');
const reasonsBundle = join(tmp, 'propertyActionReasons.mjs');
const rowBundle = join(tmp, 'rowActions.mjs');
const rowReasonsBundle = join(tmp, 'rowActionReasons.mjs');
const groupBundle = join(tmp, 'groupActions.mjs');
const pageBundle = join(tmp, 'page.mjs');
const ROW_PLACES = ['table', 'boardCard'];

/** Where a row choice is drawn when not by the renderer. */
const ROW_CHOICE_FILES = { moveToColumn: 'components/BoardView.tsx' };
const ROW_MENUS = { table: ['components/CollectionView.tsx', 'RowMenu'], boardCard: ['components/BoardView.tsx', 'RowMenuItems'] };
const stripComments = (text) => text.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');

/** Rules 3 and 4 for the row list; `read` gives a file under src. */
function rowRenderFailures(actions, read) {
  const fails = [];
  const renderer = read('components/RowActionItems.tsx');
  for (const a of actions) {
    if (!renderer.includes(`case '${a.id}'`)) fails.push(`RowActionItems.tsx: no case for ${a.id}`);
    const elsewhere = ROW_CHOICE_FILES[a.id];
    if (elsewhere) {
      if (!new RegExp(`<MenuValues[^>]*function, ${a.fn}\\b`).test(read(elsewhere))) fails.push(`${elsewhere}: ${a.id} is not drawn as values of ${a.fn}`);
    } else if (!renderer.includes(`fn="${a.fn}"`)) fails.push(`RowActionItems.tsx: ${a.id} is not drawn with fn="${a.fn}"`);
  }
  if (!/<RowActionItems[^>]*place=\{place\}/.test(stripComments(read('components/RowMenu.tsx')))) fails.push('RowMenu.tsx: its items are not drawn by <RowActionItems place={place}>');
  for (const [place, [file, part]] of Object.entries(ROW_MENUS)) {
    if (!new RegExp(`<${part}[^>]*place="${place}"`).test(stripComments(read(file)))) fails.push(`${file}: the ${place} row menu is not <${part} place="${place}">`);
  }
  const board = stripComments(read('components/BoardView.tsx'));
  for (const part of ['MenuItem', 'MenuSubmenu', 'MenuCheckboxItem', 'MenuRadioItem']) {
    if (new RegExp(`<${part}[\\s>]`).test(board)) fails.push(`BoardView.tsx: a <${part}> of its own; add the action to rowActions.ts instead`);
  }
  return fails;
}

/** All four rules for a grouped table's groups (src/actions/groupActions.ts,
 *  spec 024): one place, the header, so nothing is left out anywhere. Its
 *  renderer is GroupActionItems.tsx; the header's menu is
 *  <GroupActionItems place="groupHeader"> in RowGroupHeader.tsx, with no items
 *  of its own. */
function groupFailures(actions, sectionsOf, SUBMENU_ABOVE, read) {
  const fails = [];
  const fns = new Map();
  for (const a of actions) {
    if (!a.places.includes('groupHeader')) fails.push(`groups: ${a.id} is in no place`);
    if (fns.has(a.fn)) fails.push(`groups: ${a.id} and ${fns.get(a.fn)} share the function ${a.fn}`);
    fns.set(a.fn, a.id);
  }
  for (const sec of sectionsOf('groupHeader', actions)) {
    if (sec.actions.length > SUBMENU_ABOVE && !sec.submenu) fails.push(`groups: group "${sec.group}" has ${sec.actions.length} actions on the first level`);
  }
  const renderer = read('components/GroupActionItems.tsx');
  for (const a of actions) {
    if (!renderer.includes(`case '${a.id}'`)) fails.push(`GroupActionItems.tsx: no case for ${a.id}`);
    if (!renderer.includes(`fn="${a.fn}"`)) fails.push(`GroupActionItems.tsx: ${a.id} is not drawn with fn="${a.fn}"`);
  }
  const header = stripComments(read('components/RowGroupHeader.tsx'));
  if (!/<GroupActionItems[^>]*place="groupHeader"/.test(header)) fails.push('RowGroupHeader.tsx: its menu is not drawn by <GroupActionItems place="groupHeader">');
  for (const part of ['MenuItem', 'MenuSubmenu', 'MenuCheckboxItem', 'MenuRadioItem']) {
    if (new RegExp(`<${part}[\\s>]`).test(header)) fails.push(`RowGroupHeader.tsx: a <${part}> of its own; add the action to groupActions.ts instead`);
  }
  return fails;
}

/** Rules 1 and 2 for the row list. */
function rowListFailures(actions, sectionsOf, SUBMENU_ABOVE, reasons) {
  const fails = [];
  for (const a of actions) {
    for (const place of ROW_PLACES) {
      const applies = a.places.includes(place);
      const reason = (reasons[a.id]?.[place] ?? '').trim();
      if (!applies && !reason) fails.push(`rows: ${a.id} not in ${place} and no reason in rowActionReasons.ts`);
      if (applies && reason) fails.push(`rows: ${a.id} in ${place} and also left out there`);
    }
  }
  for (const place of ROW_PLACES) {
    for (const s of sectionsOf(place, actions)) {
      if (s.actions.length > SUBMENU_ABOVE && !s.submenu) fails.push(`rows ${place}: group "${s.group}" has ${s.actions.length} actions on the first level`);
    }
  }
  const fns = new Map();
  for (const a of actions) {
    if (fns.has(a.fn)) fails.push(`rows: ${a.id} and ${fns.get(a.fn)} share the function ${a.fn}`);
    fns.set(a.fn, a.id);
  }
  return fails;
}

/** A page's actions in web-next/ (spec 037, T014): each function of web/'s two
 *  page menus, and the action of web-next/src/actions/page.ts that does it,
 *  there or on its list of what waits for a later slice. Goes with web/ at the
 *  switch (#1213). */
const PAGE_MENUS = [
  ['components/Editor.tsx', "label={t('More actions')}"],
  ['components/SidebarMenus.tsx', "label={t('Page actions')}"],
];
const PAGE_FNS = {
  openInNewTab: 'openInNewTab',
  favorite: 'favourite',
  duplicate: 'duplicate',
  newCollection: 'newDatabaseInside',
  moveToTopLevel: 'moveToTop',
  moveTo: 'moveToWorkspace',
  showFiles: 'filesInSubtree',
  saveAsTemplate: 'saveAsTemplate',
  exportMarkdown: 'exportMarkdown',
  moveToTrash: 'trash',
  description: 'description',
  toComments: 'comments',
  // The bar's Comments button, which web/ moves into the menu on a phone;
  // web-next/ keeps the button there, and the menu's own way to them.
  commentsPanel: 'comments',
  versionHistory: 'versionHistory',
  visibility: 'visibility',
  shareToWeb: 'shareToWeb',
  importFile: 'importFile',
  fullWidth: 'fullWidth',
  exportHtml: 'exportHtml',
  print: 'print',
};

/** The functions a menu of web/ draws: from its label to the </Menu> that
 *  closes it. */
function menuFns(text, label) {
  const from = text.indexOf(label);
  const to = text.indexOf('</Menu>', from);
  if (from < 0 || to < 0) return [];
  return [...text.slice(from, to).matchAll(/<Menu(?:Item|CheckboxItem|RadioItem|Submenu|Values)\s[^>]*?\bfn="(\w+)"/g)].map((m) => m[1]);
}

/** Nothing web/'s page menus offer is missing from web-next/ unsaid. */
function pageFailures(actions, leftOut, read) {
  const fails = [];
  const known = new Set([...actions, ...leftOut].map((a) => a.id));
  for (const [file, label] of PAGE_MENUS) {
    const fns = menuFns(stripComments(read(file)), label);
    if (fns.length < 8) fails.push(`pages: ${file}: only ${fns.length} actions found in the menu ${label}; the check reads it wrong`);
    for (const fn of fns) {
      if (!PAGE_FNS[fn]) fails.push(`pages: ${file} offers ${fn}, which PAGE_FNS here does not name`);
      else if (!known.has(PAGE_FNS[fn])) fails.push(`pages: ${file} offers ${fn}; ${PAGE_FNS[fn]} is neither in PAGE_ACTIONS nor in PAGE_LEFT_OUT (web-next/src/actions/page.ts)`);
    }
  }
  return fails;
}

const PLACES = ['rowPage', 'view'];
const MENUS = { rowPage: 'components/RowProperties.tsx', view: 'components/TableColumnHead.tsx' };
// A choice only one place has is drawn by a file of its own, which that place
// passes to the renderer; it must still name its function as a literal.
const CHOICE_FILES = { rowPageVisibility: 'components/RowPageVisibilityMenu.tsx' };

/** Rules 1 and 2 on a list; answers the failures. */
function listFailures(actions, menuSections, SUBMENU_ABOVE, reasons) {
  const fails = [];
  for (const a of actions) {
    for (const place of PLACES) {
      const applies = a.places.includes(place);
      const reason = (reasons[a.id]?.[place] ?? '').trim();
      if (!applies && !reason) fails.push(`${a.id}: not in ${place} and no reason in propertyActionReasons.ts`);
      if (applies && reason) fails.push(`${a.id}: in ${place} and also left out there`);
    }
  }
  for (const place of PLACES) {
    for (const s of menuSections(place, actions)) {
      const choice = s.actions.some((a) => a.choice);
      if (s.actions.length > SUBMENU_ABOVE && !s.submenu) fails.push(`${place}: group "${s.group}" has ${s.actions.length} actions on the first level`);
      if (s.submenu && !choice && s.actions.length <= SUBMENU_ABOVE) fails.push(`${place}: group "${s.group}" is a submenu with only ${s.actions.length} actions`);
      // The renderer draws a choice as its own submenu; a larger group would
      // need one it does not have yet: say so rather than draw it flat.
      if (s.submenu && !choice) fails.push(`${place}: group "${s.group}" needs a submenu PropertyActionItems does not draw yet`);
      if (choice && s.actions.length > 1) fails.push(`${place}: a choice shares group "${s.group}" with other actions`);
    }
  }
  return fails;
}

try {
  try {
    execFileSync(
      join(web, 'node_modules/esbuild/bin/esbuild'),
      [join(src, 'actions/propertyActions.ts'), '--bundle', '--format=esm', '--outfile=' + bundle],
      { stdio: ['ignore', 'ignore', 'pipe'] },
    );
    execFileSync(
      join(web, 'node_modules/esbuild/bin/esbuild'),
      [join(src, 'actions/propertyActionReasons.ts'), '--bundle', '--format=esm', '--outfile=' + reasonsBundle],
      { stdio: ['ignore', 'ignore', 'pipe'] },
    );
    execFileSync(
      join(web, 'node_modules/esbuild/bin/esbuild'),
      [join(src, 'actions/rowActions.ts'), '--bundle', '--format=esm', '--outfile=' + rowBundle],
      { stdio: ['ignore', 'ignore', 'pipe'] },
    );
    execFileSync(
      join(web, 'node_modules/esbuild/bin/esbuild'),
      [join(src, 'actions/rowActionReasons.ts'), '--bundle', '--format=esm', '--outfile=' + rowReasonsBundle],
      { stdio: ['ignore', 'ignore', 'pipe'] },
    );
    execFileSync(
      join(web, 'node_modules/esbuild/bin/esbuild'),
      [join(src, 'actions/groupActions.ts'), '--bundle', '--format=esm', '--outfile=' + groupBundle],
      { stdio: ['ignore', 'ignore', 'pipe'] },
    );
    execFileSync(
      join(web, 'node_modules/esbuild/bin/esbuild'),
      [join(web, '../web-next/src/actions/page.ts'), '--bundle', '--format=esm', '--outfile=' + pageBundle],
      { stdio: ['ignore', 'ignore', 'pipe'] },
    );
  } catch (e) {
    console.error(String(e.stderr ?? e));
    process.exit(1);
  }
  const rows = await import(rowBundle);
  const groups = await import(groupBundle);
  const { ROW_LEFT_OUT } = await import(rowReasonsBundle);
  const { PROPERTY_ACTIONS, menuSections, SUBMENU_ABOVE } = await import(bundle);
  const { PROPERTY_LEFT_OUT } = await import(reasonsBundle);

  // ---- self-test: each of these must fail ----
  const ok = (id, group, places = ['rowPage', 'view'], extra = {}) => ({ id, fn: id, group, places, ...extra });
  const selfTests = [
    ['no reason', [ok('a', 'g', ['rowPage'])], {}],
    ['both', [ok('a', 'g', ['rowPage', 'view'])], { a: { view: 'why' } }],
    ['four on one level', [ok('a', 'g'), ok('b', 'g'), ok('c', 'g'), ok('d', 'g')], {}],
    ['a choice with company', [ok('a', 'g', undefined, { choice: true }), ok('b', 'g')], {}],
  ];
  for (const [name, list, reasons] of selfTests) {
    if (listFailures(list, menuSections, SUBMENU_ABOVE, reasons).length === 0) {
      console.error(`  ✗ self-test "${name}" passed; the check is broken`);
      process.exit(1);
    }
  }
  const rowOk = (id, group, places = ['table', 'boardCard']) => ({ id, fn: id, group, places });
  const rowSelfTests = [
    ['row: no reason', [rowOk('a', 'g', ['table'])], {}],
    ['row: both', [rowOk('a', 'g')], { a: { table: 'why' } }],
    ['row: one function twice', [rowOk('a', 'g'), { ...rowOk('b', 'h'), fn: 'a' }], {}],
  ];
  for (const [name, list, reasons] of rowSelfTests) {
    if (rowListFailures(list, rows.rowMenuSections, rows.SUBMENU_ABOVE, reasons).length === 0) {
      console.error(`  ✗ self-test "${name}" passed; the check is broken`);
      process.exit(1);
    }
  }
  // Rules 3 and 4 for rows, on the real files with one thing broken each.
  const real = (f) => readFileSync(join(src, f), 'utf8');
  const broken = [
    ['a row action the renderer forgot', (f) => (f.endsWith('RowActionItems.tsx') ? real(f).replace("case 'copyLink':", "case 'gone':") : real(f))],
    ['a row action drawn with another fn', (f) => (f.endsWith('RowActionItems.tsx') ? real(f).replace('fn="duplicate"', 'fn="copy"') : real(f))],
    ['a card menu with an item of its own', (f) => (f.endsWith('BoardView.tsx') ? real(f) + '\n<MenuItem fn="x">x</MenuItem>' : real(f))],
    ['a table without the row menu', (f) => (f.endsWith('CollectionView.tsx') ? real(f).replace('<RowMenu', '<Other') : real(f))],
  ];
  for (const [name, read] of broken) {
    if (rowRenderFailures(rows.ROW_ACTIONS, read).length === 0) {
      console.error(`  ✗ self-test "${name}" passed; the check is broken`);
      process.exit(1);
    }
  }
  // A page's actions: one missing, one new in web/, a menu that is not found.
  const { PAGE_ACTIONS, PAGE_LEFT_OUT } = await import(pageBundle);
  const without = (list, id) => list.filter((a) => a.id !== id);
  const pageBroken = [
    ['an action gone from the page list', without(PAGE_ACTIONS, 'moveToWorkspace'), PAGE_LEFT_OUT, real],
    ['an action left out unsaid', PAGE_ACTIONS, without(PAGE_LEFT_OUT, 'print'), real],
    ['a new action in web/', PAGE_ACTIONS, PAGE_LEFT_OUT, (f) => real(f).replace('fn="duplicate"', 'fn="somethingNew"')],
    ['a menu by another name', PAGE_ACTIONS, PAGE_LEFT_OUT, (f) => real(f).replace("label={t('Page actions')}", "label={t('Other')}")],
  ];
  for (const [name, actions, leftOut, read] of pageBroken) {
    if (pageFailures(actions, leftOut, read).length === 0) {
      console.error(`  ✗ self-test "${name}" passed; the check is broken`);
      process.exit(1);
    }
  }
  // The group list, on the real files with one thing broken each.
  const groupBroken = [
    ['a group action the renderer forgot', (f) => (f.endsWith('GroupActionItems.tsx') ? real(f).replace("case 'expandAll':", "case 'gone':") : real(f))],
    ['a header menu with an item of its own', (f) => (f.endsWith('RowGroupHeader.tsx') ? real(f) + '\n<MenuItem fn="x">x</MenuItem>' : real(f))],
    ['a header without the renderer', (f) => (f.endsWith('RowGroupHeader.tsx') ? real(f).replace('<GroupActionItems', '<Other') : real(f))],
  ];
  for (const [name, read] of groupBroken) {
    if (groupFailures(groups.GROUP_ACTIONS, groups.groupMenuSections, groups.SUBMENU_ABOVE, read).length === 0) {
      console.error(`  ✗ self-test "${name}" passed; the check is broken`);
      process.exit(1);
    }
  }
  if (groupFailures([{ id: 'a', fn: 'x', group: 'g', places: ['groupHeader'] }, { id: 'b', fn: 'x', group: 'h', places: ['groupHeader'] }], groups.groupMenuSections, 3, real).length === 0) {
    console.error('  ✗ self-test "group: one function twice" passed; the check is broken');
    process.exit(1);
  }
  if (SUBMENU_ABOVE !== 3 || rows.SUBMENU_ABOVE !== 3 || groups.SUBMENU_ABOVE !== 3) {
    console.error(`  ✗ SUBMENU_ABOVE is ${SUBMENU_ABOVE}; the owner's rule is "beyond 3" (docs/decisions.md 2026-11-13)`);
    process.exit(1);
  }

  const failures = listFailures(PROPERTY_ACTIONS, menuSections, SUBMENU_ABOVE, PROPERTY_LEFT_OUT);
  for (const id of Object.keys(PROPERTY_LEFT_OUT)) {
    if (!PROPERTY_ACTIONS.some((a) => a.id === id)) failures.push(`propertyActionReasons.ts: ${id} is not an action`);
  }

  failures.push(...rowListFailures(rows.ROW_ACTIONS, rows.rowMenuSections, rows.SUBMENU_ABOVE, ROW_LEFT_OUT));
  for (const id of Object.keys(ROW_LEFT_OUT)) {
    if (!rows.ROW_ACTIONS.some((a) => a.id === id)) failures.push(`rowActionReasons.ts: ${id} is not an action`);
  }

  // ---- rule 3: the renderer draws every action ----
  const renderer = readFileSync(join(src, 'components/PropertyActionItems.tsx'), 'utf8');
  for (const a of PROPERTY_ACTIONS) {
    if (!renderer.includes(`case '${a.id}'`)) failures.push(`PropertyActionItems.tsx: no case for ${a.id}`);
    const drawnIn = a.choice ? CHOICE_FILES[a.id] : 'components/PropertyActionItems.tsx';
    if (!drawnIn) failures.push(`${a.id} is a choice with no file in CHOICE_FILES`);
    else if (!new RegExp(`fn="${a.fn}"`).test(readFileSync(join(src, drawnIn), 'utf8'))) failures.push(`${drawnIn}: ${a.id} is not drawn with fn="${a.fn}"`);
  }

  // ---- rule 4: the menus use the renderer, and only it ----
  for (const [place, file] of Object.entries(MENUS)) {
    const text = readFileSync(join(src, file), 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    if (!new RegExp(`<PropertyActionItems[^>]*place="${place}"`).test(text)) failures.push(`${file}: its menu is not drawn by <PropertyActionItems place="${place}">`);
    for (const part of ['MenuItem', 'MenuSubmenu', 'MenuCheckboxItem', 'MenuRadioItem']) {
      if (new RegExp(`<${part}[\\s>]`).test(text)) failures.push(`${file}: a <${part}> of its own; add the action to propertyActions.ts instead`);
    }
  }

  // ---- rules 3 and 4 for rows ----
  failures.push(...rowRenderFailures(rows.ROW_ACTIONS, (f) => readFileSync(join(src, f), 'utf8')));

  // ---- the groups of a grouped table ----
  failures.push(...groupFailures(groups.GROUP_ACTIONS, groups.groupMenuSections, groups.SUBMENU_ABOVE, (f) => readFileSync(join(src, f), 'utf8')));

  // ---- a page's actions in web-next/ ----
  failures.push(...pageFailures(PAGE_ACTIONS, PAGE_LEFT_OUT, real));

  if (failures.length) {
    for (const f of failures) console.error(`  ✗ ${f}`);
    console.error(`\n  FAILED — a menu does not follow its content's action list (src/actions/; web-next/src/actions/page.ts for a page).`);
    process.exit(1);
  }
  const shape = PLACES.map((p) => `${p} ${menuSections(p).map((s) => (s.submenu ? `[${s.actions.length}▸]` : s.actions.length)).join('|')}`).join(', ');
  const rowShape = ROW_PLACES.map((p) => `${p} ${rows.rowMenuSections(p).map((s) => (s.submenu ? `[${s.actions.length}▸]` : s.actions.length)).join('|')}`).join(', ');
  console.log(`  content actions: properties ${PROPERTY_ACTIONS.length} actions; ${shape}; rows ${rows.ROW_ACTIONS.length} actions; ${rowShape}; groups ${groups.GROUP_ACTIONS.length} actions; pages (web-next) ${PAGE_ACTIONS.length} actions, ${PAGE_LEFT_OUT.length} left for later`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
