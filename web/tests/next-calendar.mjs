import assert from 'node:assert/strict';
import { join } from 'node:path';
import { AxeBuilder } from '@axe-core/playwright';
import { eventually, focusIn, signIn, withNextFixture } from './fixture.mjs';
import { seedDatabase } from './database-seed.mjs';

// The calendar of the new frontend (spec 036, slice 6, T030 to T033): a row
// dragged to another day, moved by keyboard and from its menu, one added on a
// day, a day with more than fits, rows without a date, the first day of the
// week and the months in which the clocks change, a database without a date, a
// refused move, a reader, a phone, and all of it in a document. The time
// stored behind a day stays. With NIGARI_SHOTS=<folder> it also takes the
// pictures for the review.

const VIEWS = [
  { id: 'cal', name: 'Month', type: 'calendar', dateProp: 'due' },
  { id: 'web', name: 'Web month', type: 'calendar', dateProp: 'due', filters: [{ property: 'kind', op: 'is', value: 'web' }] },
  { id: 'all', name: 'All', type: 'table' },
  // Grouped as a table was; a calendar has no groups, and they are kept.
  { id: 'kept', name: 'Kept', type: 'calendar', grouped: true, groupBy: 'step' },
  { id: 'one', name: 'One day', type: 'calendar', dateProp: 'due', filters: [{ property: 'due', op: 'is', value: '2026-12-24' }] },
];
const NOW = new Date('2026-12-21T10:00:00Z');

await withNextFixture(async ({ browser, base, owner }) => {
  const scale = process.env.NIGARI_SHOTS ? 2 : 1;
  // A place where the clocks change.
  const wide = { viewport: { width: 1280, height: 1000 }, locale: 'en-US', timezoneId: 'Europe/Brussels' };
  const context = await browser.newContext({ ...wide, deviceScaleFactor: scale });
  await (await signIn(context, base, owner)).close();
  await context.clock.setFixedTime(NOW);
  const api = async (method, path, data) => {
    const r = await context.request.fetch(base + path, { method, data });
    assert(r.ok(), `${method} ${path}: HTTP ${r.status()} ${await r.text()}`);
    return r.json();
  };
  const me = (await api('GET', '/api/me')).user;
  const ws = (await api('GET', '/api/workspaces'))[0];
  const { tasks, rows, schema } = await seedDatabase(api, { workspaceId: ws.id, person: me.id, views: VIEWS });
  const date = (title, due) => api('PATCH', `/api/pages/${rows[title].id}`, { propsPatch: { due } });
  await date('Launch', '2026-12-21');
  await date('Brochure', '2026-12-24T09:30');
  await date('Contact page', '2026-12-24');
  for (const [title, step] of [['Order cards', 'todo'], ['Send papers', 'doing'], ['Call Rita', 'done']]) rows[title] = await api('POST', '/api/pages', { parentId: tasks.id, title, props: { due: '2026-12-24', step } });
  // No calendar has it: listed with those that have none.
  rows.Odd = await api('POST', '/api/pages', { parentId: tasks.id, title: 'Odd', props: { due: '2026-02-31' } });
  const doc = await api('POST', '/api/pages', { title: 'Plan', workspaceId: ws.id });
  await api('PATCH', `/api/pages/${doc.id}`, {
    content: { format: 'plate', blocks: [{ type: 'p', id: 'above', children: [{ text: 'Above' }] }, { type: 'database', id: 'db', collectionId: tasks.id, local: JSON.stringify({ v: 2, viewId: 'own', views: [{ id: 'own', name: 'Ours', type: 'calendar', dateProp: 'due' }] }), children: [{ text: '' }] }] },
  });

  const errors = [];
  const watch = (p) => {
    p.setDefaultTimeout(10000);
    p.on('pageerror', (e) => errors.push(e.message));
    return p;
  };
  const is = async (read, want, why) => {
    const same = async () => JSON.stringify(await read()) === JSON.stringify(want);
    await eventually(same).catch(async () => assert.deepEqual(await read(), want, why));
  };
  const due = async (title) => (await api('GET', `/api/pages/${rows[title].id}`)).props.due ?? null;
  const stored = (title, want) => is(() => due(title), want, `${title}: its date`);
  const axe = async (p, what) => {
    const { violations } = await new AxeBuilder({ page: p }).exclude('[data-base-ui-focus-guard]').analyze();
    assert.deepEqual(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes[0].target}`), [], `axe: ${what}`);
  };
  const shot = async (p, name) => {
    if (!process.env.NIGARI_SHOTS) return;
    for (const colorScheme of ['dark', 'light']) {
      await p.emulateMedia({ colorScheme });
      // The buttons' colours fade over.
      await new Promise((r) => setTimeout(r, 400));
      await p.screenshot({ path: join(process.env.NIGARI_SHOTS, `${name}${colorScheme === 'dark' ? '-dark' : ''}.png`) });
    }
  };
  const monthOf = (p, view) => p.getByRole('table', { name: `Tasks: ${view}`, exact: true });
  const cell = (box, day) => box.locator(`[data-day="${day}"]`);
  const entry = (box, title) => box.locator('[data-row]').filter({ hasText: title });
  const on = (box, day) => () => cell(box, day).locator('a').allInnerTexts();
  const heading = (p) => () => p.getByRole('heading', { level: 2, name: /^[A-Z][a-z]+ \d{4}$/ }).innerText();
  const open = (p, name) => p.getByRole('tab', { name, exact: true }).click();
  const focused = (p, title) => focusIn(p, `a[href="/p/${rows[title].id}"]`);
  const made = async (title) => (await api('GET', `/api/collections/${tasks.id}/rows?limit=1000`)).rows.find((r) => r.title === title);

  // ---- A month ----
  const page = watch(await context.newPage());
  const fetched = [];
  page.on('request', (r) => fetched.push(r.url()));
  const chunk = (name) => fetched.some((u) => u.includes(name));
  await page.goto(`${base}/p/${tasks.id}`);
  const month = monthOf(page, 'Month');
  await is(on(month, '2026-12-21'), ['Launch']);
  assert(chunk('CalendarView'), 'the chunk has another name: the check below checks nothing');
  assert(!chunk('TableView') && !chunk('BoardView') && !chunk('GalleryView'), 'a calendar fetched another kind of view (SC-005)');
  await is(heading(page), 'December 2026');
  assert.equal(await month.locator('[aria-current=date]').getAttribute('data-day'), '2026-12-21', 'today');
  // Sunday first in the United States: 29 November to 2 January.
  const daysOf = (box) => () => box.locator('[data-day]').evaluateAll((all) => [all.length, all[0]?.dataset.day, all[all.length - 1]?.dataset.day]);
  await is(daysOf(month), [35, '2026-11-29', '2027-01-02']);
  assert.equal((await month.getByRole('columnheader').allInnerTexts()).join(), 'Sun,Mon,Tue,Wed,Thu,Fri,Sat');
  await axe(page, 'a calendar');
  await shot(page, 'calendar');

  // ---- More than fits, and without a date ----
  await is(on(month, '2026-12-24'), ['Brochure', 'Contact page']);
  await cell(month, '2026-12-24').getByRole('button', { name: '3 more on December 24' }).click();
  const list = page.getByRole('dialog', { name: 'Thursday, December 24' });
  await is(() => list.locator('li a').allInnerTexts(), ['Brochure', 'Contact page', 'Order cards', 'Send papers', 'Call Rita']);
  assert((await list.locator('li').filter({ hasText: 'Brochure' }).innerText()).includes('9:30'), 'the time of a row is not said');
  await axe(page, "a day's list");
  await shot(page, 'calendar-day');
  // Its menu is the row's: the list goes first.
  await list.getByRole('button', { name: 'Row actions: Call Rita' }).click();
  await list.waitFor({ state: 'detached' });
  await page.getByRole('menuitem', { name: 'Move to a date', exact: true }).click();
  const ask = page.getByRole('dialog', { name: 'Move to a date' });
  await ask.getByLabel('Due').fill('2027-01-05');
  await page.keyboard.press('Enter');
  await stored('Call Rita', '2027-01-05');
  // The month follows it there, and so does the focus.
  await is(heading(page), 'January 2027');
  await focused(page, 'Call Rita');
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await is(heading(page), 'December 2026');

  await page.getByRole('button', { name: '2 without a date' }).click();
  const none = page.getByRole('dialog', { name: 'Without a date' });
  await is(() => none.locator('li a').allInnerTexts(), ['Bare', 'Odd']);
  await none.getByRole('button', { name: 'Row actions: Bare' }).click();
  await page.getByRole('menuitem', { name: 'Rename', exact: true }).click();
  await page.getByRole('dialog', { name: 'Rename' }).getByLabel('Name').fill('Barely');
  await page.keyboard.press('Enter');
  await is(async () => (await api('GET', `/api/pages/${rows.Bare.id}`)).title, 'Barely');
  await page.getByRole('button', { name: '2 without a date' }).click();
  await none.getByRole('button', { name: 'Row actions: Barely' }).click();
  await page.getByRole('menuitem', { name: 'Move to a date', exact: true }).click();
  await ask.getByLabel('Due').fill('2026-12-09');
  await page.keyboard.press('Enter');
  await stored('Bare', '2026-12-09');
  await page.getByRole('button', { name: '1 without a date' }).waitFor();

  // ---- Dragged: the time stays, Escape calls it off ----
  const drag = async (from, day, { drop = true, name } = {}) => {
    const a = await from.boundingBox();
    const b = await cell(month, day).boundingBox();
    await page.mouse.move(a.x + 20, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
    await page.locator('[data-carried]').waitFor();
    if (name) await shot(page, name);
    if (!drop) await page.keyboard.press('Escape');
    await page.mouse.up();
    await page.locator('[data-carried]').waitFor({ state: 'detached' });
  };
  await drag(entry(month, 'Brochure'), '2026-12-16', { drop: false });
  await is(on(month, '2026-12-24'), ['Brochure', 'Contact page']);
  await drag(entry(month, 'Brochure'), '2026-12-16', { name: 'calendar-drag' });
  await stored('Brochure', '2026-12-16T09:30');
  await is(on(month, '2026-12-16'), ['Brochure']);
  assert.equal(new URL(page.url()).pathname, `/p/${tasks.id}`, 'a drag opened the row');
  await is(on(month, '2026-12-24'), ['Contact page', 'Order cards', 'Send papers'], 'three fit');

  // ---- By keyboard: one Tab stop ----
  assert.equal(await month.locator('a[tabindex="0"], button[tabindex="0"]').count(), 1, 'more than one Tab stop');
  await entry(month, 'Launch').locator('a').focus();
  await page.keyboard.press('ArrowRight');
  await is(() => page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'New on December 22');
  // From a + to the next +, then down through the day.
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await is(() => page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'New on December 24');
  await page.keyboard.press('ArrowDown');
  await focused(page, 'Contact page');
  await page.keyboard.press('ArrowDown');
  await focused(page, 'Order cards');
  await page.keyboard.press('Home');
  await is(() => page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'New on December 20');
  await entry(month, 'Brochure').locator('a').focus();
  await page.keyboard.press('Control+Shift+ArrowRight');
  await stored('Brochure', '2026-12-17T09:30');
  await focused(page, 'Brochure');
  await page.keyboard.press('Control+Shift+ArrowDown');
  await stored('Brochure', '2026-12-24T09:30');
  await focused(page, 'Brochure');
  // Over the edge of what is drawn: the month turns with it.
  await page.keyboard.press('Control+Shift+ArrowDown');
  await page.keyboard.press('Control+Shift+ArrowDown');
  await stored('Brochure', '2027-01-07T09:30');
  await is(heading(page), 'January 2027');
  await focused(page, 'Brochure');
  await page.keyboard.press('PageUp');
  await is(heading(page), 'December 2026');
  await is(() => page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'New on December 7');

  // ---- One added on a day, with what the filter asks for ----
  await open(page, 'Web month');
  const webs = monthOf(page, 'Web month');
  await cell(webs, '2026-12-10').hover();
  await cell(webs, '2026-12-10').getByRole('button', { name: 'New on December 10' }).click();
  await focusIn(page, 'input');
  await page.keyboard.type('Made here');
  await page.keyboard.press('Enter');
  await eventually(async () => !!(await made('Made here')));
  const { props } = await made('Made here');
  assert.deepEqual([props.due, props.kind], ['2026-12-10', 'web']);
  await is(on(webs, '2026-12-10'), ['Made here']);
  // New, at the top: today.
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await focusIn(page, 'input');
  await page.keyboard.type('Made today');
  await page.keyboard.press('Enter');
  await eventually(async () => (await made('Made today'))?.props.due === '2026-12-21');
  // A view of one day: that day, not today, which it would not show.
  await open(page, 'One day');
  await is(on(monthOf(page, 'One day'), '2026-12-24'), ['Contact page', 'Order cards', 'Send papers']);
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await focusIn(page, 'input');
  await page.keyboard.type('Made that day');
  await page.keyboard.press('Enter');
  await eventually(async () => (await made('Made that day'))?.props.due === '2026-12-24');
  for (const title of ['Made here', 'Made today', 'Made that day']) await api('DELETE', `/api/pages/${(await made(title)).id}`);

  // The same dates in the table (US4.1).
  await open(page, 'All');
  const table = page.getByRole('grid');
  await table.getByRole('row').filter({ hasText: 'Contact page' }).getByText('Dec 24').waitFor();
  // Another day chosen there leaves the time as well (#1624).
  // By key: the browser's own calendar over the field would take the Enter.
  await table.getByRole('row').filter({ hasText: 'Brochure' }).getByRole('button', { name: /^Edit Due|Jan 7/ }).focus();
  await page.keyboard.press('Enter');
  await table.getByLabel('Due', { exact: true }).fill('2027-01-08');
  await page.keyboard.press('Enter');
  await stored('Brochure', '2027-01-08T09:30');

  // Its groups are not a calendar's, and not lost.
  await open(page, 'Kept');
  await is(on(monthOf(page, 'Kept'), '2026-12-21'), ['Launch']);
  assert.equal(await page.getByRole('button', { name: /^Group/ }).count(), 0, 'a calendar offers groups');

  // ---- A date taken away, part by part, and an unreadable year ----
  await open(page, 'Month');
  const askFor = async (title) => {
    await entry(month, title).locator('a').focus();
    await page.keyboard.press('Shift+F10');
    await page.getByRole('menuitem', { name: 'Move to a date', exact: true }).click();
    await focusIn(page, '[role=dialog] input');
  };
  await askFor('Barely');
  for (const key of ['Backspace', 'ArrowRight', 'Backspace', 'ArrowRight', 'Backspace', 'Enter']) await page.keyboard.press(key);
  await stored('Bare', null);
  await ask.waitFor({ state: 'detached' });
  await date('Bare', '2026-12-09');
  await askFor('Barely');
  await page.keyboard.type('12');
  await page.keyboard.type('10');
  await page.keyboard.type('20267');
  await page.keyboard.press('Enter');
  await ask.waitFor({ state: 'detached' });
  await month.waitFor();
  assert.match(String(await due('Bare')), /^\d{4}-12-\d\d$/, 'a year of five digits was stored');
  await date('Bare', '2026-12-09');
  await page.getByRole('button', { name: 'Today', exact: true }).click();

  // ---- A move that is refused goes back, with the reason ----
  await page.route(`**/api/pages/${rows.Launch.id}`, (route) => (route.request().method() === 'PATCH' ? route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: 'This page is read-only for you.' }) }) : route.continue()));
  await drag(entry(month, 'Launch'), '2026-12-18');
  await page.getByRole('alert').first().waitFor();
  await is(on(month, '2026-12-21'), ['Launch'], 'a refused move does not go back');
  await page.unroute(`**/api/pages/${rows.Launch.id}`);
  await page.getByRole('button', { name: 'Dismiss' }).click();

  // ---- Clocks that change: every day once (the last Sundays of March and
  // October in Brussels) ----
  const turn = async (name, to) => {
    for (let i = 0; i < 12 && (await heading(page)()) !== to; i++) await page.getByRole('button', { name, exact: true }).click();
    await is(heading(page), to);
  };
  const once = async (first, last) => {
    const days = await month.locator('[data-day]').evaluateAll((all) => all.map((d) => d.dataset.day));
    assert.equal(new Set(days).size, days.length, `a day twice: ${days}`);
    assert.deepEqual([days.length % 7, days[0], days.at(-1)], [0, first, last]);
  };
  await turn('Previous month', 'October 2026');
  await once('2026-09-27', '2026-10-31');
  await turn('Previous month', 'March 2026');
  await once('2026-03-01', '2026-04-04');
  await date('Launch', '2026-03-28T23:30');
  await is(on(month, '2026-03-28'), ['Launch']);
  await entry(month, 'Launch').locator('a').focus();
  await page.keyboard.press('Control+Shift+ArrowRight');
  await stored('Launch', '2026-03-29T23:30');
  await page.keyboard.press('Control+Shift+ArrowRight');
  await stored('Launch', '2026-03-30T23:30');
  await date('Launch', '2026-12-21');

  // ---- The week starts where the account says ----
  await api('PUT', '/api/me/prefs', { ...(await api('GET', '/api/me')).prefs, weekStart: 'mon' });
  await page.reload();
  await is(daysOf(month), [35, '2026-11-30', '2027-01-03']);
  assert.equal((await month.getByRole('columnheader').allInnerTexts())[0], 'Mon');

  // ---- Which date, and a database without one ----
  await api('PUT', `/api/collections/${tasks.id}`, { schema: [...schema, { id: 'sent', name: 'Sent', type: 'date' }] });
  await api('PATCH', `/api/pages/${rows.Launch.id}`, { propsPatch: { sent: '2026-12-02' } });
  await page.reload();
  await month.waitFor();
  await open(page, 'Month');
  await page.getByRole('menuitem', { name: /^Date property/ }).click();
  await page.getByRole('menuitemradio', { name: 'Sent', exact: true }).click();
  await is(on(month, '2026-12-02'), ['Launch']);
  await is(async () => (await api('GET', `/api/collections/${tasks.id}`)).views[0].dateProp, 'sent');
  await api('PUT', `/api/collections/${tasks.id}`, { schema, views: VIEWS });

  const bare = await api('POST', '/api/pages', { title: 'Undated', type: 'collection', workspaceId: ws.id });
  await api('PUT', `/api/collections/${bare.id}`, { schema: [{ id: 'date', name: 'Date', type: 'text' }], views: [{ id: 't', name: 'Table', type: 'table' }] });
  await page.goto(`${base}/p/${bare.id}`);
  const kinds = async () => (await api('GET', `/api/collections/${bare.id}`)).views.map((v) => v.type).join();
  const layout = async () => {
    await open(page, 'Table');
    await page.getByRole('menuitem', { name: /^Layout/ }).click();
    await page.getByRole('menuitemradio', { name: 'Calendar', exact: true }).click();
  };
  await page.getByRole('tab', { name: 'Table', exact: true }).waitFor();
  await layout();
  const question = page.getByRole('alertdialog', { name: 'Add a date property?' });
  // One of that name is there already, and is text.
  await question.getByText('Add one named Date 2?').waitFor();
  await question.getByRole('button', { name: 'Cancel' }).click();
  await question.waitFor({ state: 'detached' });
  assert.equal(await kinds(), 'table', 'Cancel changed the view');
  await layout();
  await question.getByRole('button', { name: 'Add and switch' }).click();
  await page.getByRole('table', { name: /^Undated: / }).waitFor();
  await is(kinds, 'calendar');
  const now = await api('GET', `/api/collections/${bare.id}`);
  const added = now.schema.find((p) => p.type === 'date');
  assert.deepEqual([added.name, now.views[0].dateProp], ['Date 2', added.id]);
  await page.getByText('No rows yet').waitFor();

  // ---- A reader ----
  const reader = { name: 'Rita Reader', email: 'rita@example.test', password: 'next-calendar-test-1' };
  await api('POST', '/api/users', { ...reader, workspaces: [{ id: ws.id, role: 'viewer' }] });
  const theirs = await browser.newContext(wide);
  await (await signIn(theirs, base, reader)).close();
  await theirs.clock.setFixedTime(NOW);
  const reading = watch(await theirs.newPage());
  await reading.goto(`${base}/p/${tasks.id}`);
  const readMonth = monthOf(reading, 'Month');
  await entry(readMonth, 'Launch').waitFor();
  assert.equal(await readMonth.getByRole('button', { name: /^New on/, includeHidden: true }).count(), 0, 'a reader is offered a new row');
  const a = await entry(readMonth, 'Launch').boundingBox();
  await reading.mouse.move(a.x + 20, a.y + 8);
  await reading.mouse.down();
  await reading.mouse.move(a.x + 300, a.y + 8, { steps: 6 });
  assert.equal(await reading.locator('[data-carried]').count(), 0, 'a reader can pick a row up');
  await reading.mouse.up();
  await entry(readMonth, 'Launch').locator('a').focus();
  await reading.keyboard.press('Control+Shift+ArrowRight');
  await reading.keyboard.press('Shift+F10');
  await reading.getByRole('menuitem', { name: 'Open', exact: true }).waitFor();
  assert.equal(await reading.getByRole('menuitem', { name: 'Move to a date' }).count(), 0, 'a reader is offered a move');
  assert.equal(await due('Launch'), '2026-12-21');
  // Into months without a row and back: the focus is not lost there.
  await reading.keyboard.press('Escape');
  await focused(reading, 'Launch');
  await reading.keyboard.press('PageDown');
  await focused(reading, 'Call Rita');
  await reading.keyboard.press('PageDown');
  await is(heading(reading), 'February 2027');
  await focusIn(reading, 'table[aria-label="Tasks: Month"]');
  await reading.keyboard.press('PageUp');
  await focused(reading, 'Call Rita');
  await reading.keyboard.press('PageUp');
  await focused(reading, 'Launch');
  await theirs.close();

  // ---- A phone ----
  await date('Brochure', '2026-12-24T09:30');
  const phones = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-US', timezoneId: 'Europe/Brussels', hasTouch: true, isMobile: true, deviceScaleFactor: scale, storageState: await context.storageState() });
  await phones.clock.setFixedTime(NOW);
  const hand = watch(await phones.newPage());
  await hand.goto(`${base}/p/${tasks.id}`);
  const small = monthOf(hand, 'Month');
  const day = (name) => small.getByRole('button', { name });
  await day('December 24, 4 rows').tap();
  await is(() => day('December 24, 4 rows').getAttribute('aria-pressed'), 'true');
  const today = hand.getByRole('region', { name: 'Thursday, December 24' });
  await is(() => today.locator('li a').allInnerTexts(), ['Brochure', 'Contact page', 'Order cards', 'Send papers']);
  assert.equal(await hand.evaluate(() => document.documentElement.scrollWidth), 390, 'the page is wider than the phone');
  const under44 = await hand.locator('[data-day] button, section[aria-label^=Thursday] a, section[aria-label^=Thursday] button, h2 ~ button').evaluateAll((all) => all.map((el) => [el.getAttribute('aria-label') || el.textContent, el.getBoundingClientRect()]).filter(([, b]) => b.height < 44 || b.width < 44).map(([n, b]) => `${n} ${b.width}x${b.height}`));
  assert.deepEqual(under44, [], 'targets under 44px');
  await axe(hand, 'a calendar on a phone');
  await shot(hand, 'calendar-phone');
  await today.getByRole('button', { name: 'New on December 24' }).tap();
  await focusIn(hand, 'input');
  await hand.keyboard.type('From the phone');
  await hand.keyboard.press('Enter');
  await eventually(async () => (await made('From the phone'))?.props.due === '2026-12-24');
  await api('DELETE', `/api/pages/${(await made('From the phone')).id}`);
  // What a drag does, the menu does too.
  await today.getByRole('button', { name: 'Row actions: Contact page' }).tap();
  await hand.getByRole('menuitem', { name: 'Move to a date', exact: true }).tap();
  await hand.getByRole('dialog', { name: 'Move to a date' }).getByLabel('Due').fill('2026-12-22');
  await hand.getByRole('dialog', { name: 'Move to a date' }).getByRole('button', { name: 'Done' }).tap();
  await stored('Contact page', '2026-12-22');
  await is(() => hand.getByRole('region', { name: 'Tuesday, December 22' }).locator('li a').allInnerTexts(), ['Contact page']);
  // Held, then carried up to a day.
  const cdp = await phones.newCDPSession(hand);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const held = await hand.locator('li[data-row]').filter({ hasText: 'Contact page' }).boundingBox();
  const to = await small.locator('[data-day="2026-12-15"]').boundingBox();
  await touch('touchStart', held.x + 60, held.y + 20);
  await new Promise((r) => setTimeout(r, 500));
  for (let i = 1; i <= 6; i++) await touch('touchMove', held.x + 60 + ((to.x + 20 - held.x - 60) * i) / 6, held.y + 20 + ((to.y + 20 - held.y - 20) * i) / 6);
  await hand.locator('[data-carried]').waitFor();
  await shot(hand, 'calendar-phone-drag');
  await touch('touchEnd');
  await stored('Contact page', '2026-12-15');
  // The first 50 of a day are listed, and one being named, which stands last.
  await Promise.all(Array.from({ length: 50 }, (_, i) => api('POST', '/api/pages', { parentId: tasks.id, title: `Many ${i}`, props: { due: '2026-11-10' } })));
  await hand.getByRole('button', { name: 'Previous month' }).tap();
  await day('November 10, 50 rows').tap();
  await hand.getByRole('button', { name: 'New on November 10' }).tap();
  await focusIn(hand, 'input');
  await hand.keyboard.type('The last one');
  await hand.keyboard.press('Enter');
  await eventually(async () => (await made('The last one'))?.props.due === '2026-11-10');
  await hand.getByRole('region', { name: 'Tuesday, November 10' }).getByRole('link', { name: 'The last one' }).waitFor();
  await phones.close();

  // ---- In a document: whole ----
  await Promise.all(Array.from({ length: 30 }, (_, i) => api('POST', '/api/pages', { parentId: tasks.id, title: `Row ${i}`, props: { due: `2026-12-${String(1 + i).padStart(2, '0')}` } })));
  await page.goto(`${base}/p/${doc.id}`);
  const embed = page.getByRole('region', { name: 'Tasks' });
  const ours = monthOf(embed, 'Ours');
  await is(on(ours, '2026-12-30'), ['Row 29']);
  assert.equal(await embed.getByRole('button', { name: /^Show more/ }).count(), 0, 'a calendar is cut off in a document');
  await entry(ours, 'Row 29').locator('a').focus();
  await page.keyboard.press('Control+Shift+ArrowRight');
  await is(async () => (await made('Row 29')).props.due, '2026-12-31');
  await shot(page, 'calendar-embed');

  assert.deepEqual(errors, []);
  console.log('ok: rows on their days, moved by days');
});
