import assert from 'node:assert/strict';
import { AxeBuilder } from '@axe-core/playwright';
import { eventually, signIn, withNextFixture } from './fixture.mjs';
import { seedDatabase, TABLE_VIEWS } from './database-seed.mjs';

// A database inside a document (spec 035, slice 9, T053): the database's own
// table, with the document's views. A cell and a new row reach the database,
// a view never does; the keys of the table are not the text's and the other
// way round; a change to the properties asks first; a reader; a phone.

const HIDDEN = ['files', 'seen', 'link', 'goal', 'list', 'twice', 'tags', 'who'];
const VIEWS = [
  { id: 'own', name: 'Ours', type: 'table', hidden: HIDDEN },
  { id: 'peeks', name: 'Beside', type: 'table', openIn: 'side_peek', hidden: HIDDEN, filters: [{ property: 'kind', op: 'is', value: 'web' }] },
  { id: 'kinds', name: 'By kind', type: 'table', hidden: HIDDEN, grouped: true, groupBy: 'kind' },
  { id: 'steps', name: 'By step', type: 'table', hidden: HIDDEN, grouped: true, groupBy: 'step', groupOrder: ['shipped'], hiddenGroups: [''] },
];

await withNextFixture(async ({ browser, base, owner }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-US' });
  await (await signIn(context, base, owner)).close();
  const api = async (method, path, data) => {
    const r = await context.request.fetch(base + path, { method, data });
    assert(r.ok(), `${method} ${path}: HTTP ${r.status()} ${await r.text()}`);
    return r.json();
  };
  const me = (await api('GET', '/api/me')).user;
  const ws = (await api('GET', '/api/workspaces'))[0];
  const { tasks, rows } = await seedDatabase(api, { workspaceId: ws.id, person: me.id, views: TABLE_VIEWS });
  // 34 rows: more than a document draws at first.
  for (let i = 1; i <= 30; i++) await api('POST', '/api/pages', { parentId: tasks.id, title: `Task ${i}`, props: { kind: i % 2 ? 'app' : 'print', hours: i } });
  const doc = await api('POST', '/api/pages', { title: 'Plan', workspaceId: ws.id });
  const text = (id, words) => ({ type: 'p', id, children: [{ text: words }] });
  await api('PATCH', `/api/pages/${doc.id}`, {
    content: { format: 'plate', blocks: [text('above', 'Above the table'), { type: 'database', id: 'db', collectionId: tasks.id, local: JSON.stringify({ v: 2, viewId: 'own', views: VIEWS }), children: [{ text: '' }] }, text('below', 'Below the table')] },
  });
  const plain = await api('POST', '/api/pages', { title: 'No table', workspaceId: ws.id });

  const eventuallyIs = async (get, want, why) => {
    let got;
    await eventually(async () => JSON.stringify((got = await get())) === JSON.stringify(want)).catch(() => assert.deepEqual(got, want, why));
  };
  const blocks = async () => (await api('GET', `/api/pages/${doc.id}`)).content.blocks;
  const words = async () => (await blocks()).map((b) => (b.type === 'database' ? '[db]' : b.children.map((c) => c.text).join('')));
  const local = async () => JSON.parse((await blocks()).find((b) => b.type === 'database').local);
  const viewOf = async (id) => (await local()).views.find((v) => v.id === id);
  const config = () => api('GET', `/api/collections/${tasks.id}`);
  const before = await config();
  const valueOf = async (title, prop) => (await api('GET', `/api/pages/${rows[title].id}`)).props[prop] ?? null;

  const errors = [];
  const open = async (ctx, path = `/p/${doc.id}`) => {
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && /React|Slate|Warning/.test(m.text()) && errors.push(m.text()));
    await page.goto(base + path);
    return page;
  };
  const axe = async (p, what) => {
    const bad = (await new AxeBuilder({ page: p }).include('section[aria-label=Tasks]').analyze()).violations;
    assert.deepEqual(bad.map((v) => `${v.id}: ${v.nodes[0].target}`), [], `axe: ${what}`);
  };

  // ---- What is loaded, and when ----
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  const fetched = [];
  page.on('request', (r) => fetched.push(r.url()));
  const chunk = (name) => fetched.some((u) => u.includes(name));
  await page.goto(`${base}/p/${plain.id}`);
  await page.getByLabel('Page text', { exact: true }).waitFor();
  assert(!chunk('EmbeddedDatabase') && !chunk('useDatabaseTable'), 'a document without a database fetched its table');
  await page.goto(`${base}/p/${doc.id}`);
  const embed = page.getByRole('region', { name: 'Tasks' });
  const grid = embed.getByRole('grid');
  await grid.waitFor();
  assert(chunk('EmbeddedDatabase') && chunk('useDatabaseTable'), 'the chunks have other names: the check above checks nothing');
  assert(!chunk('DatabaseScreen'), "a document fetched the database's own screen (SC-006)");

  const drawn = () => grid.locator('[data-row]').count();
  const row = (title) => grid.getByRole('row').filter({ has: page.getByRole('link', { name: title, exact: true }) });
  const shownProps = ['check', '__name', 'note', 'hours', 'kind', 'step', 'due'];
  const cell = (title, prop) => row(title).getByRole('gridcell').nth(shownProps.indexOf(prop));
  const tab = (name) => embed.getByRole('tab', { name, exact: true });
  const quietly = () => page.evaluate(() => document.activeElement?.blur()).then(() => page.mouse.move(700, 10));

  // ---- The first rows, and more ----
  await eventuallyIs(drawn, 25, 'the rows a document draws at first');
  await embed.getByRole('button', { name: 'Show more' }).click();
  await eventuallyIs(drawn, 34, 'after Show more');
  assert.equal(await embed.getByRole('button', { name: 'Show more' }).count(), 0, 'nothing is left to show');
  await page.reload();
  await eventuallyIs(drawn, 25);

  // ---- The toolbar: under the pointer, or with the focus ----
  const add = embed.getByRole('button', { name: 'New', exact: true });
  await quietly();
  await eventuallyIs(() => add.isVisible(), false, 'the toolbar shows while nobody is there');
  await axe(page, 'the embed');
  await tab('Ours').focus();
  await eventuallyIs(() => add.isVisible(), true, 'the focus does not show the toolbar');
  // Into it with the Tab key, and back: a button must not go as it gets the focus.
  const has = () => page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent);
  const way = [];
  for (let i = 0; i < 8 && way.at(-1) !== 'New'; i++) {
    await page.keyboard.press('Tab');
    way.push(await has());
  }
  assert.deepEqual(way, ['New view', 'Filter bar', 'Sort', 'Group', 'Properties', 'New'], 'the Tab key along the toolbar');
  await page.keyboard.press('Shift+Tab');
  assert.equal(await has(), 'Properties', 'Shift+Tab along the toolbar');
  await quietly();
  await eventuallyIs(() => add.isVisible(), false);
  await grid.hover();
  await eventuallyIs(() => add.isVisible(), true, 'the pointer does not show the toolbar');
  await axe(page, 'the embed under the pointer');
  // A panel opened from it keeps it shown.
  await embed.getByRole('button', { name: 'Properties' }).click();
  await page.getByRole('dialog', { name: 'Properties' }).waitFor();
  await page.mouse.move(700, 10);
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(await add.isVisible(), true, 'the toolbar went from under its own panel');
  await page.keyboard.press('Escape');

  // ---- A cell and a new row are the database's ----
  await cell('Launch', 'note').getByRole('button').click();
  await cell('Launch', 'note').getByLabel('Note').fill('From the document');
  await page.keyboard.press('Enter');
  await eventuallyIs(() => valueOf('Launch', 'note'), 'From the document');
  await add.click();
  await embed.getByLabel('Name', { exact: true }).fill('Made in the document');
  await page.keyboard.press('Enter');
  await row('Made in the document').waitFor();
  assert.equal(await drawn(), 26, 'a row made past the first 25 is drawn, and it alone');
  const own = await open(context, `/p/${tasks.id}`);
  await own.getByRole('grid').getByRole('link', { name: 'Made in the document' }).waitFor();
  await own.getByRole('grid').getByText('From the document').waitFor();
  assert.deepEqual(await own.getByRole('tab').allTextContents(), TABLE_VIEWS.map((v) => v.name), 'the database has other views');
  await own.close();

  // ---- The table's keys are not the text's ----
  const same = ['Above the table', '[db]', 'Below the table'];
  // With a word of the text selected: its formatting counts too.
  const text0 = async () => (await blocks()).filter((b) => b.type !== 'database');
  const written = await text0();
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.evaluate(() => navigator.clipboard.writeText('PASTED'));
  await page.getByText('Above the table').dblclick();
  await cell('Brochure', '__name').focus();
  for (const key of ['Backspace', 'Delete', 'x', 'ControlOrMeta+b', 'ControlOrMeta+a', 'ControlOrMeta+x', 'ControlOrMeta+v', 'ControlOrMeta+z', 'ArrowDown', 'ArrowRight']) await page.keyboard.press(key);
  assert.equal(await page.evaluate(() => !!document.activeElement?.closest('[role=grid]')), true, 'the keys took the focus out of the table');
  await cell('Brochure', 'note').getByRole('button').click();
  const note = cell('Brochure', 'note').getByLabel('Note');
  await note.fill('abc');
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('Backspace');
  await page.keyboard.type('/x **y** ');
  assert.equal(await note.inputValue(), '/x **y** ');
  assert.equal(await page.getByRole('listbox', { name: 'Blocks' }).count(), 0, 'a / in a cell opened the menu of blocks');
  await page.keyboard.press('Enter');
  await eventuallyIs(() => valueOf('Brochure', 'note'), '/x **y** ');
  // Straight from the text into a field, and cut there: the text took that as
  // its own, and the whole table went.
  await page.getByText('Above the table').dblclick();
  await page.waitForTimeout(200);
  await cell('Brochure', 'note').getByRole('button').click();
  await page.keyboard.type('ab');
  await page.keyboard.press('ControlOrMeta+x');
  await page.waitForTimeout(200);
  assert.equal(await grid.count(), 1, 'a cut in a field took the table out of the text');
  await page.keyboard.press('Escape');
  // In a panel drawn elsewhere on the page too.
  await cell('Brochure', 'kind').getByRole('button').click();
  await page.getByRole('combobox', { expanded: true }).fill('web');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Escape');
  // Longer than the text waits to be stored.
  await page.waitForTimeout(2300);
  assert.deepEqual(await text0(), written, 'a key pressed in the table changed the text');
  assert.deepEqual(await words(), same);

  // ---- And the text's are not the table's; undo is the text's ----
  await page.getByText('Below the table').click();
  await page.keyboard.press('End');
  await page.keyboard.type(', more');
  await eventuallyIs(words, ['Above the table', '[db]', 'Below the table, more']);
  await page.keyboard.press('ControlOrMeta+z');
  await eventuallyIs(words, same, 'undo does not take the text back');
  assert.equal(await valueOf('Brochure', 'note'), '/x **y** ', 'undo in the text took a value back');

  // ---- A view is the document's ----
  await embed.getByRole('columnheader', { name: 'Due' }).click();
  await page.getByRole('menuitem', { name: 'Hide in this view' }).click();
  await eventuallyIs(async () => (await viewOf('own')).hidden.includes('due'), true);
  await tab('Ours').click();
  assert.equal(await page.getByRole('menuitem', { name: 'Lock views' }).count(), 0, "a document's own views offer the database's lock");
  await page.keyboard.press('Escape');
  await embed.getByRole('button', { name: 'New view' }).click();
  assert.deepEqual(await page.getByRole('menuitem').allTextContents(), ['Table', 'Board', 'List', 'Gallery', 'Calendar', 'Timeline', 'Chart', 'Copy of All', 'Copy of Web only', 'Copy of By hours', 'Copy of Board'],'what a new view can start from');
  await page.getByRole('menuitem', { name: 'Copy of Web only' }).click();
  await page.keyboard.press('Escape');
  await tab('Copy of Web only').waitFor();
  await eventuallyIs(async () => {
    const { viewId, views } = await local();
    const v = views.find((x) => x.name === 'Copy of Web only');
    return v && viewId === v.id && v.id !== 'web' && v.filters;
  }, TABLE_VIEWS[1].filters, 'the copy is stored and open');
  // The menu closed under the pointer: the toolbar stayed, as if the pointer
  // were on the database still (found with spec 036, slice 5).
  await quietly();
  await embed.getByText('Filtered').waitFor();

  // Grouped otherwise, it forgets the old groups' order and hidden ones: no
  // server clears them in a document (spec 036, code review).
  await tab('By step').click();
  const groups = async () => (({ groupBy, statusGroups, groupOrder, hiddenGroups }) => [groupBy, !!statusGroups, groupOrder ?? null, hiddenGroups ?? null])(await viewOf('steps'));
  await eventuallyIs(groups, ['step', false, ['shipped'], ['']]);
  await embed.getByRole('button', { name: 'Group: Step' }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Use status groups' }).click();
  await eventuallyIs(groups, ['step', true, null, null], 'by status groups');
  await page.keyboard.press('Escape');

  // ---- A filter is one's own until it is saved for everyone ----
  await tab('Ours').click();
  await eventuallyIs(async () => (await local()).viewId, 'own');
  await embed.getByRole('button', { name: 'Filter bar' }).click();
  await embed.getByRole('button', { name: 'Filter', exact: true }).click();
  await page.getByRole('option', { name: 'Kind', exact: true }).click();
  await page.getByRole('dialog', { name: 'Kind filter' }).getByRole('option', { name: 'Print' }).click();
  await page.keyboard.press('Escape');
  await embed.getByRole('button', { name: 'Reset' }).waitFor();
  await eventuallyIs(async () => Object.keys((await api('GET', `/api/collections/${tasks.id}/personal`)).states), [`embed:${doc.id}:db:own`], 'kept under the embed, not the database');
  assert.deepEqual((await viewOf('own')).filters ?? [], []);
  // A row made under it gets the value.
  await add.click();
  await embed.getByLabel('Name', { exact: true }).fill('Printed');
  await page.keyboard.press('Enter');
  await row('Printed').getByText('Print', { exact: true }).waitFor();
  await embed.getByRole('button', { name: 'Save for everyone' }).click();
  await eventuallyIs(async () => (await viewOf('own')).filters?.map((f) => f.values), [['print']]);

  // ---- The properties are the database's: asked first ----
  const ask = page.getByRole('alertdialog', { name: 'Change the properties of Tasks?' });
  const name = page.getByRole('textbox', { name: 'Property name' });
  const nameNow = async () => (await config()).schema.find((p) => p.id === 'hours').name;
  await embed.getByRole('columnheader', { name: 'Hours' }).click();
  await page.getByRole('menuitem', { name: 'Edit property' }).click();
  await name.fill('Time');
  await page.keyboard.press('Enter');
  await ask.getByText('This changes the database and every view of it, everywhere.').waitFor();
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await eventuallyIs(() => name.inputValue(), 'Hours', 'what was typed stays after a No, unsaved');
  await eventuallyIs(() => page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Property name', 'the focus left the panel');
  assert.equal(await ask.count(), 0, 'a No is asked again');
  assert.equal(await nameNow(), 'Hours');
  await name.fill('Time');
  await page.keyboard.press('Enter');
  await ask.getByRole('button', { name: 'Change properties' }).click();
  await eventuallyIs(nameNow, 'Time');
  await embed.getByRole('columnheader', { name: 'Time', includeHidden: true }).waitFor();
  // Once for as long as the panel is open.
  await name.fill('Hours');
  await page.keyboard.press('Enter');
  await eventuallyIs(nameNow, 'Hours');
  assert.equal(await ask.count(), 0, 'asked twice in one panel');
  await page.keyboard.press('Escape');
  // Its own question says it, and is the only one.
  await embed.getByRole('columnheader', { name: 'Note' }).click();
  await page.getByRole('menuitem', { name: 'Delete property' }).click();
  await page.getByRole('alertdialog').getByText('This changes the database and every view of it, everywhere.').waitFor();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click();
  // Another option by + New group.
  await tab('By kind').click();
  await embed.getByRole('button', { name: 'New group' }).click();
  await ask.getByRole('button', { name: 'Cancel' }).click();
  assert.equal(await page.getByRole('dialog', { name: 'New group' }).count(), 0, 'a No opened the panel');
  await eventuallyIs(drawn, 27, 'the limit counts over the groups; the two rows made here stay');
  await embed.getByRole('button', { name: 'Show more' }).click();
  await eventuallyIs(drawn, 36);

  // ---- A row beside the document ----
  await tab('Beside').click();
  await row('Launch').getByRole('link', { name: 'Launch' }).click();
  const side = page.getByRole('complementary', { name: 'Page preview' });
  await side.getByText('Hours').waitFor();
  assert.equal(new URL(page.url()).pathname + new URL(page.url()).search, `/p/${doc.id}?peek=${rows.Launch.id}`);
  await eventuallyIs(() => row('Launch').getAttribute('aria-current'), 'true', 'the open row is not marked');
  await page.keyboard.press('Escape');
  await side.waitFor({ state: 'detached' });
  await eventuallyIs(() => cell('Launch', '__name').evaluate((c) => c === document.activeElement), true, 'the focus is not back on the row');
  // To write a comment: with its comments.
  await row('Launch').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Comment' }).click();
  await side.getByRole('textbox', { name: /comment/i }).waitFor();
  await page.reload();
  await side.waitFor();
  await page.goto(`${base}/p/${doc.id}`);
  await grid.waitFor();

  const after = await config();
  assert.deepEqual(after.views, before.views, "the database's views changed");
  assert.deepEqual(after.schema, before.schema);

  // ---- The same database twice in one document ----
  {
    const two = (id, view) => ({ type: 'database', id, collectionId: tasks.id, local: JSON.stringify({ v: 2, viewId: view.id, views: [view] }), children: [{ text: '' }] });
    const twice = await api('POST', '/api/pages', { title: 'Twice', workspaceId: ws.id });
    const shown = HIDDEN.filter((id) => id !== 'link');
    await api('PATCH', `/api/pages/${twice.id}`, {
      content: { format: 'plate', blocks: [text('first', 'First words'), two('one', { ...VIEWS[1], id: 'a', filters: [{ property: 'hours', op: 'is_empty', value: '' }] }), text('middle', 'Middle words'), two('two', { ...VIEWS[1], id: 'b', hidden: shown, filters: [{ property: 'link', op: 'is_empty', value: '' }, { property: 'hours', op: 'is_empty', value: '' }] })] },
    });
    const its = async () => (await api('GET', `/api/pages/${twice.id}`)).content.blocks;
    await page.goto(`${base}/p/${twice.id}`);
    const second = page.getByRole('region', { name: 'Tasks' }).nth(1);
    await second.locator('[data-row]').first().waitFor();
    const focused = (on) => on.evaluate((el) => el === document.activeElement);

    // Closing a row gives the focus back in the table it was opened from. The
    // first table shows the row too: it has the same condition, and fewer.
    const opened = second.locator('[data-row]').first();
    await opened.getByRole('link').first().click();
    await side.waitFor();
    await page.keyboard.press('Escape');
    await side.waitFor({ state: 'detached' });
    await eventuallyIs(() => second.evaluate((el) => el.contains(document.activeElement)), true, 'the focus is not back in the second table');

    // Asked from a menu with the keyboard: the focus stays in the question.
    const heading = second.getByRole('columnheader', { name: 'Note', exact: true });
    await heading.getByRole('button').first().focus();
    await page.keyboard.press('Enter');
    await page.getByRole('menuitem', { name: 'Duplicate property' }).press('Enter');
    await ask.waitFor();
    await page.waitForTimeout(500);
    assert.equal(await ask.evaluate((el) => el.contains(document.activeElement)), true, 'the focus left the question');
    await page.keyboard.press('Escape');
    await ask.waitFor({ state: 'detached' });
    await eventuallyIs(() => focused(heading), true, 'the focus is not back on the heading');

    // A question that comes late waits for the one on the screen.
    let release;
    const held = new Promise((go) => (release = go));
    const late = `**/api/collections/${tasks.id}/rows**`;
    await second.getByRole('columnheader', { name: 'Hours' }).click();
    await page.getByRole('menuitem', { name: 'Edit property' }).click();
    let asked = false;
    await page.route(late, async (r) => {
      if (/is_not_empty/.test(decodeURIComponent(r.request().url()) + (r.request().postData() ?? ''))) {
        asked = true;
        await held;
      }
      await r.continue().catch(() => {});
    });
    await page.getByRole('button', { name: 'Type: Number' }).click();
    await page.getByRole('menuitemradio', { name: 'Date', exact: true }).click();
    await eventuallyIs(() => asked, true, 'the rows with a value were not asked for');
    await name.fill('Time');
    await page.keyboard.press('Enter');
    await ask.waitFor();
    release();
    await page.waitForTimeout(500);
    await ask.getByRole('button', { name: 'Change properties' }).click();
    await eventuallyIs(nameNow, 'Time', 'the first question was never answered');
    const type = page.getByRole('alertdialog', { name: /to Date/ });
    await type.getByRole('button', { name: 'Cancel' }).click();
    await page.unroute(late);
    await name.fill('Hours');
    await page.keyboard.press('Enter');
    await eventuallyIs(nameNow, 'Hours');
    await page.keyboard.press('Escape');

    // A block is dropped above the table by pointing at the table.
    const order = async () => (await its()).map((b) => b.id);
    await page.getByText('Middle words').hover();
    const middle = await page.getByText('Middle words').boundingBox();
    // The block with the caret has one too: the one level with the words.
    const g = (await Promise.all((await page.getByRole('button', { name: 'Block menu' }).all()).map((b) => b.boundingBox()))).sort((a, b) => Math.abs(a.y - middle.y) - Math.abs(b.y - middle.y))[0];
    const over = await page.getByRole('region', { name: 'Tasks' }).first().boundingBox();
    await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
    await page.mouse.down();
    await page.mouse.move(over.x + over.width / 2, over.y + 12, { steps: 12 });
    await page.mouse.up();
    await eventuallyIs(order, ['first', 'middle', 'one', 'two'], 'the table takes no block');

    // A deleted property leaves the document's own views too.
    await second.getByRole('columnheader', { name: 'Link' }).click();
    await page.getByRole('menuitem', { name: 'Delete property' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete property' }).click();
    await eventuallyIs(async () => JSON.parse((await its()).find((b) => b.id === 'two').local).views[0].filters.map((f) => f.property), ['hours'], 'the filter on the deleted property stays');
  }
  await page.goto(`${base}/p/${doc.id}`);
  await grid.waitFor();

  // ---- A reader ----
  const reader = { name: 'Rita Reader', email: 'rita@example.test', password: 'next-reader-test-1' };
  await api('POST', '/api/users', { ...reader, workspaces: [{ id: ws.id, role: 'viewer' }] });
  const theirs = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-US' });
  await (await signIn(theirs, base, reader)).close();
  const stored = await local();
  const reading = await open(theirs);
  const seen = reading.getByRole('region', { name: 'Tasks' });
  await seen.getByRole('grid').waitFor();
  await seen.hover();
  await seen.getByRole('tab', { name: 'Ours' }).click();
  await eventuallyIs(() => seen.getByRole('tab', { name: 'Ours' }).getAttribute('aria-selected'), 'true');
  assert.deepEqual(await seen.getByRole('button', { name: /^(New|New view|New property|Properties|Row actions.*)$/ }).evaluateAll((all) => all.map((b) => b.textContent)), [], 'a reader is offered a change');
  await reading.waitForTimeout(1500);
  assert.deepEqual(await local(), stored, "a reader's tab was stored");
  await theirs.close();

  // ---- A phone ----
  const hand = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'en-US' });
  await (await signIn(hand, base, owner)).close();
  const phone = await open(hand);
  const held = phone.getByRole('region', { name: 'Tasks' });
  await held.getByRole('listitem').first().waitFor();
  await axe(phone, 'on a phone');
  const measured = await phone.evaluate(() => {
    const left = (el) => Math.round(el.getBoundingClientRect().left);
    const section = document.querySelector('section[aria-label=Tasks]');
    const text = [...document.querySelectorAll('[data-slate-string]')].find((x) => x.textContent === 'Above the table');
    return { wide: document.documentElement.scrollWidth, text: left(text), name: left(section.querySelector('a')), row: left(section.querySelector('[role=listitem]')) };
  });
  assert.deepEqual(measured, { wide: 390, text: 16, name: 16, row: 16 }, 'the left edges on a phone');
  const small = await held.getByRole('button').evaluateAll((all) => all.filter((b) => b.getClientRects().length && b.getBoundingClientRect().height < 43.5).map((b) => b.getAttribute('aria-label') ?? b.textContent));
  assert.deepEqual(small.filter((s) => !/^Edit |^(Website|App|Print|Next|Doing|Shipped)$/.test(s)), [], 'too small for a finger');
  assert((await held.getByRole('link', { name: 'Tasks', exact: true }).boundingBox()).height >= 43.5, "the database's name is too small for a finger");
  await held.getByRole('button', { name: 'New', exact: true }).tap();
  await held.getByRole('textbox', { name: 'Name', exact: true }).fill('By thumb');
  await phone.keyboard.press('Enter');
  await held.getByRole('link', { name: 'By thumb' }).waitFor();
  await hand.close();

  assert.deepEqual(errors, []);
  console.log('ok: a database in a document');
});
