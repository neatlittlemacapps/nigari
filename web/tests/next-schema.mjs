import assert from 'node:assert/strict';
import { join } from 'node:path';
import { eventually, signIn, withNextFixture } from './fixture.mjs';

// Changing the database itself (spec 035, slice 7, T039 to T044): a database
// made from the sidebar and inside a page, named as it opens. With
// NIGARI_SHOTS=<folder> it also takes the pictures for the review.

await withNextFixture(async ({ browser, base, owner }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: 'en-US', deviceScaleFactor: process.env.NIGARI_SHOTS ? 2 : 1 });
  const page = await signIn(context, base, owner);
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const api = async (method, path, data) => {
    const r = await context.request.fetch(base + path, { method, data });
    assert(r.ok(), `${method} ${path}: HTTP ${r.status()} ${await r.text()}`);
    return r.json();
  };
  const shot = (p, name) => process.env.NIGARI_SHOTS && p.screenshot({ path: join(process.env.NIGARI_SHOTS, `${name}.png`) });
  const pages = () => api('GET', '/api/pages');
  const named = async (title) => (await pages()).find((p) => p.title === title);
  const open = (p) => new URL(p.url()).pathname.replace('/p/', '');

  // ---- New database (T042, FR-017) ----
  const nav = page.getByRole('navigation', { name: 'Sidebar' });
  await nav.getByRole('button', { name: 'New database' }).click();
  await nav.getByRole('textbox', { name: 'Title' }).waitFor();
  await page.keyboard.type('Errands');
  await shot(page, 'new-database');
  await page.keyboard.press('Enter');
  await eventually(async () => (await named('Errands'))?.type === 'collection');
  const errands = await named('Errands');
  assert.equal(open(page), errands.id, 'the new database is on screen');
  await page.getByRole('heading', { level: 1, name: 'Errands' }).waitFor();

  // Inside a page, from its menu; a database is offered neither inside itself.
  const ws = (await api('GET', '/api/workspaces'))[0];
  const plans = await api('POST', '/api/pages', { workspaceId: ws.id, title: 'Plans', parentId: null });
  await page.reload();
  await nav.getByRole('treeitem', { name: 'Errands' }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Rename' }).waitFor();
  assert.equal(await page.getByRole('menuitem', { name: 'New database inside' }).count(), 0);
  await page.keyboard.press('Escape');
  await nav.getByRole('treeitem', { name: 'Plans' }).click({ button: 'right' });
  await shot(page, 'page-menu');
  await page.getByRole('menuitem', { name: 'New database inside' }).click();
  await nav.getByRole('textbox', { name: 'Title' }).waitFor();
  await page.keyboard.type('Steps');
  await page.keyboard.press('Enter');
  await eventually(async () => (await named('Steps'))?.parentId === plans.id);

  // ---- The panel: one property of each type (T039 to T041) ----
  // A new database opens on its first view, a board (spec 036, FR-008); its
  // columns' headings are the table's.
  await nav.getByRole('treeitem', { name: 'Errands' }).click();
  await page.getByRole('tab', { name: 'Board', selected: true }).waitFor();
  await page.getByRole('button', { name: /^New in / }).first().waitFor();
  await page.getByRole('tab', { name: 'Table', exact: true }).click();
  await page.getByRole('tab', { name: 'Table', selected: true }).waitFor();
  const panel = page.getByRole('dialog').first();
  const properties = page.getByRole('button', { name: 'Properties', exact: true });
  const schema = async () => (await api('GET', `/api/collections/${errands.id}`)).schema;
  const prop = async (name) => (await schema()).find((p) => p.name === name);
  const focusIs = (test, what) => eventually(() => page.evaluate(test)).catch(() => assert.fail(`focus: ${what}`));
  const field = (name) => panel.getByRole('textbox', { name, exact: true });
  const back = () => panel.getByRole('button', { name: 'Back', exact: true }).click();
  const inList = (name) => panel.getByRole('listitem').filter({ hasText: name }).getByRole('button').nth(1);
  const select = (name) => panel.getByRole('button', { name: new RegExp(`^${name}: `) });
  /** One from a select's menu. */
  const choose = async (name, choice) => {
    await select(name).click();
    await page.getByRole('menuitemradio', { name: choice, exact: true }).click();
  };
  /** One, or several, from a select found by typing. */
  const tick = async (name, ...choices) => {
    await select(name).click();
    const list = page.getByRole('listbox', { name });
    for (const c of choices) await list.getByRole('option', { name: c }).click();
    await page.keyboard.press('Escape');
    await list.waitFor({ state: 'detached' });
  };
  /** From the list of all, by keyboard: its type typed, its name typed over. */
  const make = async (type, name) => {
    await panel.getByRole('button', { name: 'New property' }).press('Enter');
    await panel.getByRole('combobox').waitFor();
    await page.keyboard.type(type);
    await page.keyboard.press('Enter');
    await field('Property name').waitFor();
    await focusIs(() => document.activeElement?.getAttribute('aria-label') === 'Property name', `the name of the new ${type}`);
    await page.keyboard.type(name);
    await page.keyboard.press('Enter');
    await eventually(async () => !!(await prop(name)));
  };

  await properties.click();
  await inList('Status').waitFor();
  await shot(page, 'properties');
  const TYPES = [
    ['Text', 'Note', 'text'],
    ['Number', 'Cost', 'number'],
    ['Select', 'Kind', 'select'],
    ['Multi-select', 'Tags', 'multiselect'],
    ['Date', 'Due', 'date'],
    ['Checkbox', 'Paid', 'checkbox'],
    ['Checklist', 'Parts', 'checklist'],
    ['URL', 'Link', 'url'],
    ['Files & media', 'Receipts', 'files'],
    ['Person', 'Who', 'person'],
    ['Last activity', 'Seen', 'lastActivity'],
  ];
  for (const [type, name] of TYPES) {
    await make(type, name);
    if (name === 'Cost') {
      await choose('Display', 'Progress bar');
      await field('Full at').fill('0');
      await page.keyboard.press('Enter');
      await panel.getByText('Enter a number above 0.').waitFor();
      await field('Full at').fill('50');
      await page.keyboard.press('Enter');
      await eventually(async () => (await prop('Cost')).numberMax === 50 && (await prop('Cost')).numberDisplay === 'bar');
    }
    if (name === 'Kind') {
      for (const o of ['Shop', 'Post']) {
        await panel.getByRole('button', { name: 'New option' }).press('Enter');
        await page.keyboard.type(o);
        await page.keyboard.press('Enter');
        await inList(o).waitFor();
      }
      // A name is there once.
      await panel.getByRole('button', { name: 'New option' }).press('Enter');
      await page.keyboard.type('shop');
      await page.keyboard.press('Enter');
      await panel.getByRole('alert').filter({ hasText: 'already an option called “shop”' }).waitFor();
      await inList('Post').click();
      await panel.getByRole('radio', { name: 'Purple' }).click();
      await field('Option name').fill('Shop');
      await page.keyboard.press('Enter');
      await panel.getByText('Enter a unique, non-empty name.').waitFor();
      await field('Option name').fill('Post office');
      await page.keyboard.press('Enter');
      await eventually(async () => (await prop('Kind')).options.map((o) => `${o.id} ${o.name} ${o.color}`).join() === 'shop Shop #787774,post Post office #9065b0');
      await back();
      await focusIs(() => /Post office/.test(document.activeElement?.textContent ?? ''), 'the option that was open');
    }
    if (name === 'Who') {
      await panel.getByRole('checkbox', { name: 'Several people' }).click();
      const [{ name: me, userId }] = await api('GET', `/api/workspaces/${ws.id}/members`);
      await tick('Who can be picked', me);
      await eventually(async () => (await prop('Who')).personMultiple === true && (await prop('Who')).personPool?.join() === userId);
      await tick('Who can be picked', me);
      await eventually(async () => !(await prop('Who')).personPool);
    }
    await back();
  }
  // The ones that look at other databases.
  await make('Relation', 'Step');
  await choose('Links to', 'Steps');
  const steps = await named('Steps');
  await eventually(async () => (await prop('Step')).relationCollection === steps.id);
  await back();
  await make('Rollup', 'Progress');
  await choose('Via relation', 'Step');
  await choose('Of property', 'Status');
  await choose('Calculate', 'Percent');
  await choose('Only rows where', 'Status');
  await choose('Condition', 'Group is');
  await tick('Value', 'Complete');
  await choose('Display', 'Ring');
  await shot(page, 'rollup');
  await eventually(async () => (await prop('Progress')).numberDisplay === 'ring');
  const rollup = await prop('Progress');
  const stepRel = await prop('Step');
  assert.deepEqual(
    [rollup.rollupRelation, rollup.rollupTarget, rollup.rollupAgg, rollup.rollupWhereProp, rollup.rollupWhereOp, rollup.rollupWhereValues],
    [stepRel.id, 'status', 'percent', 'status', 'group_is', ['complete']],
  );
  // Options and groups are different lists: the value goes with the condition.
  await choose('Condition', 'is');
  await eventually(async () => !(await prop('Progress')).rollupWhereValues && (await prop('Progress')).rollupWhereOp === 'is');
  // Several values, and then "contains", which takes one: none is left that
  // only looks chosen.
  await tick('Value', 'Done', 'To do');
  await eventually(async () => (await prop('Progress')).rollupWhereValues?.join() === 'done,todo');
  await choose('Condition', 'contains');
  await eventually(async () => (await prop('Progress')).rollupWhereOp === 'contains' && !(await prop('Progress')).rollupWhereValues);
  await panel.getByRole('button', { name: 'Value: Choose a value' }).waitFor();
  await choose('Condition', 'Group is');
  await tick('Value', 'Complete');
  await back();
  await make('Formula', 'Double');
  // Written as its id.
  const cost = (await prop('Cost')).id;
  await select('Add a property to the formula').click();
  await page.getByRole('menuitemradio', { name: /^Cost/ }).or(page.getByRole('option', { name: /^Cost/ })).click();
  await eventually(async () => (await prop('Double')).formula === `{${cost}}`);
  await field('Formula').fill(`{${cost}} * 2`);
  await page.keyboard.press('Enter');
  await eventually(async () => (await prop('Double')).formula === `{${cost}} * 2`);
  await back();
  await make('Backrelation', 'From');
  await choose('Rows from', 'Errands');
  await choose('That point here via', 'Step');
  await eventually(async () => (await prop('From')).backrelationProp === stepRel.id);
  await back();
  // Another relation has other properties: the condition goes with the old one.
  await inList('Progress').click();
  await choose('Via relation', 'From');
  await eventually(async () => (await prop('Progress')).rollupRelation !== stepRel.id && !('rollupWhereProp' in (await prop('Progress'))));
  // A box nobody ticked holds nothing, so unchecked is "is not true".
  await choose('Only rows where', 'Paid');
  await choose('Value', 'Unchecked');
  await eventually(async () => (await prop('Progress')).rollupWhereOp === 'is_not' && (await prop('Progress')).rollupWhereValue === 'true');
  await panel.getByRole('button', { name: 'Value: Unchecked' }).waitFor();
  await back();

  // A status keeps an option in each group; an option goes to another group by
  // dragging or by its setting.
  await inList('Status').click();
  await shot(page, 'status');
  const status = async () => (await prop('Status')).options.map((o) => `${o.group}: ${o.name}`).join();
  await panel.getByRole('button', { name: 'Option in In progress' }).click();
  await page.keyboard.type('Waiting');
  await page.keyboard.press('Enter');
  await eventually(async () => (await status()) === 'todo: To do,in_progress: In progress,in_progress: Waiting,complete: Done');
  const drag = async (name, to, at = 0.75) => {
    const from = await panel.getByRole('button', { name: `Move ${name}`, exact: true }).boundingBox();
    const over = await panel.getByRole('listitem').filter({ hasText: to }).first().boundingBox();
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(over.x + 30, over.y + over.height * at, { steps: 5 });
    await panel.locator('[data-drop-line]').waitFor();
    if (name === 'Waiting') await shot(page, 'drag');
    await page.mouse.up();
  };
  await drag('Waiting', 'Done');
  await eventually(async () => (await status()) === 'todo: To do,in_progress: In progress,complete: Done,complete: Waiting');
  await drag('To do', 'Done');
  await panel.getByRole('alert').filter({ hasText: 'Each group needs at least one option' }).waitFor();
  await inList('To do').click();
  await panel.getByRole('button', { name: 'Delete option' }).click();
  await panel.getByRole('alert').filter({ hasText: 'Each group needs at least one option' }).waitFor();
  await back();
  await inList('Waiting').click();
  await choose('Group', 'To-do');
  await eventually(async () => (await status()) === 'todo: To do,todo: Waiting,in_progress: In progress,complete: Done');
  await panel.getByRole('button', { name: 'Delete option' }).click();
  let ask = page.getByRole('alertdialog');
  await ask.getByText('Delete option “Waiting”?').waitFor();
  await shot(page, 'question');
  await ask.getByRole('button', { name: 'Delete option' }).click();
  await eventually(async () => (await status()) === 'todo: To do,in_progress: In progress,complete: Done');
  await back();

  // ---- Their order ----
  const order = async () => (await schema()).map((p) => p.name).join(' ');
  const first = 'Status Note Cost Kind Tags Due Paid Parts Link Receipts Who Seen Step Progress Double From';
  assert.equal(await order(), first);
  const grip = panel.getByRole('button', { name: 'Move Note', exact: true });
  await grip.press('ArrowUp');
  await eventually(async () => (await order()).startsWith('Note Status Cost'));
  await focusIs(() => document.activeElement?.getAttribute('aria-label') === 'Move Note', 'the grip that moved');
  // Two at once: neither is lost.
  await grip.press('ArrowDown');
  await grip.press('ArrowDown');
  await eventually(async () => (await order()).startsWith('Status Cost Note Kind'));
  await grip.click();
  await page.getByRole('menuitem', { name: 'Move up' }).click();
  await eventually(async () => (await order()) === first);
  await focusIs(() => document.activeElement?.getAttribute('aria-label') === 'Move Note', 'the grip after its menu');
  await page.keyboard.press('Escape');
  await panel.waitFor({ state: 'detached' });
  await focusIs(() => document.activeElement?.textContent === 'Properties', 'the button after the panel');

  // ---- A heading's menu, the + after the headings, and use in a row ----
  await page.getByRole('main').getByRole('button', { name: 'New', exact: true }).click();
  await page.getByRole('table').or(page.getByRole('grid')).getByRole('textbox').waitFor();
  await page.keyboard.type('Buy bread');
  await page.keyboard.press('Enter');
  const row = page.getByRole('row').filter({ hasText: 'Buy bread' });
  await row.waitFor();
  const { rows: [bread] } = await api('GET', `/api/collections/${errands.id}/rows`);
  const note = (await prop('Note')).id;
  await api('PATCH', `/api/pages/${bread.id}`, { props: { [cost]: 20, [note]: 'the long one' } });
  await row.getByText('the long one').waitFor();
  const head = (name) => page.getByRole('columnheader', { name, exact: true }).getByRole('button');
  await head('Kind').click();
  await shot(page, 'heading-menu');
  await page.getByRole('menuitem', { name: 'Rename' }).click();
  await field('Property name').fill('Where');
  await page.keyboard.press('Enter');
  await panel.waitFor({ state: 'detached' });
  await head('Where').waitFor();
  await head('Where').click();
  await page.getByRole('menuitem', { name: 'Duplicate property' }).click();
  await head('Copy of Where').waitFor();
  assert.deepEqual((await prop('Copy of Where')).options.map((o) => o.name), ['Shop', 'Post office']);
  await head('Copy of Where').click();
  await page.getByRole('menuitem', { name: 'Delete property' }).click();
  ask = page.getByRole('alertdialog');
  await ask.getByText('Delete “Copy of Where” from “Errands”?').waitFor();
  await page.keyboard.press('Escape');
  await ask.waitFor({ state: 'detached' });
  assert(await prop('Copy of Where'), 'Cancel keeps it');
  await head('Copy of Where').click();
  await page.getByRole('menuitem', { name: 'Delete property' }).click();
  await ask.getByRole('button', { name: 'Delete property' }).click();
  await head('Copy of Where').waitFor({ state: 'detached' });
  assert(!(await prop('Copy of Where')));
  await page.getByRole('columnheader', { name: 'New property' }).getByRole('button').click();
  await page.keyboard.type('text');
  await page.keyboard.press('Enter');
  await field('Property name').waitFor();
  assert.equal(await field('Property name').inputValue(), 'Text');
  await page.keyboard.press('Escape');

  // A property made after one of the same type went does not show its values.
  await panel.waitFor({ state: 'detached' });
  await page.getByRole('columnheader', { name: 'New property' }).getByRole('button').click();
  await page.getByRole('option', { name: 'URL' }).dblclick();
  await field('Property name').waitFor();
  assert.equal((await schema()).filter((p) => p.type === 'url').length, 2, 'pressed twice, made once');
  assert.notEqual((await prop('URL')).id, 'url');
  await panel.getByRole('button', { name: 'Delete property' }).click();
  await ask.getByRole('button', { name: 'Delete property' }).click();
  await panel.waitFor({ state: 'detached' });

  // ---- A type that hides values asks, and one that does not, not ----
  await head('Note').click();
  await page.getByRole('menuitem', { name: 'Edit property' }).click();
  await choose('Type', 'URL');
  await eventually(async () => (await prop('Note')).type === 'url');
  await choose('Type', 'Number');
  await ask.getByText('Change “Note” in “Errands” to Number?').waitFor();
  await ask.getByText('1 row has a value that may no longer show.').waitFor();
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await ask.waitFor({ state: 'detached' });
  assert.equal((await prop('Note')).type, 'url');
  await choose('Type', 'Number');
  await ask.getByRole('button', { name: 'Change type' }).click();
  await eventually(async () => (await prop('Note')).type === 'number');
  assert.equal((await api('GET', `/api/pages/${bread.id}`)).props[note], 'the long one', 'the value is kept');
  await page.keyboard.press('Escape');
  await panel.waitFor({ state: 'detached' });

  // ---- A locked view keeps its property, and says which view ----
  const due = (await prop('Due')).id;
  const { views } = await api('GET', `/api/collections/${errands.id}`);
  await api('PUT', `/api/collections/${errands.id}`, { views: views.map((v) => (v.id === 'table' ? { ...v, sort: { property: due, dir: 'asc' } } : v)) });
  await api('PUT', `/api/collections/${errands.id}/lock`);
  await page.reload();
  await properties.click();
  await inList('Due').click();
  await field('Property name').fill('Due by');
  await panel.getByRole('button', { name: 'Delete property' }).click();
  await ask.getByRole('button', { name: 'Delete property' }).click();
  await panel.getByRole('alert').filter({ hasText: 'The view “Table” uses “Due by”' }).waitFor();
  await shot(page, 'locked');
  assert.equal(await field('Property name').inputValue(), 'Due by', 'what was typed stays');
  assert.equal((await prop('Due by'))?.id, due);
  await page.keyboard.press('Escape');
  await head('Due by').click();
  await page.getByRole('menuitem', { name: 'Edit property' }).waitFor();
  assert.equal(await page.getByRole('menuitem', { name: 'Calculate' }).count(), 0, 'the view is locked');
  await page.keyboard.press('Escape');
  await api('DELETE', `/api/collections/${errands.id}/lock`);

  // ---- A row's page ----
  await page.goto(`${base}/p/${bread.id}`);
  const list = page.getByRole('region', { name: 'Properties' });
  await list.getByRole('button', { name: 'Link', exact: true }).click();
  await page.getByRole('menuitem', { name: 'On row pages' }).click();
  await page.getByRole('menuitemradio', { name: 'Always hide' }).click();
  await eventually(async () => (await prop('Link')).pageVisibility === 'hide');
  await list.getByRole('button', { name: '1 more property' }).waitFor();
  await list.getByRole('button', { name: 'Seen', exact: true }).click();
  await shot(page, 'row-page-menu');
  await page.getByRole('menuitem', { name: 'Delete property' }).click();
  await ask.getByText('Delete “Seen” from “Errands”?').waitFor();
  await ask.getByRole('button', { name: 'Delete property' }).click();
  await eventually(async () => !(await prop('Seen')));
  await focusIs(() => !!document.activeElement?.closest('section'), 'the list after a deletion');
  await list.getByRole('button', { name: 'Add a property' }).click();
  await page.keyboard.type('date');
  await page.keyboard.press('Enter');
  await field('Property name').waitFor();
  // Escape gives the old name back, and a second one closes the panel.
  await page.keyboard.type('Bough');
  await page.keyboard.press('Escape');
  assert.equal(await field('Property name').inputValue(), 'Date');
  await field('Property name').fill('Bought');
  await page.keyboard.press('Enter');
  await list.getByRole('button', { name: 'Bought', exact: true }).waitFor();
  await page.keyboard.press('Escape');

  // More properties than a short window holds: the list scrolls, and what is
  // under it stays on the screen.
  await page.setViewportSize({ width: 1280, height: 500 });
  await page.goto(`${base}/p/${errands.id}`);
  await properties.click();
  const last = await panel.getByRole('button', { name: 'New property' }).boundingBox();
  const whole = await panel.boundingBox();
  assert(last.y + last.height <= 500 && whole.y >= 0 && whole.y + whole.height <= 500, `the panel in a short window: ${JSON.stringify(whole)}`);
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.keyboard.press('Escape');

  // Options kept as plain words, as an import or an agent may leave them, are
  // changed like any other.
  const loose = await api('POST', '/api/pages', { title: 'Loose', workspaceId: ws.id, type: 'collection' });
  await api('PUT', `/api/collections/${loose.id}`, { schema: [{ id: 'kind', name: 'Kind', type: 'select', options: ['A', 'B'] }], views: [{ id: 'v', name: 'All', type: 'table' }] });
  await page.goto(`${base}/p/${loose.id}`);
  await properties.click();
  await inList('Kind').click();
  await inList('A').click();
  await field('Option name').fill('Apple');
  await page.keyboard.press('Enter');
  await eventually(async () => (await api('GET', `/api/collections/${loose.id}`)).schema[0].options.map((o) => o.name ?? o).join() === 'Apple,B');
  await page.keyboard.press('Escape');

  // ---- Who may only read is offered none of it ----
  const guest = { name: 'Rita Reader', email: 'rita@example.test', password: 'next-reader-test-1' };
  await api('POST', '/api/users', { ...guest, workspaces: [{ id: ws.id, role: 'viewer' }] });
  const theirs = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: 'en-US' });
  const reader = await signIn(theirs, base, guest);
  reader.on('pageerror', (e) => errors.push(e.message));
  await reader.goto(`${base}/p/${errands.id}`);
  await reader.getByRole('tab', { name: 'Table' }).click();
  await reader.getByRole('columnheader', { name: 'Where' }).waitFor();
  assert.equal(await reader.getByRole('button', { name: 'Properties', exact: true }).count(), 0);
  assert.equal(await reader.getByRole('columnheader').getByRole('button').count(), 0);
  await reader.goto(`${base}/p/${bread.id}`);
  await reader.getByRole('region', { name: 'Properties' }).waitFor();
  assert.equal(await reader.getByRole('button', { name: 'Add a property' }).count(), 0);
  await theirs.close();

  // A phone's drawer closes on it, so the page's own title is the field (spec
  // 037: it stands under the bar and stays a field once the name is typed).
  const pocket = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'en-US', deviceScaleFactor: process.env.NIGARI_SHOTS ? 2 : 1 });
  const phone = await signIn(pocket, base, owner);
  phone.setDefaultTimeout(10000);
  phone.on('pageerror', (e) => errors.push(e.message));
  await phone.getByRole('button', { name: 'Open sidebar' }).tap();
  // A slow page list: the screen is drawn anew when it comes, and the name
  // being typed must not be cut off by that.
  await phone.route(/\/api\/pages(\?.*)?$/, async (route) => {
    if (route.request().method() === 'GET') await new Promise((go) => setTimeout(go, 700));
    await route.fallback();
  });
  await phone.getByRole('button', { name: 'New database' }).tap();
  const naming = phone.getByRole('main').getByRole('textbox', { name: 'Title' });
  await naming.waitFor();
  await eventually(() => naming.evaluate((el) => el === document.activeElement));
  await phone.keyboard.type('Pocket list', { delay: 100 });
  await shot(phone, 'phone-new-database');
  await phone.keyboard.press('Enter');
  await phone.getByRole('heading', { level: 1, name: 'Pocket list' }).waitFor();
  assert.equal(await naming.evaluate((el) => el === document.activeElement), false, 'Enter leaves the name');
  await phone.getByRole('banner').getByText('Pocket list', { exact: true }).waitFor();
  await eventually(async () => !!(await named('Pocket list')));

  // The panel is a sheet there, every line 44 px, and the page keeps its width.
  await phone.getByRole('button', { name: 'Properties', exact: true }).tap();
  const sheet = phone.getByRole('dialog').first();
  await sheet.getByRole('listitem').getByRole('button').nth(1).waitFor();
  await shot(phone, 'phone-properties');
  const small = await sheet.getByRole('button').evaluateAll((all) => all.map((b) => [b.textContent || b.getAttribute('aria-label'), b.getBoundingClientRect().height]).filter(([, h]) => h < 44));
  assert.deepEqual(small, []);
  await sheet.getByRole('listitem').getByRole('button').nth(1).tap();
  await sheet.getByRole('textbox', { name: 'Property name' }).waitFor();
  await shot(phone, 'phone-property');
  await sheet.getByRole('button', { name: /^Type: / }).tap();
  await phone.getByRole('menuitemradio', { name: 'Date', exact: true }).tap();
  const pocketList = await named('Pocket list');
  await eventually(async () => (await api('GET', `/api/collections/${pocketList.id}`)).schema[0].type === 'date');
  await sheet.getByRole('button', { name: 'Done' }).tap();
  await sheet.waitFor({ state: 'detached' });
  assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth), 390);

  assert.deepEqual(errors, []);
  console.log('Schema: a database is made at the top, inside a page and on a phone, and named as it opens; its properties of every type are made, changed, ordered and deleted from the panel, a heading and a row.');
});
