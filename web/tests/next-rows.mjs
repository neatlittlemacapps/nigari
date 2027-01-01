import assert from 'node:assert/strict';
import { join } from 'node:path';
import { seedDatabase } from './database-seed.mjs';
import { eventually, focusIn, signIn, withNextFixture } from './fixture.mjs';

// What a person does to a database's rows from the table (spec 035, slice 8,
// T047 and T048): the row's menu, every action of it; rows moved with the
// mouse, by keyboard and from the menu, into another group too; a sort that
// steps aside for this person; sub-items nested, folded, moved and added, and
// a loop of them drawn once. With NIGARI_SHOTS=<folder> it also takes the
// pictures for the review.

await withNextFixture(async ({ browser, base, owner }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: 'en-US', deviceScaleFactor: process.env.NIGARI_SHOTS ? 2 : 1, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await signIn(context, base, owner);
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const api = async (method, path, data) => {
    const r = await context.request.fetch(base + path, { method, data });
    assert(r.ok(), `${method} ${path}: HTTP ${r.status()} ${await r.text()}`);
    return r.json();
  };
  const shot = (p, name) => process.env.NIGARI_SHOTS && p.screenshot({ path: join(process.env.NIGARI_SHOTS, `${name}.png`) });
  const ws = (await api('GET', '/api/workspaces'))[0];
  const me = (await api('GET', '/api/me')).user;
  const { tasks, schema, rows } = await seedDatabase(api, { workspaceId: ws.id, person: me.id, views: [] });
  const shown = { hidden: ['link', 'who', 'files', 'seen', 'twice', 'list', 'goal'] };
  await api('PUT', `/api/collections/${tasks.id}`, {
    schema: [...schema, { id: 'read', name: 'Seen by all', type: 'checkbox' }, { id: 'parts', name: 'Parts', type: 'relation', relationCollection: tasks.id }],
    views: [
      { id: 'all', name: 'All', type: 'table', ...shown },
      { id: 'sorted', name: 'Sorted', type: 'table', ...shown, sort: { property: 'hours', dir: 'desc' } },
      { id: 'steps', name: 'Steps', type: 'table', ...shown, groupBy: 'step', grouped: true },
      { id: 'tree', name: 'Tree', type: 'table', ...shown, subItemProp: 'parts' },
    ],
  });
  const answer = async () => (await api('GET', `/api/collections/${tasks.id}/rows?limit=100`)).rows;
  const order = async () => (await answer()).map((r) => r.title);
  const value = async (title, prop) => (await answer()).find((r) => r.title === title)?.props[prop];

  await page.goto(`${base}/p/${tasks.id}`);
  const tab = (name) => page.getByRole('tab', { name, exact: true });
  const item = (name, role = 'menuitem') => page.getByRole(role, { name, exact: typeof name === 'string' });
  const link = (name) => page.locator('main tr[data-row]').getByRole('link', { name, exact: true }).first();
  const cell = (name) => page.locator('main td[data-line]').filter({ has: page.getByRole('link', { name, exact: true }) }).first();
  const names = () => page.locator('main tr[data-row] a[href^="/p/"]').evaluateAll((all) => all.filter((a) => a.closest('td').matches('[data-cell="1"]')).map((a) => a.innerText.trim()));
  const drawn = (list, what) => eventually(async () => (await names()).join() === list).catch(async () => assert.fail(`${what}: ${await names()}`));
  const held = (list, what) => eventually(async () => (await order()).join() === list).catch(async () => assert.fail(`${what}: ${await order()}`));
  const menuFor = async (name) => {
    await link(name).click({ button: 'right' });
    await item('Open').waitFor();
  };
  const closed = () => item('Open').waitFor({ state: 'detached' });
  const box = async (name) => {
    const b = await page.locator('main tr[data-row]').filter({ has: page.getByRole('link', { name, exact: true }) }).first().boundingBox();
    return { x: b.x, top: b.y, bottom: b.y + b.height, mid: b.y + b.height / 2 };
  };
  /** By its name to a height on the page. */
  const carry = async (name, y, { picture, escape } = {}) => {
    const b = await link(name).boundingBox();
    await page.mouse.move(b.x + 10, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + 20, b.y + b.height / 2 + 10, { steps: 3 });
    await page.mouse.move(b.x + 20, typeof y === 'function' ? await y() : y, { steps: 5 });
    if (picture) await shot(page, picture);
    // The mark is in the row's cells: as a box of the row itself it made one
    // more column, and the row under the pointer stood a column off.
    const lefts = await page.locator('main tr[data-row]').evaluateAll((all) => all.map((tr) => Math.round(tr.querySelector('a').closest('td').getBoundingClientRect().left)));
    assert.equal(new Set(lefts).size, 1, `the columns stay in line: ${lefts}`);
    if (escape) await page.keyboard.press('Escape');
    await page.mouse.up();
  };

  // ---- The menu (T047) ----
  await drawn('Launch,Brochure,Contact page,Bare', 'the order by hand');
  await menuFor('Brochure');
  assert.deepEqual(
    (await page.getByRole('menuitem').allInnerTexts()).map((x) => x.split('\n')[0]),
    ['Open', 'Open in', 'Rename', 'Edit property', 'Comment', 'Add row below', 'Move', 'Add to favourites', 'Copy link', 'Duplicate', 'Share to web (read-only link)', 'Version history', 'Move to trash'],
  );
  await item('Edit property').click();
  await item('Note').waitFor();
  await shot(page, 'row-menu');
  await item('Note').click();
  await page.locator('main textarea, main input[type=text]').first().waitFor();
  await page.keyboard.type('Two folds');
  await page.keyboard.press('Control+Enter');
  await page.keyboard.press('Enter');
  await eventually(async () => (await value('Brochure', 'note'))?.startsWith('Two folds'));
  await page.keyboard.press('Escape');

  await menuFor('Brochure');
  await item('Add to favourites').click();
  await eventually(async () => (await api('GET', '/api/favorites')).includes(rows.Brochure.id));
  await closed();
  await menuFor('Brochure');
  await item('Remove from favourites').click();
  await eventually(async () => !(await api('GET', '/api/favorites')).includes(rows.Brochure.id));
  await closed();
  await menuFor('Brochure');
  await item('Copy link').click();
  await eventually(async () => (await page.evaluate(() => navigator.clipboard.readText())) === `${base}/p/${rows.Brochure.id}`);
  await closed();

  // Open in a side peek, comment, and close again.
  await menuFor('Brochure');
  await item('Open in').click();
  await item('Side peek').click();
  await page.getByRole('button', { name: 'Open as full page' }).waitFor();
  assert.equal(await page.locator('tr[data-open]').count(), 1);
  await page.getByRole('button', { name: 'Close', exact: true }).first().click();
  await page.getByRole('button', { name: 'Open as full page' }).waitFor({ state: 'detached' });
  await menuFor('Launch');
  await item('Comment').click();
  await focusIn(page, 'textarea, [contenteditable=true]');
  await shot(page, 'row-comment');
  await page.keyboard.type('Looks good');
  await page.keyboard.press('Control+Enter');
  await eventually(async () => (await api('GET', `/api/pages/${rows.Launch.id}/comments`)).length === 1);
  await page.goto(`${base}/p/${tasks.id}`);

  // A row below another, named as it comes; a copy; the trash and back.
  await menuFor('Launch');
  await item('Add row below').click();
  await focusIn(page, 'tr[data-row] input');
  await page.keyboard.type('Poster');
  await page.keyboard.press('Enter');
  await drawn('Launch,Poster,Brochure,Contact page,Bare', 'right below it');
  await held('Launch,Poster,Brochure,Contact page,Bare', 'on the server too');
  await cell('Poster').focus();
  await page.keyboard.press('Shift+F10');
  await item('Move to trash').click();
  await page.getByText('“Poster” is in the trash.').waitFor();
  await focusIn(page, 'main table'); // not lost with the row
  await drawn('Launch,Brochure,Contact page,Bare', 'gone');
  await shot(page, 'row-trash');
  await page.getByRole('button', { name: 'Undo' }).click();
  await drawn('Launch,Poster,Brochure,Contact page,Bare', 'back where it was');
  await page.getByText('“Poster” is in the trash.').waitFor({ state: 'detached' });
  // Undo in another view by then: that view stays as it is.
  await menuFor('Poster');
  await item('Move to trash').click();
  await page.getByText('“Poster” is in the trash.').waitFor();
  await tab('Sorted').click();
  await eventually(async () => (await names())[1] === 'Contact page');
  const asked = [];
  const listen = (r) => new URL(r.url()).pathname.endsWith('/rows') && asked.push(new URL(r.url()).searchParams.get('sort'));
  page.on('request', listen);
  await page.getByRole('button', { name: 'Undo' }).click();
  await eventually(async () => (await names()).includes('Poster'));
  page.off('request', listen);
  assert(asked.length && asked.every(Boolean), `it asks for this view's rows, not the other's: ${asked}`);
  assert.equal((await names())[1], 'Contact page', 'still sorted');
  await tab('All').click();
  await drawn('Launch,Poster,Brochure,Contact page,Bare', 'all of them again');
  // A second checkbox is ticked from the menu.
  await menuFor('Poster');
  await item('Edit property').click();
  await item('Seen by all', 'menuitemcheckbox').click();
  await eventually(async () => (await value('Poster', 'read')) === true);
  // No clipboard, as on a plain http address: it says so.
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true }));
  await menuFor('Poster');
  await item('Copy link').click();
  await page.getByText('The link could not be copied.').waitFor();
  await page.getByRole('button', { name: 'Dismiss' }).click();
  await menuFor('Bare');
  await item('Duplicate').click();
  await eventually(async () => (await names()).length === 6);
  const copy = (await answer()).find((r) => !['Launch', 'Poster', 'Brochure', 'Contact page', 'Bare'].includes(r.title) || (r.title === 'Bare' && r.id !== rows.Bare.id));
  await api('DELETE', `/api/pages/${copy.id}`);
  await drawn('Launch,Poster,Brochure,Contact page,Bare', 'the copy gone');

  // ---- Moving a row (T048) ----
  await carry('Launch', (await box('Contact page')).bottom - 4, { escape: true });
  await drawn('Launch,Poster,Brochure,Contact page,Bare', 'called off');
  // Let go over its own name after Escape: that click does not open it.
  const grip = await link('Launch').boundingBox();
  await page.mouse.move(grip.x + 10, grip.y + 5);
  await page.mouse.down();
  await page.mouse.move(grip.x + 14, grip.y + 16, { steps: 3 });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  await page.mouse.move(grip.x + 10, grip.y + 5);
  await page.mouse.up();
  await page.waitForTimeout(100);
  assert.equal(new URL(page.url()).pathname, `/p/${tasks.id}`, 'a drag does not open the row');
  await carry('Launch', (await box('Contact page')).bottom - 4, { picture: 'row-drag' });
  await drawn('Poster,Brochure,Contact page,Launch,Bare', 'dragged down');
  await held('Poster,Brochure,Contact page,Launch,Bare', 'and kept');
  assert.equal(await page.locator('[data-lifted], [data-drop-above], [data-drop-below]').count(), 0, 'no mark stays');
  assert.equal(new URL(page.url()).pathname, `/p/${tasks.id}`);
  await cell('Launch').focus();
  await page.keyboard.press('Control+Shift+ArrowUp');
  await page.keyboard.press('Control+Shift+ArrowUp');
  await drawn('Poster,Launch,Brochure,Contact page,Bare', 'two up by keyboard');
  assert(await cell('Launch').evaluate((el) => el === document.activeElement), 'the focus stays on it');
  await held('Poster,Launch,Brochure,Contact page,Bare', 'both kept');
  await menuFor('Bare');
  await item('Move').click();
  assert.equal(await item(/^Move down/).getAttribute('aria-disabled'), 'true', 'the last');
  await item(/^Move up/).click();
  await drawn('Poster,Launch,Brochure,Bare,Contact page', 'from the menu');

  // In a sorted view the sort steps aside, for this person alone.
  await tab('Sorted').click();
  await eventually(async () => (await names())[0] === 'Launch' && (await names())[1] === 'Contact page');
  await carry('Launch', async () => (await box('Contact page')).bottom - 4);
  await drawn('Poster,Brochure,Bare,Contact page,Launch', 'the order by hand, and moved');
  assert.deepEqual((await api('GET', `/api/collections/${tasks.id}`)).views.find((v) => v.id === 'sorted').sort, { property: 'hours', dir: 'desc' }, 'everyone else keeps it');
  await page.getByRole('button', { name: 'Reset' }).click();
  await eventually(async () => (await names())[0] === 'Launch');
  await cell('Launch').focus();
  await page.keyboard.press('Control+Shift+ArrowUp');
  await drawn('Poster,Brochure,Bare,Launch,Contact page', 'by keyboard: from its place in the order by hand');
  await page.getByRole('button', { name: 'Reset' }).click();
  await eventually(async () => (await names())[0] === 'Launch');
  // Let go within the first move: the rows are still in the sorted order, and
  // their places mean nothing.
  const placed = await order();
  const quick = await link('Launch').boundingBox();
  await page.mouse.move(quick.x + 10, quick.y + 5);
  await page.mouse.down();
  await page.evaluate(([x, y]) => {
    window.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointerup', { clientX: x, clientY: y, bubbles: true }));
  }, [quick.x + 10, (await box('Contact page')).bottom - 4]);
  await page.mouse.up();
  await page.waitForTimeout(400);
  assert.deepEqual(await order(), placed, 'a flick in a sorted view moves nothing');
  await page.getByRole('button', { name: 'Reset' }).click();

  // Into another group, with its value; onto an empty or folded one as well.
  await tab('Steps').click();
  const group = (name) => page.locator('main tr[data-in]:not([data-row]):not([data-foot])').filter({ hasText: name });
  await group('Shipped').waitFor();
  // Refused, neither its place nor its value changes.
  await page.route('**/place', (r) => r.fulfill({ status: 409, json: { error: 'no such place' } }), { times: 1 });
  await carry('Launch', (await box('Contact page')).top + 4);
  await page.getByText('no such place').waitFor();
  assert.equal(await value('Launch', 'step'), 'doing');
  await page.getByRole('button', { name: 'Dismiss' }).click();
  await carry('Launch', (await box('Contact page')).top + 4, { picture: 'row-drag-group' });
  await eventually(async () => (await value('Launch', 'step')) === 'done');
  await eventually(async () => {
    const o = await order();
    return o.indexOf('Launch') === o.indexOf('Contact page') - 1;
  });
  await group('Next').getByRole('button').first().click();
  await eventually(async () => !(await names()).includes('Brochure'));
  const next = await group('Next').boundingBox();
  await carry('Contact page', next.y + next.height / 2);
  await eventually(async () => (await value('Contact page', 'step')) === 'todo');
  await group('Next').getByRole('button').first().click();

  // ---- Sub-items ----
  await api('PATCH', `/api/pages/${rows.Launch.id}`, { propsPatch: { parts: [rows.Brochure.id, rows['Contact page'].id] } });
  await api('PATCH', `/api/pages/${rows.Brochure.id}`, { propsPatch: { parts: [rows.Bare.id] } });
  await tab('Tree').click();
  await drawn('Poster,Launch,Brochure,Bare,Contact page', 'under their rows');
  const level = (name) => page.locator('main tr[data-row]').filter({ has: page.getByRole('link', { name, exact: true }) }).first().getAttribute('aria-level');
  assert.deepEqual([await level('Launch'), await level('Brochure'), await level('Bare')], ['1', '2', '3']);
  await shot(page, 'sub-items');
  await cell('Launch').focus();
  await page.keyboard.press('Space');
  await drawn('Poster,Launch', 'folded with Space');
  await page.keyboard.press('Space');
  await drawn('Poster,Launch,Brochure,Bare,Contact page', 'and open again');
  await cell('Brochure').getByTitle('Sub-items of Brochure').click();
  await drawn('Poster,Launch,Brochure,Contact page', 'folded with the arrow');
  await cell('Brochure').getByTitle('Sub-items of Brochure').click();

  // Among its own row's sub-items, never out of them.
  await carry('Contact page', (await box('Poster')).top + 2);
  await drawn('Poster,Launch,Brochure,Bare,Contact page', 'a sub-item stays under its row');
  await carry('Contact page', (await box('Brochure')).top + 4);
  await drawn('Poster,Launch,Contact page,Brochure,Bare', 'above its sibling');
  await eventually(async () => (await value('Launch', 'parts')).join() === [rows['Contact page'].id, rows.Brochure.id].join());
  await menuFor('Contact page');
  await item('Add sub-item').click();
  await focusIn(page, 'tr[data-row] input');
  await page.keyboard.type('Form');
  await page.keyboard.press('Enter');
  await drawn('Poster,Launch,Contact page,Form,Brochure,Bare', 'a new sub-item');
  // It cannot be linked: no stray row stays at the top.
  await page.route(`**/api/pages/${rows['Contact page'].id}`, (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 500, json: { error: 'try later' } }) : r.fallback()));
  await menuFor('Contact page');
  await item('Add sub-item').click();
  await page.getByText('try later').waitFor();
  await page.unroute(`**/api/pages/${rows['Contact page'].id}`);
  await eventually(async () => (await order()).length === 6);
  await drawn('Poster,Launch,Contact page,Form,Brochure,Bare', 'no stray row');
  await page.getByRole('button', { name: 'Dismiss' }).click();
  await menuFor('Form');
  await item('Add row below').click();
  await focusIn(page, 'tr[data-row] input');
  await page.keyboard.type('Map');
  await page.keyboard.press('Enter');
  await drawn('Poster,Launch,Contact page,Form,Map,Brochure,Bare', 'a sibling of it');
  // Somebody links another while the menu is open: the move keeps it.
  await menuFor('Map');
  await item('Move').click();
  const goes = item(/^Move up/);
  await goes.waitFor();
  const linked = await value('Contact page', 'parts');
  await api('PATCH', `/api/pages/${rows['Contact page'].id}`, { propsPatch: { parts: [...linked, rows.Bare.id] } });
  await drawn('Poster,Launch,Contact page,Form,Map,Bare,Brochure,Bare', 'linked meanwhile');
  await goes.click();
  await eventually(async () => (await value('Contact page', 'parts')).join() === [linked[1], linked[0], rows.Bare.id].join());
  await api('PATCH', `/api/pages/${rows['Contact page'].id}`, { propsPatch: { parts: linked } });
  await drawn('Poster,Launch,Contact page,Form,Map,Brochure,Bare', 'as before');

  // A loop: every row is still there, none under itself.
  await api('PATCH', `/api/pages/${rows.Bare.id}`, { propsPatch: { parts: [rows.Launch.id] } });
  await eventually(async () => new Set(await names()).size === 7 && (await names()).filter((n) => n === 'Launch').length === 1);
  await api('PATCH', `/api/pages/${rows.Bare.id}`, { propsPatch: { parts: [] } });

  // ---- Held at the edge of the screen, the page scrolls ----
  for (let i = 0; i < 40; i++) await api('POST', '/api/pages', { parentId: tasks.id, title: `Extra ${i}` });
  await tab('All').click();
  await eventually(async () => (await names()).length === 47);
  const far = await link('Poster').boundingBox();
  await page.mouse.move(far.x + 10, far.y + 8);
  await page.mouse.down();
  await page.mouse.move(far.x + 10, 855, { steps: 5 });
  await eventually(() => page.evaluate(() => window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 1));
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await page.evaluate(() => window.scrollTo(0, 0));
  for (const r of (await answer()).filter((x) => x.title.startsWith('Extra'))) await api('DELETE', `/api/pages/${r.id}`);
  await tab('Tree').click();
  await drawn('Poster,Launch,Contact page,Form,Map,Brochure,Bare', 'without them');

  // ---- A phone ----
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'en-US', deviceScaleFactor: 2, storageState: await context.storageState() });
  const small = await phone.newPage();
  small.setDefaultTimeout(8000);
  small.on('pageerror', (e) => errors.push(e.message));
  await small.goto(`${base}/p/${tasks.id}`);
  await small.getByRole('button', { name: 'View: Tree' }).waitFor(); // the view last open
  const row = (name) => small.getByRole('menuitem', { name, exact: typeof name === 'string' });
  await small.getByRole('button', { name: 'Row actions: Launch' }).click();
  await row('Edit property').waitFor();
  await shot(small, 'phone-row-menu');
  await row('Move').click();
  assert((await order()).indexOf('Launch') > (await order()).indexOf('Poster'));
  await row(/^Move up/).click();
  await eventually(async () => (await order()).indexOf('Launch') < (await order()).indexOf('Poster'));
  // An empty value, which a phone's row leaves out, is edited from here.
  await small.getByRole('button', { name: 'Row actions: Bare' }).click();
  await row('Edit property').click();
  await row('Kind').click();
  await small.getByRole('dialog', { name: 'Kind' }).getByText('Website').click();
  await eventually(async () => (await value('Bare', 'kind')) === 'web');
  await small.keyboard.press('Escape');
  await small.getByRole('button', { name: /^View: / }).click();
  await small.getByRole('menuitemradio', { name: 'Tree' }).click();
  await small.getByText('Part of Launch').first().waitFor();
  await shot(small, 'phone-sub-items');
  assert.equal(await small.evaluate(() => document.documentElement.scrollWidth), 390, 'nothing wider than the phone');

  assert.deepEqual(errors, []);
  console.log('ok: rows, their menu, their order and their sub-items');
});
