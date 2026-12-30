import assert from 'node:assert/strict';
import { join } from 'node:path';
import { seedDatabase, TABLE_VIEWS } from './database-seed.mjs';
import { eventually, focusIn, signIn, withNextFixture } from './fixture.mjs';

// A database's views and the columns of one (spec 035, slice 8, T045 and
// T046): made, named, set, moved and removed from their tabs, locked for
// everyone; columns moved, sized and hidden with the mouse, from the heading's
// menu and by keyboard, in that view alone. With NIGARI_SHOTS=<folder> it also
// takes the pictures for the review.

await withNextFixture(async ({ browser, base, owner }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: 'en-US', deviceScaleFactor: process.env.NIGARI_SHOTS ? 2 : 1 });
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
  const { tasks, schema } = await seedDatabase(api, { workspaceId: ws.id, person: me.id, views: TABLE_VIEWS.map((v) => (v.id === 'board' ? { id: 'later', name: 'Later', type: 'form', dateProp: 'due' } : v)) });
  // A second relation, of the database to itself: what sub-items hang in.
  await api('PUT', `/api/collections/${tasks.id}`, { schema: [...schema, { id: 'parts', name: 'Parts', type: 'relation', relationCollection: tasks.id }] });
  const views = async () => (await api('GET', `/api/collections/${tasks.id}`)).views;
  const stored = async (id) => (await views()).find((v) => v.id === id);
  const saved = (id, test, what) => eventually(async () => test(await stored(id))).catch(async () => assert.fail(`${what}: ${JSON.stringify(await stored(id))}`));

  await page.goto(`${base}/p/${tasks.id}`);
  const tab = (name) => page.getByRole('tab', { name, exact: true });
  const item = (name, role = 'menuitem') => page.getByRole(role, { name, exact: typeof name === 'string' });
  const heads = () => page.locator('th[data-column]').evaluateAll((all) => all.map((h) => h.innerText.trim()));
  const head = (name) => page.getByRole('columnheader', { name, exact: true });

  // ---- A tab's menu (T045) ----
  await tab('All').click();
  await item('Rename').waitFor();
  assert.deepEqual(
    (await page.getByRole('menuitem').allInnerTexts()).map((x) => x.split('\n')[0]),
    ['Rename', 'Layout', 'Properties', 'Open rows in', 'Quick filters', 'Sub-items', 'Move left', 'Move right', 'Lock views', 'Remove view'],
  );
  assert.equal(await item('Move left').getAttribute('aria-disabled'), 'true', 'the first view cannot go further left');
  // Its properties: several ticks, the menu staying open.
  await item(/^Properties/).click();
  await shot(page, 'view-menu');
  await item('Note', 'menuitemcheckbox').click();
  await item('Link', 'menuitemcheckbox').click();
  await saved('all', (v) => ['note', 'link'].every((p) => v.hidden?.includes(p)), 'two properties hidden');
  assert.equal(await item('Note', 'menuitemcheckbox').getAttribute('aria-checked'), 'false');
  assert(!(await heads()).includes('Note'));
  assert(!(await stored('web')).hidden?.length, 'this view alone (FR-013)');
  await item('Show all').click();
  await saved('all', (v) => !v.hidden?.length, 'all shown');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await item('Rename').waitFor({ state: 'detached' });
  await focusIn(page, '[role=tab]');

  // By keyboard: a second press on the open tab, and Shift+F10.
  await page.keyboard.press('Enter');
  await item(/^Open rows in/).click();
  await item('Side peek', 'menuitemradio').click();
  await saved('all', (v) => v.openIn === 'side_peek', 'rows open beside');
  await item('Rename').waitFor({ state: 'detached' });
  await focusIn(page, '[role=tab]');
  await page.keyboard.press('Shift+F10');
  await item(/^Quick filters/).click();
  await item('Kind', 'menuitemcheckbox').click();
  await saved('all', (v) => v.quickFilters?.includes('kind'), 'a quick filter');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /^Kind/ }).first().waitFor();

  // ---- A new view, named as it opens ----
  await page.getByRole('button', { name: 'New view' }).click();
  await item('Table').waitFor();
  assert.deepEqual(await page.getByRole('menuitem').allInnerTexts(), ['Table', 'Board', 'List', 'Gallery', 'Calendar', 'Timeline', 'Chart', 'Form'], 'the kinds a new view can be');
  await item('Table').click();
  await tab('Table').waitFor();
  await focusIn(page, '[role=dialog] input');
  await shot(page, 'new-view');
  await page.keyboard.type('Everything');
  await page.keyboard.press('Enter');
  await page.getByRole('tab', { name: 'Everything', selected: true }).waitFor();
  await eventually(async () => (await views()).some((v) => v.name === 'Everything' && v.type === 'table'));
  await eventually(async () => (await heads()).length > 5);

  // Moved, and removed after a question; the focus stays with the tabs.
  await tab('Everything').click();
  await item('Move left').click();
  await eventually(async () => (await views()).map((v) => v.name).join() === 'All,Web only,By hours,Everything,Later');
  await item('Rename').waitFor({ state: 'detached' });
  // A form has nothing about rows, and keeps what it was set to as another kind.
  await tab('Later').click({ button: 'right' });
  await item('Remove view').waitFor();
  assert.deepEqual((await page.getByRole('menuitem').allInnerTexts()).map((x) => x.split('\n')[0]), ['Rename', 'Layout', 'Properties', 'Move left', 'Move right', 'Lock views', 'Remove view']);
  await page.keyboard.press('Escape');
  await item('Rename').waitFor({ state: 'detached' });
  await tab('Everything').click();
  await item('Remove view').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('alertdialog').waitFor({ state: 'detached' });
  assert.equal((await views()).length, 5);
  await tab('Everything').click();
  await item('Remove view').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Remove view' }).click();
  await eventually(async () => (await views()).length === 4);
  await page.getByRole('tab', { selected: true }).waitFor();
  await focusIn(page, '[role=tab]');
  assert.equal((await stored('later')).dateProp, 'due', 'a form lost what it was set to as another kind (FR-014)');

  // ---- Columns (T046) ----
  await tab('By hours').click();
  await eventually(async () => (await heads()).slice(0, 4).join() === 'Name,Step,Hours,Kind');
  const middle = async (name) => {
    const b = await head(name).boundingBox();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2, right: b.x + b.width, width: b.width };
  };
  const drag = async (from, to, { drop = true, name } = {}) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move((from.x + to.x) / 2, to.y, { steps: 4 });
    await page.mouse.move(to.x, to.y, { steps: 4 });
    if (name) await shot(page, name);
    if (!drop) await page.keyboard.press('Escape');
    await page.mouse.up();
  };
  const [step, kind] = [await middle('Step'), await middle('Kind')];
  await drag(step, { x: kind.right - 6, y: kind.y }, { drop: false });
  assert.deepEqual((await heads()).slice(0, 4), ['Name', 'Step', 'Hours', 'Kind'], 'Escape calls it off');
  assert.equal(await page.getByRole('menuitem').count(), 0, 'a drag opens no menu');
  await drag(step, { x: kind.right - 6, y: kind.y }, { name: 'column-drag' });
  await eventually(async () => (await heads()).slice(0, 4).join() === 'Name,Hours,Kind,Step');
  await saved('sorted', (v) => v.colOrder.filter((p) => ['step', 'hours', 'kind'].includes(p)).join() === 'hours,kind,step', 'the order');
  assert.equal((await stored('all')).colOrder, undefined, 'another view keeps its order');
  assert.equal(await page.getByRole('menuitem').count(), 0, 'nor does the click that ends it');

  // Its edge, for the width; twice for the usual one.
  const hours = await middle('Hours');
  await drag({ x: hours.right - 3, y: hours.y }, { x: hours.right + 57, y: hours.y });
  await saved('sorted', (v) => Math.abs(v.colWidths?.hours - (hours.width + 60)) <= 1, 'the width');
  assert(Math.abs((await middle('Hours')).width - hours.width - 60) <= 1, 'drawn as wide');
  assert(Math.abs((await middle('Hours')).x - (hours.x + 30)) <= 1, 'the edge was under the pointer');
  const wide = await middle('Hours');
  await page.mouse.dblclick(wide.right - 3, wide.y);
  await saved('sorted', (v) => v.colWidths?.hours === undefined, 'the usual width');

  // By keyboard: Shift+arrows on the heading; its menu moves and hides it.
  await head('Hours').focus();
  const before = await middle('Hours');
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Shift+ArrowRight');
  await saved('sorted', (v) => v.colWidths?.hours === Math.round(before.width) + 32, 'two steps wider');
  await page.keyboard.press('Shift+F10');
  await shot(page, 'column-menu');
  await item('Move right').click();
  await eventually(async () => (await heads()).slice(0, 4).join() === 'Name,Kind,Hours,Step');
  await focusIn(page, 'th[data-column=hours]');
  await page.keyboard.press('Shift+F10');
  await item('Hide in this view').click();
  await eventually(async () => !(await heads()).includes('Hours'));
  await focusIn(page, 'th[data-column=step]');
  await saved('sorted', (v) => v.hidden.includes('hours') && v.hidden.includes('files'), 'hidden, the others too');

  // ---- The lock (FR-013) ----
  await page.getByRole('tab', { selected: true }).click();
  await item('Lock views').click();
  const locked = page.getByRole('button', { name: 'Locked' });
  await locked.click();
  await page.getByRole('dialog', { name: 'The views are locked' }).waitFor();
  await page.getByText(/^Locked by Ann Writer on /).waitFor();
  await shot(page, 'locked');
  assert((await api('GET', `/api/collections/${tasks.id}`)).viewsLocked, 'locked on the server');
  await page.keyboard.press('Escape');
  assert.equal(await page.getByRole('button', { name: 'New view' }).count(), 0);
  await page.getByRole('tab', { selected: true }).click();
  await page.getByRole('tab', { selected: true }).click({ button: 'right' });
  assert.equal(await page.getByRole('menuitem').count(), 0, 'no tab has a menu');
  await head('Kind').focus();
  await page.keyboard.press('Shift+F10');
  assert.deepEqual(await page.getByRole('menuitem').allInnerTexts(), ['Rename', 'Edit property', 'Duplicate property', 'Delete property'], 'the property itself can still be changed');
  await page.keyboard.press('Escape');
  await item('Rename').waitFor({ state: 'detached' });
  assert.equal(await page.locator('[data-edge]').count(), 0, 'no edge to drag');
  await locked.click();
  await page.getByRole('button', { name: 'Unlock views' }).click();
  await page.getByRole('button', { name: 'New view' }).waitFor();
  await focusIn(page, '[role=tab]');

  // ---- A phone: one button, and its sheets ----
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'en-US', deviceScaleFactor: 2, storageState: await context.storageState() });
  const small = await phone.newPage();
  small.setDefaultTimeout(8000);
  small.on('pageerror', (e) => errors.push(e.message));
  await small.goto(`${base}/p/${tasks.id}`);
  const button = small.getByRole('button', { name: /^View: / });
  const row = (name, role = 'menuitem') => small.getByRole(role, { name, exact: typeof name === 'string' });
  await button.click();
  await row('New view').waitFor();
  await shot(small, 'phone-views');
  await row(/^Settings of/).click();
  await row(/^Properties/).waitFor();
  await shot(small, 'phone-view-settings');
  await row('Back').click();
  await row('New view').waitFor();
  await row(/^Settings of/).click();
  await row(/^Open rows in/).click();
  await row('Center peek', 'menuitemradio').click();
  await eventually(async () => (await views()).some((v) => v.openIn === 'center_peek'));
  await button.click();
  await row('New view').click();
  await row('Table').click();
  await small.getByRole('dialog', { name: 'Rename view' }).getByRole('textbox').fill('On the go, with a name that is wider than a phone');
  await small.getByRole('button', { name: 'Done' }).click();
  await small.getByRole('button', { name: /^View: On the go/ }).waitFor();
  await eventually(async () => (await views()).some((v) => v.name.startsWith('On the go')));
  // Its name is cut off in the sheet, which stays as wide as the screen.
  await button.click();
  await row(/^Settings of/).click();
  await row(/^Properties/).waitFor();
  await row('Back').click();
  await row('New view').waitFor();
  assert.equal(await small.evaluate(() => document.documentElement.scrollWidth), 390, 'nothing wider than the phone');

  assert.deepEqual(errors, []);
  console.log('ok: views and their columns');
});
