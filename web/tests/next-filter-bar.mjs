import assert from 'node:assert/strict';
import { AxeBuilder } from '@axe-core/playwright';
import { eventually, focusIn, signIn, withNextFixture } from './fixture.mjs';
import { seedDatabase } from './database-seed.mjs';

// The filter bar of a database (spec 035, slice 5, T027 to T031): a filter and
// a sort of one's own that another person does not see, Reset and Save for
// everyone, a filter without a value and what saving makes of it, a quick
// filter, every condition of every type in words, one the bar cannot change,
// the toolbar's button, the lock, a reader, the keyboard, and a phone.

const VIEWS = [
  { id: 'all', name: 'All', type: 'table' },
  { id: 'quick', name: 'Quick', type: 'table', quickFilters: ['kind', 'step', 'check'] },
  { id: 'range', name: 'Range', type: 'table', filters: [{ property: 'due', op: 'gt', value: 'today-7d' }] },
  {
    id: 'odd',
    name: 'Odd',
    type: 'table',
    // Not offered for a tick box; and a property that never was.
    filters: [{ property: 'check', op: 'gt', value: 'a' }, { property: 'hours', op: 'gt', value: '1' }],
  },
  { id: 'second', name: 'Second', type: 'table' },
];

await withNextFixture(async ({ browser, base, owner }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US' });
  await (await signIn(context, base, owner)).close();
  const api = async (method, path, data) => {
    const r = await context.request.fetch(base + path, { method, data });
    assert(r.ok(), `${method} ${path}: HTTP ${r.status()} ${await r.text()}`);
    return r.json();
  };
  const me = (await api('GET', '/api/me')).user;
  const ws = (await api('GET', '/api/workspaces'))[0];
  const { tasks, schema } = await seedDatabase(api, { workspaceId: ws.id, person: me.id, views: VIEWS });
  const url = `${base}/p/${tasks.id}`;
  const viewNow = async (id) => (await api('GET', `/api/collections/${tasks.id}`)).views.find((v) => v.id === id);
  const mineNow = async (id) => (await api('GET', `/api/collections/${tasks.id}/personal`)).states[id] ?? null;

  const errors = [];
  const newPage = async (from = context) => {
    const p = await from.newPage();
    p.setDefaultTimeout(10000);
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(url);
    return p;
  };
  const eventuallyIs = async (read, want, why) => {
    const same = async () => JSON.stringify(await read()) === JSON.stringify(want);
    await eventually(same).catch(async () => assert.deepEqual(await read(), want, why));
  };
  const axe = async (p, what) => {
    const { violations } = await new AxeBuilder({ page: p }).analyze();
    const bad = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    assert.deepEqual(bad.map((v) => `${v.id}: ${v.nodes[0].target}`), [], `axe: ${what}`);
  };
  const names = (p) => async () => (await p.locator('tr[data-row] a[href^="/p/"]').allTextContents()).sort();
  const rowsAre = (p, want, why) => eventuallyIs(names(p), [...want].sort(), why);
  const barOf = (p) => p.getByRole('group', { name: 'Filters', exact: true });
  const chip = (p, name) => barOf(p).getByRole('button', { name, exact: true });
  const chipTexts = (p) => async () => barOf(p).locator('button[aria-haspopup=dialog]:not([data-add-filter])').allTextContents();
  const toggle = (p) => p.getByRole('button', { name: /^Filter bar/ });
  const focused = (p) => () => p.evaluate(() => document.activeElement?.textContent || document.activeElement?.getAttribute('aria-label'));
  const ALL = ['Launch', 'Brochure', 'Contact page', 'Bare'];

  const page = await newPage();
  await rowsAre(page, ALL);

  // ---- A filter and a sort of one's own ----
  assert.equal(await barOf(page).count(), 0, 'a view with nothing to say shows a bar');
  await toggle(page).click();
  await barOf(page).getByRole('button', { name: 'Filter', exact: true }).click();
  await page.getByRole('combobox', { expanded: true }).fill('kin');
  await page.keyboard.press('Enter');
  const kind = page.getByRole('dialog', { name: 'Kind filter' });
  await kind.getByRole('combobox').waitFor();
  await eventuallyIs(() => page.evaluate(() => document.activeElement?.getAttribute('role')), 'combobox', 'the new filter does not take the focus');
  await rowsAre(page, ALL, 'a filter without a value hides rows');
  await kind.getByRole('option', { name: 'Website' }).click();
  await rowsAre(page, ['Launch', 'Contact page']);
  await kind.getByRole('option', { name: 'Print' }).click();
  await rowsAre(page, ['Launch', 'Contact page', 'Brochure']);
  await axe(page, 'a filter panel');
  // The condition, from inside its panel.
  await kind.getByRole('button', { name: 'Condition: is any of' }).click();
  await page.getByRole('menuitemradio', { name: 'is none of' }).click();
  await rowsAre(page, ['Bare']);
  assert.equal(await kind.isVisible(), true, 'another condition closed the panel');
  await page.keyboard.press('Escape');
  await kind.waitFor({ state: 'detached' });
  await eventuallyIs(focused(page), 'Kind is none of Website, Print', 'the focus is not back on the chip');
  await chip(page, 'Kind is none of Website, Print').click();
  await kind.getByRole('button', { name: 'Condition: is none of' }).click();
  await page.getByRole('menuitemradio', { name: 'is any of' }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Sort', exact: true }).click();
  await page.getByRole('option', { name: 'Hours' }).click();
  await eventuallyIs(() => page.locator('tr[data-row] a[href^="/p/"]').allTextContents(), ['Brochure', 'Contact page', 'Launch'], 'the sort');
  await chip(page, 'Hours lowest first').click();
  await page.getByRole('button', { name: 'highest first' }).click();
  await eventuallyIs(() => page.locator('tr[data-row] a[href^="/p/"]').allTextContents(), ['Launch', 'Contact page', 'Brochure'], 'the sort the other way');
  await page.keyboard.press('Escape');
  await eventuallyIs(() => mineNow('all'), { filters: [{ property: 'kind', op: 'is', value: '', values: ['web', 'print'] }], sort: { property: 'hours', dir: 'desc' } }, 'stored for me');
  assert.deepEqual([(await viewNow('all')).filters ?? [], (await viewNow('all')).sort ?? null], [[], null], 'a change of my own reached the view');

  // Another person, who may write.
  const colleague = { name: 'Cole League', email: 'cole@example.test', password: 'next-colleague-test-1' };
  const reader = { name: 'Rita Reader', email: 'rita@example.test', password: 'next-reader-test-1' };
  await api('POST', '/api/users', { ...colleague, workspaces: [{ id: ws.id, role: 'member' }] });
  await api('POST', '/api/users', { ...reader, workspaces: [{ id: ws.id, role: 'viewer' }] });
  const theirs = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US' });
  await (await signIn(theirs, base, colleague)).close();
  const other = await newPage(theirs);
  await rowsAre(other, ALL, 'my filter reached another person');

  // Reset, and again for everyone.
  await barOf(page).getByRole('button', { name: 'Reset' }).click();
  await rowsAre(page, ALL);
  assert.equal(await barOf(page).isVisible(), true, 'Reset took the bar away');
  await eventuallyIs(focused(page), 'Filter', 'the focus after Reset');
  await eventuallyIs(() => mineNow('all'), null, 'Reset left something stored');
  assert.equal(await barOf(page).getByRole('button', { name: 'Save for everyone' }).count(), 0, 'nothing of my own, and still a save');

  // A filter without a value: a type that can be a quick filter becomes one,
  // another stays mine and says so.
  const add = async (p, name) => {
    await barOf(p).getByRole('button', { name: 'Filter', exact: true }).click();
    await p.getByRole('option', { name, exact: true }).click();
    await p.getByRole('dialog', { name: `${name} filter` }).waitFor();
  };
  await add(page, 'Hours');
  await page.getByRole('button', { name: 'Condition: is', exact: true }).click();
  await page.getByRole('menuitemradio', { name: 'greater than' }).click();
  await page.getByRole('spinbutton', { name: 'Hours' }).fill('2.7');
  await rowsAre(page, ['Launch', 'Contact page']);
  await page.keyboard.press('Escape');
  await add(page, 'Step');
  await page.keyboard.press('Escape');
  await add(page, 'Note');
  await page.keyboard.press('Escape');
  await eventuallyIs(chipTexts(page), ['Hours greater than 2.7', 'Step', 'Note']);
  await barOf(page).getByRole('button', { name: 'Save for everyone' }).click();
  await page.getByText('Saved for everyone, except Note: without a value it cannot be a quick filter here. Only you see it.').waitFor();
  const saved = await viewNow('all');
  assert.deepEqual([saved.filters, saved.quickFilters], [[{ property: 'hours', op: 'gt', value: '2.7' }], ['step']]);
  await eventuallyIs(chipTexts(page), ['Hours greater than 2.7', 'Note', 'Step']);
  await rowsAre(other, ['Launch', 'Contact page'], 'saved for everyone, and another person does not see it');
  await eventuallyIs(chipTexts(other), ['Hours greater than 2.7', 'Step']);

  // ---- A quick filter: one's own pick, over what the view asks ----
  await chip(other, 'Step').click();
  await other.getByRole('option', { name: 'Shipped' }).click();
  await rowsAre(other, ['Contact page']);
  await other.getByRole('option', { name: 'In progress' }).click();
  await rowsAre(other, ['Launch'], 'a whole group');
  await other.keyboard.press('Escape');
  await chip(other, 'Step is In progress (group)').click();
  await other.getByRole('button', { name: 'Clear', exact: true }).click();
  await other.keyboard.press('Escape');
  await chip(other, 'Step').waitFor();
  await rowsAre(page, ['Launch', 'Contact page']);

  // ---- The toolbar's button ----
  await toggle(other).click();
  await barOf(other).waitFor({ state: 'detached' });
  await other.getByRole('button', { name: 'Filter bar: 1 on' }).waitFor();
  await other.reload();
  await other.getByRole('button', { name: 'Filter bar: 1 on' }).waitFor();
  assert.equal(await barOf(other).count(), 0, 'a hidden bar came back');
  await toggle(other).click();
  await chip(other, 'Hours greater than 2.7').waitFor();

  // ---- Leaving at once: the last change is not lost ----
  await chip(other, 'Hours greater than 2.7').click();
  await other.getByRole('button', { name: 'Remove', exact: true }).click();
  await eventuallyIs(focused(other), 'Filter', 'the focus after Remove');
  await other.reload();
  await rowsAre(other, ALL, 'a change made just before leaving is lost');
  await barOf(other).getByRole('button', { name: 'Reset' }).click();
  await rowsAre(other, ['Launch', 'Contact page']);

  // Nobody asked for the bar in this view: it showed itself, and stays.
  await other.getByRole('tab', { name: 'Range' }).click();
  await chip(other, 'Due after 7 days ago').click();
  await other.getByRole('button', { name: 'Remove', exact: true }).click();
  await rowsAre(other, ALL);
  assert.equal(await barOf(other).isVisible(), true, 'removing the last filter took the bar away');

  // ---- A new row gets what my filters ask for, typed a moment ago ----
  await page.getByRole('tab', { name: 'Second' }).click();
  await toggle(page).click();
  await add(page, 'Kind');
  await page.getByRole('option', { name: 'App' }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await eventuallyIs(async () => (await api('GET', `/api/collections/${tasks.id}/rows`)).rows?.filter((r) => r.props?.kind === 'app').length, 1, 'the new row does not have what my filter asks for');
  await page.keyboard.press('Escape');

  // ---- Every type, every condition, by the panel ----
  await page.getByRole('tab', { name: 'Range' }).click();
  await chip(page, 'Due after 7 days ago').click();
  const due = page.getByRole('dialog', { name: 'Due filter' });
  assert.equal(await due.getByRole('option', { name: /^7 days ago/ }).getAttribute('aria-selected'), 'true');
  await due.getByRole('combobox').fill('today-2w');
  await page.keyboard.press('Enter');
  await chip(page, 'Due after 2 weeks ago').waitFor();
  await due.getByRole('combobox').fill('someday');
  await due.getByText('Unknown relative day. Try today-1M.').waitFor();
  await due.getByLabel('Date', { exact: true }).fill('2030-01-01');
  await rowsAre(page, ['Brochure']);
  await due.getByRole('button', { name: 'Condition: after' }).click();
  await page.getByRole('menuitemradio', { name: 'between' }).click();
  await due.getByRole('button', { name: /^To:/ }).click();
  await due.getByLabel('Date', { exact: true }).fill('2032-01-01');
  await eventuallyIs(async () => (await mineNow('range'))?.filters, [{ property: 'due', op: 'between', value: '2030-01-01', value2: '2032-01-01' }]);
  await rowsAre(page, ['Brochure']);
  await page.keyboard.press('Escape');
  await barOf(page).getByRole('button', { name: 'Reset' }).click();
  // The conditions each type offers, and that each can be put on.
  const COUNT = { check: 4, note: 5, hours: 7, kind: 4, tags: 4, step: 6, due: 7, link: 4, who: 5, goal: 4, list: 4, files: 2, twice: 7, seen: 4 };
  await page.getByRole('tab', { name: 'Second' }).click();
  await barOf(page).getByRole('button', { name: 'Reset' }).click();
  for (const p of schema) {
    await add(page, p.name);
    const panel = page.getByRole('dialog', { name: `${p.name} filter` });
    await panel.getByRole('button', { name: /^Condition:/ }).click();
    const items = page.getByRole('menuitemradio');
    await items.first().waitFor();
    const offered = await items.allTextContents();
    assert.equal(offered.length, COUNT[p.id], `${p.name}: ${offered}`);
    await focusIn(page, '[role=menu]');
    await page.keyboard.press('Escape');
    for (const op of offered) {
      await panel.getByRole('button', { name: /^Condition:/ }).click();
      await page.getByRole('menuitemradio', { name: op, exact: true }).click();
      await panel.getByRole('button', { name: `Condition: ${op}`, exact: true }).waitFor();
    }
    await panel.getByRole('button', { name: 'Remove', exact: true }).click();
    await panel.waitFor({ state: 'detached' });
  }
  await add(page, 'Who');
  await page.getByRole('option', { name: `${owner.name} (me)` }).click();
  await rowsAre(page, ['Launch']);
  await page.keyboard.press('Escape');
  await chip(page, `Who is ${owner.name}`).waitFor();

  // ---- A slow connection ----
  await page.getByRole('tab', { name: 'Quick' }).click();
  await chip(page, 'Kind').click();
  const sent = [];
  let slow = true;
  await page.route('**/personal/quick', async (route) => {
    sent.push(route.request().postDataJSON()?.quickPicks?.kind ?? null);
    if (slow) await new Promise((r) => setTimeout(r, 1500));
    await route.continue().catch(() => {});
  });
  const pick = (name) => page.getByRole('dialog', { name: 'Kind filter' }).getByRole('option', { name }).click();
  await pick('Website');
  await eventuallyIs(() => sent, ['web']);
  await pick('App');
  // Past its delay, so it stands in the queue behind the first.
  await page.waitForTimeout(600);
  assert.deepEqual(sent, ['web'], 'the second went before the first was done');
  await pick('Print');
  slow = false;
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    delete document.visibilityState;
  });
  await page.waitForTimeout(1500);
  assert.deepEqual(sent, ['web', 'print'], 'an older pick was sent after the newest');
  slow = true;
  await pick('Website');
  await eventuallyIs(() => sent.length, 3);
  await pick('App');
  await page.waitForTimeout(600);
  await page.reload();
  await chip(page, 'Kind is App').waitFor();
  await page.unroute('**/personal/quick');

  // Saved for everyone while another view is opened: nothing of one's own is
  // left behind, and the focus stays where the person went.
  let done;
  await page.route('**/api/collections/*', async (route) => {
    if (route.request().method() === 'PUT') await new Promise((r) => (done = r));
    await route.continue();
  });
  await barOf(page).getByRole('button', { name: 'Save for everyone' }).click();
  await page.getByRole('tab', { name: 'Second' }).click();
  await eventually(async () => !!done);
  done();
  await eventuallyIs(() => mineNow('quick'), null, 'the saved view still has my own pick');
  await eventuallyIs(focused(page), 'Second', 'saving took the focus');
  await page.unroute('**/api/collections/*');
  await page.getByRole('tab', { name: 'Quick' }).click();
  await eventuallyIs(chipTexts(page), ['Kind is App', 'Kind', 'Step', 'Ready']);
  await api('PUT', `/api/collections/${tasks.id}`, { views: (await api('GET', `/api/collections/${tasks.id}`)).views.map((v) => (v.id === 'quick' ? { ...v, filters: [] } : v)) });
  await eventuallyIs(chipTexts(page), ['Kind', 'Step', 'Ready']);

  // ---- One the bar cannot change ----
  await page.getByRole('tab', { name: 'Odd' }).click();
  await chip(page, 'Ready greater than a').click();
  await page.getByText('This filter can only be removed here. It keeps working.').waitFor();
  assert.equal(await page.getByRole('button', { name: /^Condition/ }).count(), 0);
  await page.keyboard.press('Escape');
  // Changing its neighbour leaves it as it is.
  await chip(page, 'Hours greater than 1').click();
  await page.getByRole('spinbutton', { name: 'Hours' }).fill('5');
  await eventuallyIs(async () => (await mineNow('odd'))?.filters, [{ property: 'check', op: 'gt', value: 'a' }, { property: 'hours', op: 'gt', value: '5' }]);
  await page.keyboard.press('Escape');

  // ---- Locked, and a reader: only one's own ----
  await api('PUT', `/api/collections/${tasks.id}/lock`);
  await page.reload();
  await chip(page, 'Hours greater than 5').waitFor();
  assert.equal(await barOf(page).getByRole('button', { name: 'Reset' }).count(), 1);
  assert.equal(await barOf(page).getByRole('button', { name: 'Save for everyone' }).count(), 0, 'a locked view can be saved');
  await api('DELETE', `/api/collections/${tasks.id}/lock`);
  // Locked while the page did not know: refused, and mine stays.
  await page.reload();
  await chip(page, 'Hours greater than 5').waitFor();
  await page.route('**/api/collections/*', (route) => (route.request().method() === 'PUT' ? route.fulfill({ status: 409, contentType: 'application/json', body: '{"error":"locked","code":"views_locked"}' }) : route.continue()));
  await barOf(page).getByRole('button', { name: 'Save for everyone' }).click();
  await page.getByText("This database's views are locked. Unlock them to change a view.").waitFor();
  await chip(page, 'Hours greater than 5').waitFor();
  assert.equal(await barOf(page).getByRole('button', { name: 'Reset' }).count(), 1, 'a refused save dropped my change');
  await page.unroute('**/api/collections/*');
  // A change of my own that is refused says so.
  await page.route('**/personal/*', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"no"}' }));
  await barOf(page).getByRole('button', { name: 'Reset' }).click();
  await page.getByText('Your change to this view was not saved').waitFor();
  await page.unroute('**/personal/*');

  const readers = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US' });
  await (await signIn(readers, base, reader)).close();
  const reading = await newPage(readers);
  await add(reading, 'Kind');
  await reading.getByRole('option', { name: 'Website' }).click();
  await reading.keyboard.press('Escape');
  await barOf(reading).getByRole('button', { name: 'Reset' }).waitFor();
  assert.equal(await barOf(reading).getByRole('button', { name: 'Save for everyone' }).count(), 0, 'a reader may save for everyone');

  // ---- The keyboard alone ----
  await page.getByRole('tab', { name: 'Quick' }).click();
  await chip(page, 'Kind').focus();
  await page.keyboard.press('Enter');
  await page.getByRole('dialog', { name: 'Kind filter' }).waitFor();
  await page.keyboard.type('Pri');
  await page.keyboard.press('Enter');
  await rowsAre(page, ['Brochure']);
  await page.keyboard.press('Escape');
  await eventuallyIs(focused(page), 'Kind is Print');
  await page.keyboard.press('Tab');
  await eventuallyIs(focused(page), 'Step');
  await axe(page, 'the bar');

  // ---- A phone ----
  const phones = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-US', hasTouch: true, isMobile: true });
  await (await signIn(phones, base, owner)).close();
  const phone = await newPage(phones);
  await barOf(phone).waitFor();
  for (const b of await barOf(phone).getByRole('button').all()) {
    const box = await b.boundingBox();
    assert(box.height >= 44, `${await b.textContent()}: ${box.height}px high`);
  }
  assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'the page scrolls sideways');
  await chip(phone, 'Hours greater than 2.7').tap();
  const sheet = phone.getByRole('dialog', { name: 'Hours filter' });
  await sheet.getByRole('button', { name: 'Condition: greater than' }).tap();
  await phone.getByRole('menuitemradio', { name: 'less than' }).tap();
  await sheet.getByRole('spinbutton', { name: 'Hours' }).fill('2.9');
  await axe(phone, 'a sheet');
  await sheet.getByRole('button', { name: 'Save for everyone' }).waitFor();
  await sheet.getByRole('button', { name: 'Reset' }).tap();
  await sheet.waitFor({ state: 'detached' });
  await chip(phone, 'Hours greater than 2.7').waitFor();

  // Saved from the sheet: the pick is a filter now, so the sheet goes.
  await chip(phone, 'Step').tap();
  await phone.getByRole('option', { name: 'Shipped' }).tap();
  await phone.getByRole('dialog', { name: 'Step filter' }).getByRole('button', { name: 'Save for everyone' }).tap();
  await phone.getByRole('dialog').waitFor({ state: 'detached' });
  await chip(phone, 'Step is Shipped').waitFor();
  // Another database with a view of the same id has its own bar.
  await toggle(phone).tap();
  await barOf(phone).waitFor({ state: 'detached' });
  const more = await api('POST', '/api/pages', { title: 'More', type: 'collection', workspaceId: ws.id });
  await api('PUT', `/api/collections/${more.id}`, { schema: [schema[2]], views: [{ ...VIEWS[0], filters: [{ property: 'hours', op: 'is_empty', value: '' }] }] });
  await phone.goto(`${base}/p/${more.id}`);
  await chip(phone, 'Hours is empty').waitFor();

  assert.deepEqual(errors, []);
  console.log('ok — filters, sorts and quick filters of one’s own, saved for everyone or put back; every condition; the lock, a reader, the keyboard and a phone');
});
