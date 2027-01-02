// Checks the editor's decisions that need no browser (spec 033, slice 2):
// how a stored body is read (src/editor/body.ts) and when the slash menu
// opens (src/editor/slash.ts), and which addresses a link may have
// (src/editor/href.ts): a stored `javascript:` link runs when clicked.
//
//   node scripts/check-editor.mjs
//
// Both are quiet when wrong. A body read as empty opens a page with nothing
// in it, and the autosave then stores that over the page; a BlockNote body
// read as the new shape would be edited and refused. And a slash menu that
// opens inside a web address, or stays open after a space, takes the Enter
// meant for the text.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = [];
const check = (name, got, want) => {
  const [g, w] = [JSON.stringify(got), JSON.stringify(want)];
  out.push({ name, got: g, want: w, ok: g === w });
};

const tmp = mkdtempSync(join(tmpdir(), 'nigari-next-editor-'));
async function load(file) {
  const bundle = join(tmp, file.replace(/\W/g, '_') + '.mjs');
  execFileSync(join(root, 'node_modules/esbuild/bin/esbuild'), [join(root, file), '--bundle', '--format=esm', '--outfile=' + bundle], {
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  return import(bundle);
}

try {
  const { readBody, writeBody, isEffectivelyEmpty, mayStore } = await load('src/editor/body.ts');
  const { slashQuery } = await load('src/editor/slash.ts');
  const { linkQuery } = await load('src/editor/linkQuery.ts');
  const { svgSize, svgDataURI } = await load('src/editor/blocks/mermaid.ts');
  const { safeHref, storedHref } = await load('src/editor/href.ts');
  const { keyboardInset } = await load('src/ui/keyboardInset.ts');

  // ---- keyboardInset.ts (#1357): the phone bar is lifted by the keyboard
  check('no keyboard: the bar sits at the bottom', keyboardInset(664, 664, 0), 0);
  check('a keyboard: the bar is lifted by its height', keyboardInset(664, 364, 0), 300);
  check('the page scrolled under the keyboard: still above it', keyboardInset(664, 364, 120), 180);
  check('a visual viewport taller than the layout (zoom out): never below 0', keyboardInset(664, 700, 0), 0);
  check('a fractional zoom moves it by whole pixels', keyboardInset(664, 363.6, 0), 300);

  // ---- body.ts
  const blocks = [{ type: 'p', id: 'a', children: [{ text: 'Hello' }] }];
  check('the new shape is read with its blocks', readBody({ format: 'plate', blocks }), { shape: 'plate', blocks });
  check('BlockNote\'s array is its own shape, never edited', readBody([{ id: 'b', type: 'paragraph', content: [] }]).shape, 'blocknote');
  check('an empty array is an empty page', readBody([]).shape, 'empty');
  check('the new shape with no blocks is an empty page', readBody({ format: 'plate', blocks: [] }).shape, 'empty');
  check('nothing stored is an empty page', readBody(null).shape, 'empty');
  check('another format is not read as the new shape', readBody({ format: 'other', blocks }).shape, 'empty');
  check('what the autosave sends', writeBody(blocks), { format: 'plate', blocks });

  check('one empty paragraph is empty', isEffectivelyEmpty([{ type: 'p', children: [{ text: '' }] }]), true);
  check('no blocks are empty', isEffectivelyEmpty([]), true);
  check('spaces are something, as in web/', isEffectivelyEmpty([{ type: 'p', children: [{ text: '  ' }] }]), false);
  check('two empty paragraphs are something: a page emptied by hand', isEffectivelyEmpty([{ type: 'p', children: [{ text: '' }] }, { type: 'p', children: [{ text: '' }] }]), false);
  check('an empty to-do is something', isEffectivelyEmpty([{ type: 'p', listStyleType: 'todo', children: [{ text: '' }] }]), false);
  check('text is not empty', isEffectivelyEmpty(blocks), false);
  check('text deep in a block is not empty', isEffectivelyEmpty([{ type: 'table', children: [{ type: 'tr', children: [{ type: 'td', children: [{ type: 'p', children: [{ text: 'x' }] }] }] }] }]), false);
  check('a divider is something', isEffectivelyEmpty([{ type: 'hr', children: [{ text: '' }] }]), false);
  check('an image without text is something', isEffectivelyEmpty([{ type: 'img', url: 'https://a.test/x.png', children: [{ text: '' }] }]), false);
  // #1382: a failed seed's empty copy stays off a full page; a page a person
  // emptied after the document showed its content is stored.
  const blank = [{ type: 'p', children: [{ text: '' }] }];
  check('a failed seed never stores its empty copy over content', mayStore(blank, true, false), false);
  check('a page emptied after its content was shown is stored', mayStore(blank, true, true), true);
  check('an empty page that had nothing is stored', mayStore(blank, false, false), true);
  check('content is stored before anything was shown', mayStore(blocks, true, false), true);

  // ---- slash.ts
  check('a slash at the start of a block opens the menu', slashQuery('/'), '');
  check('the letters after it filter', slashQuery('/head'), 'head');
  check('after a space it opens too', slashQuery('Some text /todo'), 'todo');
  check('any language\'s letters', slashQuery('/Überschrift'), 'Überschrift');
  check('a slash inside a word does not open it', slashQuery('and/or'), null);
  check('nor inside a web address', slashQuery('see https://example.org/'), null);
  check('a space after the query closes it', slashQuery('/head '), null);
  check('a second slash closes it', slashQuery('/a/b'), null);
  check('no slash, no menu', slashQuery('plain text'), null);

  // ---- linkQuery.ts (T053): "[[" opens the page-link menu anywhere.
  check('"[[" opens the page-link menu', linkQuery('[['), '');
  check('inside a word too, as in web/', linkQuery('see[[Road'), 'Road');
  check('a title may have spaces', linkQuery('[[Road map 2027'), 'Road map 2027');
  check('"]]" closes it', linkQuery('[[Road]]'), null);
  check('one bracket is not a link', linkQuery('[Road'), null);
  check('a third bracket closes it', linkQuery('[[a[b'), null);

  // ---- blocks/mermaid.ts (T052): a diagram is drawn at its own size.
  check('the size comes from the viewBox', svgSize('<svg viewBox="0 0 320.5 180" xmlns="x">'), { width: 321, height: 180 });
  check('a viewBox with a negative origin', svgSize('<svg viewBox="-8 -8 100 50">'), { width: 100, height: 50 });
  check('no viewBox, no size', svgSize('<svg>'), null);
  check('a zero size is no size', svgSize('<svg viewBox="0 0 0 10">'), null);
  check('the picture is a data address of the markup', svgDataURI('<svg/>'), 'data:image/svg+xml;charset=utf-8,%3Csvg%2F%3E');

  // ---- href.ts
  check('a web page is a link', safeHref(' https://example.org/a '), 'https://example.org/a');
  check('a bare domain gets https', safeHref('example.org'), 'https://example.org');
  check('a path on this instance is a link', safeHref('/p/abc'), '/p/abc');
  check('mail is a link', safeHref('mailto:a@example.org'), 'mailto:a@example.org');
  check('javascript: is refused', safeHref('javascript:alert(1)'), null);
  check('a protocol-relative address is refused', safeHref('//evil.example/x'), null);
  check('a stored javascript: link is drawn without href', storedHref('JavaScript:alert(1)'), undefined);
  check('a stored //host link is drawn without href', storedHref('//evil.example'), undefined);
  check('a stored web link is drawn', storedHref('https://example.org'), 'https://example.org');
  check('a stored non-string is drawn without href', storedHref(42), undefined);

  // Slice 3, the callout (T046): web/'s callouts keep their colour, a picked
  // "no colour" holds, and an icon reference is read as the page icon's.
  const { calloutTone, calloutSymbol, NO_TONE } = await load('src/editor/callout.ts');
  const { parseSymbol, iconRef } = await load('src/ui/symbol.ts');
  check("web/'s warning callout is yellow", calloutTone({ emoji: '⚠️' }), 'yellow');
  check('a picked tone wins over the emoji', calloutTone({ emoji: '⚠️', tone: 'blue' }), 'blue');
  check('a picked "no colour" holds over the emoji', calloutTone({ emoji: '⚠️', tone: NO_TONE }), undefined);
  check('an unknown tone falls back to the emoji', calloutTone({ emoji: '✅', tone: 'chartreuse' }), 'green');
  check("a callout with no emoji field shows web/'s bulb", calloutSymbol({}), '💡');
  check('a removed symbol shows none', calloutSymbol({ emoji: '' }), '');
  check('an icon with a hue', parseSymbol('lucide:Rocket:purple'), { kind: 'icon', name: 'Rocket', hue: 'purple' });
  check("a page icon's hex is drawn in the text colour", parseSymbol('lucide:Rocket:#e03131'), { kind: 'icon', name: 'Rocket' });
  check('an emoji', parseSymbol('🔥'), { kind: 'emoji', emoji: '🔥' });
  check('nothing', parseSymbol(''), { kind: 'none' });
  check('an uploaded page icon is a picture, not text to show', parseSymbol('/files/a.png'), { kind: 'picture', src: '/files/a.png' });
  check('a Material icon, with its hue', parseSymbol('mdi:Rocket:purple'), { kind: 'material', name: 'Rocket', hue: 'purple' });
  check('a Material icon is written as web/ writes it', iconRef('Rocket', 'purple', 'mdi'), 'mdi:Rocket:purple');
  // The arrow keys in a grid of choices (IconPicker, CoverPicker): six to a row.
  const { rowStep } = await load('src/ui/rowStep.ts');
  check('down a row', rowStep('ArrowDown', 1, 22, 6), 7);
  check('up from the first row stays', rowStep('ArrowUp', 3, 22, 6), 0);
  check('past the last row stops at the last choice', rowStep('ArrowDown', 20, 22, 6), 21);
  check('another key is not a step', rowStep('a', 3, 22, 6), null);
  // The table of contents (T047): every heading, nested ones too, in order.
  const { tocEntries } = await load('src/editor/blocks/toc.ts');
  check('headings in order, nested ones included', tocEntries([
    { type: 'h1', id: 'a', children: [{ text: 'Goals' }] },
    { type: 'toggle', id: 't', children: [{ text: 'x' }] },
    { type: 'column_group', id: 'g', children: [{ type: 'column', children: [{ type: 'h3', id: 'c', children: [{ text: 'In a ' }, { text: 'column', bold: true }] }] }] },
    { type: 'h2', id: 'b', children: [{ text: '  Ship  ' }] },
  ]), [{ id: 'a', level: 1, text: 'Goals' }, { id: 'c', level: 3, text: 'In a column' }, { id: 'b', level: 2, text: 'Ship' }]);
  check('a heading without an id is left out (nothing to scroll to)', tocEntries([{ type: 'h1', children: [{ text: 'x' }] }]), []);
  check('an icon reference is written with its hue', iconRef('Info', 'blue'), 'lucide:Info:blue');
  check('and without one', iconRef('Info'), 'lucide:Info');

  // ---- repairIds.ts (#1364): a shared document with ids one block down.
  const { idRepairs } = await load('src/editor/repairIds.ts');
  const p = (id, extra = {}) => ({ type: 'p', id, ...extra, children: [{ text: id }] });
  let n = 0;
  const fresh = () => `new${++n}`;
  check('a sound document is left alone', idRepairs([p('a'), p('b')], [p('a'), p('b')], fresh), []);
  check('the stored ids come back when the body lines up', idRepairs([p('a'), p('a'), p('b', { _id: 'b' })], [p('a'), p('b'), p('c')], fresh), [
    { path: [1], id: 'b', dropMark: false },
    { path: [2], id: 'c', dropMark: true },
  ]);
  n = 0;
  check('a body that no longer lines up: the repeat gets a new id', idRepairs([p('a'), p('a'), p('b')], [p('a'), p('b')], fresh), [{ path: [1], id: 'new1', dropMark: false }]);
  n = 0;
  check('a body with the repeat in it too is not trusted', idRepairs([p('a'), p('a')], [p('a'), p('a')], fresh), [{ path: [1], id: 'new1', dropMark: false }]);
  check('the mark alone goes, the id stays', idRepairs([p('a', { _id: 'a' })], null, fresh), [{ path: [0], dropMark: true }]);
  n = 0;
  const nested = { type: 'column_group', id: 'g', children: [{ type: 'column', id: 'c1', children: [p('x'), p('x')] }] };
  check('a repeat inside a column is found too', idRepairs([nested], null, fresh), [{ path: [0, 0, 1], id: 'new1', dropMark: false }]);
  n = 0;
  check('a nested id a top-level block takes back gets a new one', idRepairs([p('a'), { type: 'toggle', id: 'a', children: [p('b')] }], [p('a'), { type: 'toggle', id: 'b', children: [] }], fresh), [
    { path: [1], id: 'b', dropMark: false },
    { path: [1, 0], id: 'new1', dropMark: false },
  ]);

  // ---- The block's actions (T059): one list, one icon per function.
  // Both menus come from blockMenuSections; an icon drawn twice, or an action
  // without one, would show a person two things that look alike.
  const { BLOCK_ACTIONS, blockMenuSections } = await load('src/actions/block.ts');
  const ids = (sections) => sections.map((s) => s.map((a) => a.id));
  check('one block: four groups, delete last', ids(blockMenuSections(1)), [['turnInto', 'duplicate'], ['copyLink', 'comment'], ['moveUp', 'moveDown'], ['delete']]);
  check('several blocks: no link or comment, and no empty group', ids(blockMenuSections(3)), [['turnInto', 'duplicate'], ['moveUp', 'moveDown'], ['delete']]);
  check('no blocks: no menu', blockMenuSections(0), []);
  check(
    'no group of more than 3 without a submenu (Content actions)',
    [1, 3].flatMap((n) => blockMenuSections(n)).filter((s) => s.length > 3).length,
    0,
  );
  const entry = join(tmp, 'icons-entry.tsx');
  writeFileSync(
    entry,
    `import { renderToStaticMarkup } from ${JSON.stringify(join(root, 'node_modules/react-dom/server.browser.js'))};
import { createElement } from ${JSON.stringify(join(root, 'node_modules/react/index.js'))};
import * as I from ${JSON.stringify(join(root, 'src/editor/icons.tsx'))};
import { MENU_ICONS } from ${JSON.stringify(join(root, 'src/editor/menuIcons.tsx'))};
export const drawn = Object.fromEntries(Object.entries(I).map(([k, C]) => [k, renderToStaticMarkup(createElement(C))]));
export const menu = Object.fromEntries(Object.entries(MENU_ICONS).map(([k, C]) => [k, renderToStaticMarkup(createElement(C))]));`,
  );
  const iconsBundle = join(tmp, 'icons.mjs');
  execFileSync(join(root, 'node_modules/esbuild/bin/esbuild'), [entry, '--bundle', '--format=esm', '--platform=node', '--jsx=automatic', '--outfile=' + iconsBundle], {
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  const { drawn, menu } = await import(iconsBundle);
  const twins = (table) => {
    const seen = new Map();
    const pairs = [];
    for (const [k, svg] of Object.entries(table)) {
      if (seen.has(svg)) pairs.push(`${seen.get(svg)} = ${k}`);
      else seen.set(svg, k);
    }
    return pairs;
  };
  check('no two icons in icons.tsx draw the same', twins(drawn), []);
  check('no two menu functions share an icon', twins(menu), []);
  check('every block action has its icon', BLOCK_ACTIONS.filter((a) => !menu[a.fn]).map((a) => a.id), []);

  // ---- The page's actions (spec 034, R5): the sidebar's row menu and its
  // right-click menu come from one list. Wrong, a reader is offered what the
  // server refuses, or a page at the top is offered a move to the top.
  const { PAGE_ACTIONS, PAGE_LEFT_OUT, pageMenuSections } = await load('src/actions/page.ts');
  check('every page action has its icon', PAGE_ACTIONS.filter((a) => !menu[a.fn]).map((a) => a.id), []);
  check('every page action left out names its reason', PAGE_LEFT_OUT.filter((a) => !a.reason?.trim()).map((a) => a.id), []);
  check('nothing is both in the menu and left out', PAGE_LEFT_OUT.filter((l) => PAGE_ACTIONS.some((a) => a.id === l.id)).map((l) => l.id), []);
  const writer = { place: 'sidebar', canWrite: true, topLevel: false, collection: false };
  check('a page inside another: every action, trash last', ids(pageMenuSections(writer)), [['addInside', 'newDatabaseInside'], ['favourite', 'openInNewTab'], ['rename', 'duplicate', 'saveAsTemplate'],['moveToTop'], ['trash']]);
  check('another workspace to write in: it can go there', ids(pageMenuSections({ ...writer, elsewhere: true })).at(-2), ['moveToTop', 'moveToWorkspace']);
  // Its own menu, the ⋯ in its top bar (spec 037, T009).
  const own = { ...writer, place: 'page', comments: true, mayHide: true };
  check('somebody else’s page: not to be made private (#1693)', ids(pageMenuSections({ ...own, mayHide: false, narrow: true }))[1], ['favourite', 'shareToWeb']);
  check('a page’s own menu: what its top bar does not show', ids(pageMenuSections(own)), [['description', 'comments', 'versionHistory'],['fullWidth'], ['trash']]);
  check('on a phone the bar’s buttons step into it', ids(pageMenuSections({ ...own, narrow: true })), [['description', 'comments', 'versionHistory'],['favourite', 'visibility', 'shareToWeb'], ['fullWidth'], ['trash']]);
  check('a database’s own menu: no comments, no versions, no width', ids(pageMenuSections({ ...own, collection: true })), [['description'], ['trash']]);
  check('a reader’s: nothing that changes the page', ids(pageMenuSections({ ...own, canWrite: false, narrow: true })), [['comments', 'versionHistory'], ['favourite', 'shareToWeb']]);
  check('a text that did not load: no comments to go to', ids(pageMenuSections({ ...own, comments: false }))[0], ['description', 'versionHistory']);
  check('every page action stands in a menu', PAGE_ACTIONS.filter((a) => !a.in.length).map((a) => a.id), []);
  check('a page at the top: no move to the top', ids(pageMenuSections({ ...writer, topLevel: true })), [['addInside', 'newDatabaseInside'], ['favourite', 'openInNewTab'], ['rename', 'duplicate', 'saveAsTemplate'], ['trash']]);
  check('a row of a database: no template that would be one more row', ids(pageMenuSections({ ...writer, inDatabase: true }))[2], ['rename', 'duplicate']);
  check('a database: no page or database added inside', ids(pageMenuSections({ ...writer, collection: true }))[0], ['favourite', 'openInNewTab']);
  check('a reader: nothing that changes the page (FR-006)', ids(pageMenuSections({ ...writer, canWrite: false })), [['favourite', 'openInNewTab']]);
  check(
    'no page group of more than 3 without a submenu (Content actions)',
    [{ ...writer, elsewhere: true }, { ...own, narrow: true }].flatMap((p) => pageMenuSections(p)).filter((s) => s.length > 3).length,
    0,
  );

  // ---- A template's actions (spec 037, T027).
  const { TEMPLATE_ACTIONS } = await load('src/actions/template.ts');
  check('every template action has its icon', TEMPLATE_ACTIONS.filter((a) => !menu[a.fn]).map((a) => a.id), []);
  check('a template’s menu: trash last, and apart', TEMPLATE_ACTIONS.map((a) => [a.id, a.group]), [['editTemplate', 'change'], ['removeTemplateFlag', 'change'], ['trash', 'danger']]);

  // ---- A database row's actions (spec 035, T016): the same rules.
  const { DRAWN_KINDS, VIEW_ACTIONS, VIEW_ELSEWHERE, drawnKinds, viewMenu } = await load('src/actions/view.ts');
  const { ROW_ACTIONS, ROW_LEFT_OUT, rowMenu } = await load('src/actions/row.ts');
  check('every row action has its icon', ROW_ACTIONS.filter((a) => !menu[a.fn]).map((a) => a.id), []);
  check('every row action left out names its reason', ROW_LEFT_OUT.filter((a) => !a.reason?.trim()).map((a) => a.id), []);
  check('no row action is both in the menu and left out', ROW_LEFT_OUT.filter((l) => ROW_ACTIONS.some((a) => a.id === l.id)).map((l) => l.id), []);
  // ---- A group's actions (spec 035, T032), web/'s own list beside it.
  const { COLUMN_ACTIONS, GROUP_ACTIONS, groupMenu } = await load('src/actions/group.ts');
  check('every group and column action has its icon', [...GROUP_ACTIONS, ...COLUMN_ACTIONS].filter((a) => !menu[a.fn]).map((a) => a.id), []);
  check('a group’s menu has what the current frontend’s has', GROUP_ACTIONS.map((a) => a.id).sort(), (await load('../web/src/actions/groupActions.ts')).GROUP_ACTIONS.map((a) => a.id).sort());
  check('views locked: a group is not hidden, folding still works', groupMenu(false).flat().map((a) => a.id), ['collapseAll', 'expandAll']);
  const theirRow = (await load('../web/src/actions/rowActions.ts')).ROW_ACTIONS.map((a) => a.id);
  check('every row action of the current frontend is here or left out', theirRow.filter((id) => ![...ROW_ACTIONS, ...ROW_LEFT_OUT].some((a) => a.id === id)), []);
  check('a reader of a row: nothing that changes it', ids(rowMenu(false, true)), [['open', 'openIn'], ['favorite', 'copyLink'], ['share', 'history']]);
  check('no sub-item offered where none are drawn', rowMenu(true, false).flat().filter((a) => a.tree).length, 0);
  check('a card’s menu: to another column or lane, and no place to choose', ids(rowMenu(true, false, 'board')), [['open', 'openIn'], ['rename', 'comment'], ['moveToColumn', 'moveToLane'], ['favorite', 'copyLink', 'duplicate'], ['share', 'history'], ['moveToTrash']]);
  check('a reader of a card: nothing that changes it', ids(rowMenu(false, false, 'board')), [['open', 'openIn'], ['favorite', 'copyLink'], ['share', 'history']]);
  check('no row group of more than 3 without a submenu (Content actions)', DRAWN_KINDS.flatMap((kind) => rowMenu(true, true, kind)).filter((s) => s.length > 3).length, 0);

  check('a list’s menu: a table’s, without sub-items', ids(rowMenu(true, false, 'list')), ids(rowMenu(true, false, 'table')));
  check('a gallery’s menu: its options, and no place to choose', ids(rowMenu(true, false, 'gallery')), [['open', 'openIn'], ['rename', 'editProperty', 'comment'], ['favorite', 'copyLink', 'duplicate'], ['share', 'history'], ['moveToTrash']]);

  check('a calendar’s menu: to another date, and no other place', ids(rowMenu(true, false, 'calendar')), [['open', 'openIn'], ['rename', 'comment'], ['moveToDate'], ['favorite', 'copyLink', 'duplicate'], ['share', 'history'], ['moveToTrash']]);
  check('a reader of a calendar: nothing that changes it', ids(rowMenu(false, false, 'calendar')), [['open', 'openIn'], ['favorite', 'copyLink'], ['share', 'history']]);
  check('a timeline’s menu: its bar to another date, and each end of it', ids(rowMenu(true, false, 'timeline')), [['open', 'openIn'], ['rename', 'comment'], ['moveToDate', 'changeEnds'], ['favorite', 'copyLink', 'duplicate'], ['share', 'history'], ['moveToTrash']]);
  check('the rows behind a chart’s part: a list’s menu, and no place to choose', ids(rowMenu(true, false, 'chart')), [['open', 'openIn'], ['rename', 'editProperty', 'comment'], ['favorite', 'copyLink', 'duplicate'], ['share', 'history'], ['moveToTrash']]);
  check('a reader of a timeline: nothing that changes it', ids(rowMenu(false, false, 'timeline')), [['open', 'openIn'], ['favorite', 'copyLink'], ['share', 'history']]);

  // ---- A view's actions (spec 035, T045).
  check('which date is a calendar’s to choose', DRAWN_KINDS.filter((kind) => viewMenu(kind).flat().some((a) => a.id === 'dateProperty')), ['calendar']);
  check('a start and an end are a timeline’s', ['startDate', 'endDate'].map((id) => DRAWN_KINDS.filter((kind) => viewMenu(kind).flat().some((a) => a.id === id))), [['timeline'], ['timeline']]);
  check('every view action has its icon', VIEW_ACTIONS.filter((a) => !menu[a.fn]).map((a) => a.id), []);
  check('every view setting that is not in the menu says where it is', VIEW_ELSEWHERE.filter((a) => !a.reason?.trim()).map((a) => a.id), []);
  check('no view setting is both in the menu and elsewhere', VIEW_ELSEWHERE.filter((l) => VIEW_ACTIONS.some((a) => a.id === l.id)).map((l) => l.id), []);
  // Every kind there is, as web/ lists them (spec 036, SC-004): a kind added
  // there and not drawn here fails.
  check('every kind of view is drawn', [...DRAWN_KINDS].sort(), [...(await load('../web/src/viewLayout.ts')).LAYOUT_TYPES].sort());
  check('a document’s own views: every kind but a form, as in web/', drawnKinds(true), DRAWN_KINDS.filter((k) => k !== 'form'));
  check('a form’s menu: nothing about rows, which it does not show', ids(viewMenu('form')), [['rename'], ['layout', 'propertyVisibility'], ['moveLeft', 'moveRight', 'lockViews'], ['remove']]);
  check('a view not drawn yet: its settings are not touched (FR-014)', ids(viewMenu(undefined)), [['rename'], ['moveLeft', 'moveRight', 'lockViews'], ['remove']]);
  check('quick filters are every view’s but a chart’s and a form’s', DRAWN_KINDS.filter((kind) => !viewMenu(kind).flat().some((a) => a.id === 'quickFilters')), ['chart', 'form']);
  check('sub-items are a table’s', DRAWN_KINDS.filter((kind) => viewMenu(kind).flat().some((a) => a.id === 'subItems')), ['table']);
  check('the card image is a gallery’s: the server refuses it on another view', DRAWN_KINDS.filter((kind) => viewMenu(kind).flat().some((a) => a.id === 'cardImage')), ['gallery']);
  check('a document’s own views have no lock', DRAWN_KINDS.flatMap((kind) => viewMenu(kind, true)).flat().some((a) => a.id === 'lockViews'), false);
  check('no view group of more than 3 but the settings, each a submenu', DRAWN_KINDS.flatMap((kind) => viewMenu(kind)).filter((s) => s.length > 3 && !s.every((a) => a.choice)).length, 0);

  // ---- A property's actions (spec 035, T039): web/'s own list beside it, so
  // one added there is offered here or says why not.
  const { PROPERTY_ACTIONS, PROPERTY_LEFT_OUT, propertyMenu } = await load('src/actions/property.ts');
  const theirs = (await load('../web/src/actions/propertyActions.ts')).PROPERTY_ACTIONS.map((a) => a.id);
  const ours = PROPERTY_ACTIONS.map((a) => a.id);
  check('every property action has its icon', PROPERTY_ACTIONS.filter((a) => !menu[a.fn]).map((a) => a.id), []);
  check('every property action left out names its reason', PROPERTY_LEFT_OUT.filter((a) => !a.reason?.trim()).map((a) => a.id), []);
  check('no property action is both in a menu and left out', PROPERTY_LEFT_OUT.filter((l) => ours.includes(l.id)).map((l) => l.id), []);
  check('every property action of the current frontend is here or left out', theirs.filter((id) => !ours.includes(id) && !PROPERTY_LEFT_OUT.some((l) => l.id === id)), []);
  check('no property action left out that the current frontend does not have', PROPERTY_LEFT_OUT.filter((l) => !theirs.includes(l.id)).map((l) => l.id), []);
  const places = ['heading', 'rowPage', 'panel'];
  check('a reader: no property action anywhere', places.map((p) => propertyMenu(p, false, false).length), [0, 0, 0]);
  check('views locked: the property can still be changed, the calculation not', ids(propertyMenu('heading', true, false)), [['rename', 'editProperty'], ['duplicate'], ['delete']]);
  check('a heading, views not locked: its place too', ids(propertyMenu('heading', true, true)), [['rename', 'editProperty', 'calculate'], ['moveLeft', 'moveRight', 'hideInView'], ['duplicate'], ['delete']]);
  check('no property group of more than 3 without a submenu (Content actions)', places.flatMap((p) => propertyMenu(p, true, true)).filter((s) => s.length > 3).length, 0);

  // ---- selection.ts (T061): which blocks a selection across several takes.
  // Wrong, the menu acts on a block nobody chose (a triple-click reaches the
  // next block's start) or misses one.
  const selEntry = join(tmp, 'selection-entry.ts');
  writeFileSync(
    selEntry,
    `export { createSlateEditor } from 'platejs';
export { blocksInRange, selectedBlocks } from ${JSON.stringify(join(root, 'src/editor/selection.ts'))};`,
  );
  const selBundle = join(tmp, 'selection.mjs');
  execFileSync(join(root, 'node_modules/esbuild/bin/esbuild'), [selEntry, '--bundle', '--format=esm', '--platform=node', '--outfile=' + selBundle], {
    stdio: ['ignore', 'ignore', 'pipe'],
    env: { ...process.env, NODE_PATH: join(root, 'node_modules') },
  });
  const { createSlateEditor, blocksInRange, selectedBlocks } = await import(selBundle);
  const para = (id, text) => ({ type: 'p', id, children: [{ text }] });
  const ed = createSlateEditor({
    value: [
      para('a', 'One'),
      { type: 'ul', id: 'list', children: [{ type: 'li', id: 'li1', children: [{ type: 'lic', id: 'lic1', children: [{ text: 'Item' }] }] }] },
      { type: 'column_group', id: 'cols', children: [{ type: 'column', id: 'c1', children: [para('l', 'Left')] }, { type: 'column', id: 'c2', children: [para('r', 'Right')] }] },
      para('z', 'Last'),
    ],
  });
  const at = (path, offset) => ({ path, offset });
  const range = (a, b) => blocksInRange(ed, { anchor: a, focus: b });
  check('text inside one block: one block', range(at([0, 0], 0), at([0, 0], 3)), ['a']);
  check('across two blocks: both', range(at([0, 0], 1), at([1, 0, 0, 0], 2)), ['a', 'list']);
  check('backwards across blocks: still in page order', range(at([1, 0, 0, 0], 2), at([0, 0], 1)), ['a', 'list']);
  check('a list is one block, not its item and line', range(at([1, 0, 0, 0], 0), at([3, 0], 1)), ['list', 'l', 'r', 'z']);
  check('each block inside a column is a block of its own', range(at([2, 0, 0, 0], 1), at([2, 1, 0, 0], 1)), ['l', 'r']);
  check('ending at the next block\'s start (a triple-click) leaves that block out', range(at([0, 0], 0), at([1, 0, 0, 0], 0)), ['a']);
  check('starting at a block\'s very end leaves that block out', range(at([0, 0], 3), at([3, 0], 2)), ['list', 'l', 'r', 'z']);
  ed.tf.select({ anchor: at([0, 0], 1), focus: at([0, 0], 2) });
  check('a selection inside one block selects no blocks', selectedBlocks(ed), []);
  ed.tf.select({ anchor: at([0, 0], 1), focus: at([3, 0], 2) });
  check('a selection across blocks selects them all', selectedBlocks(ed), ['a', 'list', 'l', 'r', 'z']);
  ed.tf.collapse();
  check('a caret selects no blocks', selectedBlocks(ed), []);

  // ---- blockDrop.ts (T062): what a drop does to the page. Wrong, a block
  // lands somewhere other than the line showed, a column is left empty, or a
  // block comes back with a new id (its comments lost).
  const dropEntry = join(tmp, 'drop-entry.ts');
  writeFileSync(
    dropEntry,
    `export { createSlateEditor } from 'platejs';
export { dropBlocks } from ${JSON.stringify(join(root, 'src/editor/blockDrop.ts'))};
export { deleteBlocks, duplicateBlocks } from ${JSON.stringify(join(root, 'src/editor/blockOps.ts'))};`,
  );
  const dropBundle = join(tmp, 'drop.mjs');
  execFileSync(join(root, 'node_modules/esbuild/bin/esbuild'), [dropEntry, '--bundle', '--format=esm', '--platform=node', '--outfile=' + dropBundle], {
    stdio: ['ignore', 'ignore', 'pipe'],
    env: { ...process.env, NODE_PATH: join(root, 'node_modules') },
  });
  const { createSlateEditor: makeEditor, dropBlocks, deleteBlocks, duplicateBlocks } = await import(dropBundle);
  const page = (widths = '') =>
    makeEditor({
      value: [
        para('a', 'A'),
        para('b', 'B'),
        { type: 'column_group', id: 'g', count: 2, widths, children: [{ type: 'column', children: [para('l', 'L')] }, { type: 'column', children: [para('r', 'R'), para('r2', 'R2')] }] },
        para('z', 'Z'),
      ],
    });
  // The page as a short string: ids in order, a layout as [col|col] with its widths.
  const shape = (e) =>
    e.children
      .map((n) => (n.type === 'column_group' ? `[${n.children.map((c) => c.children.map((b) => b.id).join(' ')).join('|')}]${n.widths ? '(' + n.widths + ')' : ''}${n.count !== n.children.length ? '!count' : ''}` : n.id))
      .join(' ');
  let pg = page();
  dropBlocks(pg, ['z'], { kind: 'before', id: 'a', head: false });
  check('a block dropped before another lands there', shape(pg), 'z a b [l|r r2]');
  pg = page();
  dropBlocks(pg, ['a', 'b'], { kind: 'after', id: 'z', head: false });
  check('several blocks keep their order', shape(pg), '[l|r r2] z a b');
  pg = page();
  dropBlocks(pg, ['z'], { kind: 'after', id: 'l', head: false });
  check('into a column', shape(pg), 'a b [l z|r r2]');
  pg = page();
  dropBlocks(pg, ['r'], { kind: 'before', id: 'a', head: false });
  check('out of a column that keeps a block', shape(pg), 'r a b [l|r2] z');
  pg = page();
  dropBlocks(pg, ['l'], { kind: 'after', id: 'z', head: false });
  check('a column emptied by a drag closes, and one column left unwraps', shape(pg), 'a b r r2 z l');
  pg = page();
  dropBlocks(pg, ['a'], { kind: 'column', id: 'g', at: 2, before: null });
  check('a new column at the right edge, equal widths', shape(pg), 'b [l|r r2|a] z');
  pg = page('70,30');
  dropBlocks(pg, ['a'], { kind: 'column', id: 'g', at: 0, before: 'l' });
  check('a new column takes its share by the width rule', shape(pg), 'b [a|l|r r2](33,47,20) z');
  pg = page();
  dropBlocks(pg, ['l'], { kind: 'column', id: 'g', at: 2, before: null });
  check('a column moved to its layout\'s other edge: the emptied one closes', shape(pg), 'a b [r r2|l] z');
  pg = page();
  dropBlocks(pg, ['z'], { kind: 'beside', id: 'a', edge: 'left' });
  check('beside a block: the two side by side', shape(pg).replace(/^\[z\|a\]/, 'ok'), 'ok b [l|r r2]');
  pg = page();
  dropBlocks(pg, ['z'], { kind: 'beside', id: 'a', edge: 'right' });
  check('beside on the right', shape(pg).split(' ')[0], '[a|z]');
  pg = page();
  const before = JSON.stringify(pg.children);
  check('a target that is gone changes nothing', [dropBlocks(pg, ['z'], { kind: 'before', id: 'gone', head: false }), JSON.stringify(pg.children) === before], [false, true]);
  check('a block dropped on itself changes nothing', dropBlocks(pg, ['z'], { kind: 'before', id: 'z', head: false }), false);
  pg = page();
  dropBlocks(pg, ['l'], { kind: 'before', id: 'g', head: false });
  check('before a layout the drag unwrapped: before the blocks that took its place', shape(pg), 'a b l r r2 z');
  // The block menu's Delete and Duplicate around a layout (T062's review).
  pg = page();
  deleteBlocks(pg, ['l']);
  check('deleting a column\'s only block closes it, and one column unwraps', shape(pg), 'a b r r2 z');
  pg = page();
  deleteBlocks(pg, ['r']);
  check('deleting one of a column\'s blocks leaves the column', shape(pg), 'a b [l|r2] z');
  pg = page();
  const copies = duplicateBlocks(pg, ['b', 'l']);
  check('duplicating across a layout: each copy beside its own', shape(pg).replace(copies[0], 'B').replace(copies[1], 'L'), 'a b B [l L|r r2] z');
  pg = page();
  const runCopies = duplicateBlocks(pg, ['r', 'r2']);
  check('a run is copied after its last, in order', pg.children[2].children[1].children.map((b) => b.id), ['r', 'r2', ...runCopies]);
  pg = page();
  dropBlocks(pg, ['g'], { kind: 'after', id: 'z', head: false });
  check('a whole layout moves as one', shape(pg), 'a b z [l|r r2]');

  // The comments panel's order (slice 6, C2): the page's own first, then
  // block by block in page order, columns included, then removed blocks.
  const { outline, groupComments } = await load('src/comments/outline.ts');
  const cpara = (id, text) => ({ id, type: 'p', children: [{ text }] });
  const doc = [
    cpara('a', ' First line '),
    { id: 'g', type: 'column_group', children: [{ id: 'c1', type: 'column', children: [cpara('l', 'Left')] }, { id: 'c2', type: 'column', children: [cpara('r', 'Right'), cpara('r2', '')] }] },
    cpara('z', 'Last'),
  ];
  const order = outline(doc);
  check('the outline lists the blocks a handle stands for, columns opened, text trimmed', order.map((b) => `${b.id}:${b.text}`), ['a:First line', 'l:Left', 'r:Right', 'r2:', 'z:Last']);
  const cm = (id, blockId) => ({ id, blockId });
  const groups = groupComments([cm(1, 'z'), cm(2, ''), cm(3, 'gone'), cm(4, 'l'), cm(5, 'z')], order);
  check('comments group page first, then by block in page order, then removed blocks', groups.map((g) => `${g.blockId}=${g.comments.map((c) => c.id).join(',')}`), ['=2', 'l=4', 'z=1,5', '?=3']);
  check('the block about to be commented on gets a group of its own', groupComments([cm(1, 'z')], order, ['r']).map((g) => g.blockId), ['r', 'z']);
  check('no comments, no groups', groupComments([], order), []);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

const failed = out.filter((c) => !c.ok);
for (const c of failed) console.error(`  FAIL ${c.name}: got ${c.got}, want ${c.want}`);
if (failed.length) {
  console.error(`check-editor: ${failed.length} of ${out.length} failed`);
  process.exit(1);
}
console.log(`  check-editor: ${out.length} cases (stored body, slash menu, link addresses, block actions, comment order)`);
