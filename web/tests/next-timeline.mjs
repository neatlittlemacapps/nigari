import assert from 'node:assert/strict';
import { join } from 'node:path';
import { AxeBuilder } from '@axe-core/playwright';
import { eventually, focusIn, signIn, withNextFixture } from './fixture.mjs';
import { seedDatabase } from './database-seed.mjs';

// The timeline of the new frontend (spec 036, slice 7, T035 to T040): bars
// between two dates, moved whole or by an end with the mouse, a finger, the
// keyboard and the menu, their times kept and both dates in one request; the
// scale, which is the view's (#822), or for the moment for who may not change
// it; a new row on a day, rows without a date, an end before its start, the
// months in which the clocks change, a refused move, a reader, a phone, ten
// years, and all of it in a document. With NIGARI_SHOTS=<folder> it also takes
// the pictures for the review.

const VIEWS = [
  { id: 'tl', name: 'Plan', type: 'timeline', dateProp: 'due', endDateProp: 'till' },
  { id: 'web', name: 'Web plan', type: 'timeline', dateProp: 'due', filters: [{ property: 'kind', op: 'is', value: 'web' }] },
  { id: 'all', name: 'All', type: 'table' },
  // Grouped as a table was; a timeline has no groups, and they are kept.
  { id: 'kept', name: 'Kept', type: 'timeline', grouped: true, groupBy: 'step' },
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
  const seeded = await seedDatabase(api, { workspaceId: ws.id, person: me.id, views: VIEWS });
  const { tasks, rows } = seeded;
  const schema = [...seeded.schema, { id: 'till', name: 'Till', type: 'date' }];
  await api('PUT', `/api/collections/${tasks.id}`, { schema, views: VIEWS });
  const dates = (title, due, till = null) => api('PATCH', `/api/pages/${rows[title].id}`, { propsPatch: { due, till } });
  await dates('Launch', '2026-12-21', '2026-12-23');
  await dates('Brochure', '2026-12-24T09:30', '2027-01-08T17:00');
  await dates('Contact page', '2026-12-24');
  for (const [title, props] of [
    ['Order cards', { due: '2026-12-10', till: '2026-12-05', step: 'todo' }],
    // An end alone is no bar.
    ['Send papers', { till: '2026-12-24', step: 'doing' }],
    ['Call Rita', { due: '2027-02-01', till: '2027-02-12', step: 'done' }],
  ]) rows[title] = await api('POST', '/api/pages', { parentId: tasks.id, title, props });
  const doc = await api('POST', '/api/pages', { title: 'Plan', workspaceId: ws.id });
  await api('PATCH', `/api/pages/${doc.id}`, {
    content: { format: 'plate', blocks: [{ type: 'p', id: 'above', children: [{ text: 'Above' }] }, { type: 'database', id: 'db', collectionId: tasks.id, local: JSON.stringify({ v: 2, viewId: 'own', views: [{ id: 'own', name: 'Ours', type: 'timeline', dateProp: 'due', endDateProp: 'till' }] }), children: [{ text: '' }] }] },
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
  const both = async (title) => {
    const { props } = await api('GET', `/api/pages/${rows[title].id}`);
    return [props.due ?? null, props.till ?? null];
  };
  const stored = (title, due, till = null) => is(() => both(title), [due, till], `${title}: its dates`);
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
  const planOf = (p, view) => p.getByRole('list', { name: `Tasks: ${view}`, exact: true });
  const line = (box, title) => box.locator('[data-row]').filter({ hasText: title });
  const bar = (box, title) => line(box, title).locator('[data-bar]');
  const link = (box, title) => line(box, title).locator('a[data-stop]');
  const names = (box) => () => box.locator('a[data-stop]').allInnerTexts();
  /** Its days, as they are said. */
  const says = (box, title) => async () => (await link(box, title).getAttribute('aria-description')).split(/, (?!\d{4})/)[0];
  const period = (p) => () => p.getByRole('heading', { level: 2, name: /\d{4}$/ }).innerText();
  const open = (p, name) => p.getByRole('tab', { name, exact: true }).click();
  const focused = (p, title) => focusIn(p, `a[data-stop][href="/p/${rows[title].id}"]`);
  const made = async (title) => (await api('GET', `/api/collections/${tasks.id}/rows?limit=1000`)).rows.find((r) => r.title === title);
  const chosen = (p) => () => p.getByRole('group', { name: 'Scale' }).locator('[aria-pressed=true]').innerText();
  const kept = async () => (await api('GET', `/api/collections/${tasks.id}`)).views[0].timelineScale ?? null;
  /** Its edges in the window. */
  const edges = async (box, title) => {
    const b = await bar(box, title).boundingBox();
    return [b.x, b.x + b.width];
  };
  const inSight = async (p, box, title) => {
    const [from, to] = await edges(box, title);
    const view = await box.evaluate((el) => el.parentElement.parentElement.parentElement.getBoundingClientRect().toJSON());
    return from < view.right && to > view.left;
  };

  // ---- Bars between two dates ----
  const page = watch(await context.newPage());
  const fetched = [];
  page.on('request', (r) => fetched.push(r.url()));
  const chunk = (name) => fetched.some((u) => u.includes(name));
  await page.goto(`${base}/p/${tasks.id}`);
  const plan = planOf(page, 'Plan');
  await is(says(plan, 'Launch'), 'Dec 21 to Dec 23');
  assert(chunk('TimelineView'), 'the chunk has another name: the check below checks nothing');
  assert(!chunk('TableView') && !chunk('BoardView') && !chunk('GalleryView') && !chunk('CalendarView'), 'a timeline fetched another kind of view (SC-005)');
  await is(names(plan), ['Launch', 'Brochure', 'Contact page', 'Order cards', 'Call Rita']);
  await is(says(plan, 'Contact page'), 'Dec 24', 'without an end, a day');
  await is(says(plan, 'Order cards'), 'Dec 10', 'an end before its start');
  // As wide as its days, and today's line in the middle of today.
  const [from, to] = await edges(plan, 'Launch');
  const day = (to - from) / 3;
  assert(day >= 16 && Number.isInteger(day), `a day of a week is ${day} px`);
  const [b0, b1] = await edges(plan, 'Brochure');
  assert.deepEqual([b0 - from, b1 - b0], [3 * day, 16 * day], 'a bar is not where its days are');
  const now = await page.locator('[data-today]').boundingBox();
  assert(Math.abs(now.x + 1 - (from + day / 2)) <= 1, 'today is drawn elsewhere');
  await is(chosen(page), 'Week');
  assert.equal(await kept(), null, 'only looking at it saved a scale');
  await axe(page, 'a timeline');
  await shot(page, 'timeline');

  // ---- Dragged: whole, both dates in one request, the times kept ----
  const writes = [];
  page.on('request', (r) => r.method() === 'PATCH' && r.url().includes('/api/pages/') && writes.push(r.postDataJSON()));
  const drag = async (at, by, { drop = true, name, said } = {}) => {
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(at.x + by * day, at.y, { steps: 8 });
    if (said) await plan.getByText(said, { exact: true }).waitFor();
    if (name) await shot(page, name);
    if (!drop) await page.keyboard.press('Escape');
    await page.mouse.up();
  };
  const middle = async (title) => {
    const b = await bar(plan, title).boundingBox();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  const end = async (title, which) => {
    await bar(plan, title).hover();
    const b = await line(plan, title).locator(`[data-end="${which}"]`).boundingBox();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  await drag(await middle('Brochure'), 2, { drop: false, said: 'Dec 26 to Jan 10, 2027' });
  await is(says(plan, 'Brochure'), 'Dec 24 to Jan 8, 2027', 'Escape does not call it off');
  assert.deepEqual(writes, []);
  await drag(await middle('Brochure'), 2, { name: 'timeline-drag' });
  await stored('Brochure', '2026-12-26T09:30', '2027-01-10T17:00');
  assert.deepEqual(writes, [{ propsPatch: { due: '2026-12-26T09:30', till: '2027-01-10T17:00' } }], 'a moved bar is not one request');
  assert.equal(new URL(page.url()).pathname, `/p/${tasks.id}`, 'a drag opened the row');
  await is(() => page.getByRole('dialog').count(), 0, 'a drag opened the row beside it');
  // By an end: only that date.
  await drag(await end('Brochure', 'to'), -3);
  await stored('Brochure', '2026-12-26T09:30', '2027-01-07T17:00');
  await drag(await end('Launch', 'from'), -2);
  await stored('Launch', '2026-12-19', '2026-12-23');
  assert.deepEqual(writes.slice(1), [{ propsPatch: { till: '2027-01-07T17:00' } }, { propsPatch: { due: '2026-12-19' } }]);
  // Not past the other one (FR-012).
  await drag(await end('Launch', 'from'), 9, { said: 'Dec 23' });
  await stored('Launch', '2026-12-23', '2026-12-23');
  // A row without an end gets one.
  await drag(await end('Contact page', 'to'), 3);
  await stored('Contact page', '2026-12-24', '2026-12-27');
  await dates('Launch', '2026-12-21', '2026-12-23');
  await dates('Contact page', '2026-12-24');
  await is(says(plan, 'Contact page'), 'Dec 24');
  await is(says(plan, 'Launch'), 'Dec 21 to Dec 23');

  // ---- By keyboard: one Tab stop, on the names ----
  const stops = () => plan.locator('a, button').evaluateAll((all) => all.filter((el) => el.tabIndex >= 0).length);
  assert.equal(await stops(), 1, 'more than one Tab stop');
  await link(plan, 'Launch').focus();
  await page.keyboard.press('ArrowDown');
  await focused(page, 'Brochure');
  await page.keyboard.press('End');
  await focused(page, 'Call Rita');
  assert(await inSight(page, plan, 'Call Rita'), 'the bar of the row in use is out of sight');
  await page.keyboard.press('Home');
  await focused(page, 'Launch');
  writes.length = 0;
  await page.keyboard.press('Control+Shift+ArrowRight');
  await stored('Launch', '2026-12-22', '2026-12-24');
  assert.equal(writes.length, 1);
  await focused(page, 'Launch');
  await page.getByRole('status').filter({ hasText: 'Dec 22 to Dec 24' }).waitFor();
  await shot(page, 'timeline-focus');
  await page.keyboard.press('Control+Shift+ArrowLeft');
  await stored('Launch', '2026-12-21', '2026-12-23');

  // ---- From the menu ----
  const act = async (title, what) => {
    await link(plan, title).focus();
    await page.keyboard.press('Shift+F10');
    await page.getByRole('menuitem', { name: what, exact: true }).click();
    await focusIn(page, '[role=dialog] input');
  };
  await act('Brochure', 'Move to a date');
  await page.getByRole('dialog', { name: 'Move to a date' }).getByLabel('Due').fill('2026-12-24');
  await page.keyboard.press('Enter');
  await stored('Brochure', '2026-12-24T09:30', '2027-01-05T17:00');
  await focused(page, 'Brochure');
  await act('Brochure', 'Change start and end');
  const ends = page.getByRole('dialog', { name: 'Change start and end' });
  await ends.getByLabel('Till').fill('2026-12-20');
  await page.keyboard.press('Enter');
  await ends.getByRole('alert').filter({ hasText: 'The end cannot be before the start.' }).waitFor();
  await axe(page, 'both dates');
  await shot(page, 'timeline-ends');
  await ends.getByLabel('Till').fill('2027-01-09');
  await page.keyboard.press('Enter');
  await stored('Brochure', '2026-12-24T09:30', '2027-01-09T17:00');
  await ends.waitFor({ state: 'detached' });
  // An end that was taken away.
  await act('Brochure', 'Change start and end');
  await ends.getByLabel('Till').fill('');
  await page.keyboard.press('Enter');
  await stored('Brochure', '2026-12-24T09:30');
  await dates('Brochure', '2026-12-24T09:30', '2027-01-08T17:00');
  await is(says(plan, 'Brochure'), 'Dec 24 to Jan 8, 2027');

  // ---- Without a date ----
  await page.getByRole('button', { name: '2 without a date' }).click();
  const none = page.getByRole('dialog', { name: 'Without a date' });
  await is(async () => (await none.locator('li a').allInnerTexts()).sort(), ['Bare', 'Send papers']);
  await none.getByRole('button', { name: 'Row actions: Bare' }).click();
  await page.getByRole('menuitem', { name: 'Move to a date', exact: true }).click();
  await page.getByRole('dialog', { name: 'Move to a date' }).getByLabel('Due').fill('2027-03-01');
  await page.keyboard.press('Enter');
  await stored('Bare', '2027-03-01');
  // Far from what was in sight: it is brought there.
  await eventually(() => inSight(page, plan, 'Bare'));
  await dates('Bare', null);
  await is(names(plan), ['Launch', 'Brochure', 'Contact page', 'Order cards', 'Call Rita']);
  await page.getByRole('button', { name: 'Today', exact: true }).click();

  // ---- The scale: the view's, around the same day (#822) ----
  await page.getByRole('button', { name: 'Day', exact: true }).click();
  await is(kept, 'day');
  await is(chosen(page), 'Day');
  await is(async () => (await edges(plan, 'Contact page')).reduce((a, b) => b - a) >= 48, true);
  assert(await page.locator('[data-today]').isVisible() && await inSight(page, plan, 'Launch'), 'the middle went elsewhere');
  await shot(page, 'timeline-day');
  await page.getByRole('button', { name: 'Month', exact: true }).click();
  await is(kept, 'month');
  await shot(page, 'timeline-month');
  // Around the day in the middle, wherever that is; not around today.
  await page.getByRole('button', { name: 'Week', exact: true }).click();
  await link(plan, 'Call Rita').focus();
  await plan.evaluate((el) => {
    const box = el.parentElement.parentElement.parentElement;
    const bars = [...el.querySelectorAll('[data-bar]')].at(-1).getBoundingClientRect();
    const seen = box.getBoundingClientRect();
    box.scrollLeft += bars.x - (seen.x + seen.width) / 2;
  });
  await page.getByRole('button', { name: 'Day', exact: true }).click();
  await is(chosen(page), 'Day');
  assert(await inSight(page, plan, 'Call Rita'), 'another scale went back to today');
  await page.getByRole('button', { name: 'Month', exact: true }).click();
  await is(kept, 'month');
  await page.reload();
  await is(chosen(page), 'Month');
  // It fills what there is of the page.
  const filled = await plan.evaluate((el) => {
    const box = el.parentElement.parentElement.parentElement;
    return [box.scrollWidth >= box.clientWidth, el.scrollWidth <= box.scrollWidth];
  });
  assert.deepEqual(filled, [true, true]);
  // The arrows pass by a scale without choosing it.
  await page.getByRole('button', { name: 'Month', exact: true }).focus();
  await page.keyboard.press('ArrowLeft');
  await is(() => page.evaluate(() => document.activeElement.textContent), 'Week');
  assert.equal(await kept(), 'month');
  await page.keyboard.press('Enter');
  await is(kept, 'week');

  // ---- One added on a day ----
  await open(page, 'Web plan');
  const webs = planOf(page, 'Web plan');
  await line(webs, 'Launch').waitFor();
  const add = page.getByRole('button', { name: /^New on/ });
  await is(() => add.innerText(), 'New on December 21');
  await add.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await is(() => add.innerText(), 'New on December 23');
  await page.keyboard.press('Enter');
  await focusIn(page, 'input');
  await page.keyboard.type('Made here');
  await page.keyboard.press('Enter');
  await eventually(async () => !!(await made('Made here')));
  const { props } = await made('Made here');
  assert.deepEqual([props.due, props.kind], ['2026-12-23', 'web']);
  // Under the pointer, on the day it is over.
  const dot = await bar(webs, 'Made here').boundingBox();
  const at = await add.boundingBox();
  await page.mouse.move(dot.x + dot.width / 2 - 3 * dot.width, at.y + at.height / 2);
  await is(() => add.innerText(), 'New on December 20');
  await shot(page, 'timeline-new');
  await page.mouse.click(dot.x + dot.width / 2 - 3 * dot.width, at.y + at.height / 2);
  await focusIn(page, 'input');
  await page.keyboard.type('Made there');
  await page.keyboard.press('Enter');
  await eventually(async () => (await made('Made there'))?.props.due === '2026-12-20');
  // New, at the top: today.
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await focusIn(page, 'input');
  await page.keyboard.type('Made today');
  await page.keyboard.press('Enter');
  await eventually(async () => (await made('Made today'))?.props.due === '2026-12-21');
  for (const title of ['Made here', 'Made there', 'Made today']) await api('DELETE', `/api/pages/${(await made(title)).id}`);
  // Without an end there is only a day to move.
  await link(webs, 'Launch').focus();
  await page.keyboard.press('Shift+F10');
  await page.getByRole('menuitem', { name: 'Move to a date', exact: true }).waitFor();
  assert.equal(await page.getByRole('menuitem', { name: 'Change start and end' }).count(), 0, 'an end is offered that the view does not have');
  await page.keyboard.press('Escape');
  assert.equal(await webs.locator('[data-end]').count(), 0);

  // Its groups are not a timeline's, and not lost.
  await open(page, 'Kept');
  await line(planOf(page, 'Kept'), 'Launch').waitFor();
  assert.equal(await page.getByRole('button', { name: /^Group/ }).count(), 0, 'a timeline offers groups');

  // ---- A move that is refused goes back, with the reason ----
  await open(page, 'Plan');
  await is(says(plan, 'Launch'), 'Dec 21 to Dec 23');
  await page.route(`**/api/pages/${rows.Launch.id}`, (route) => (route.request().method() === 'PATCH' ? route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: 'This page is read-only for you.' }) }) : route.continue()));
  await drag(await middle('Launch'), 4);
  await page.getByRole('alert').first().waitFor();
  await is(says(plan, 'Launch'), 'Dec 21 to Dec 23', 'a refused move does not go back');
  await page.unroute(`**/api/pages/${rows.Launch.id}`);
  await page.getByRole('button', { name: 'Dismiss' }).click();

  // ---- Clocks that change (the last Sundays of March and October) ----
  await dates('Launch', '2026-03-28T23:30', '2026-03-29T02:30');
  await is(says(plan, 'Launch'), 'Mar 28 to Mar 29');
  await link(plan, 'Launch').focus();
  await page.keyboard.press('Control+Shift+ArrowRight');
  await stored('Launch', '2026-03-29T23:30', '2026-03-30T02:30');
  const [m0, m1] = await edges(plan, 'Launch');
  const [c0, c1] = await edges(plan, 'Contact page');
  assert.equal(m1 - m0, 2 * (c1 - c0), 'a day in March is not as wide as one in December');
  assert.equal((c0 - m0) / (c1 - c0), 270, 'not as many days between them');
  await dates('Launch', '2026-12-21', '2026-12-23');

  // ---- Which dates ----
  await page.reload();
  await line(plan, 'Launch').waitFor();
  const settings = async (what) => {
    await open(page, 'Plan');
    await page.getByRole('menuitem', { name: what }).click();
  };
  await settings(/^End date/);
  // Its start cannot be its end.
  assert.equal(await page.getByRole('menuitemradio', { name: 'Due', exact: true }).count(), 0);
  await page.getByRole('menuitemradio', { name: 'No end date', exact: true }).click();
  await is(says(plan, 'Launch'), 'Dec 21');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await settings(/^Start date/);
  await page.getByRole('menuitemradio', { name: 'Till', exact: true }).click();
  await is(says(plan, 'Launch'), 'Dec 23');
  await is(async () => {
    const [v] = (await api('GET', `/api/collections/${tasks.id}`)).views;
    return [v.dateProp, v.endDateProp ?? null];
  }, ['till', null]);
  await api('PUT', `/api/collections/${tasks.id}`, { schema, views: VIEWS });

  // ---- A database without a date ----
  const bare = await api('POST', '/api/pages', { title: 'Undated', type: 'collection', workspaceId: ws.id });
  await api('PUT', `/api/collections/${bare.id}`, { schema: [], views: [{ id: 't', name: 'Table', type: 'table' }, { id: 'l', name: 'Later', type: 'timeline' }] });
  await page.goto(`${base}/p/${bare.id}`);
  await open(page, 'Later');
  await page.getByText('A timeline shows rows by date, and this database has no date property.').waitFor();
  await open(page, 'Table');
  await open(page, 'Table');
  await page.getByRole('menuitem', { name: /^Layout/ }).click();
  await page.getByRole('menuitemradio', { name: 'Timeline', exact: true }).click();
  await page.getByRole('alertdialog', { name: 'Add a date property?' }).getByRole('button', { name: 'Add and switch' }).click();
  await is(async () => (await api('GET', `/api/collections/${bare.id}`)).views.map((v) => v.type), ['timeline', 'timeline']);
  await page.getByText('No rows yet').waitFor();

  // ---- Views that are locked: another scale for the moment (FR-012a) ----
  await api('PUT', `/api/collections/${tasks.id}/lock`);
  await page.goto(`${base}/p/${tasks.id}`);
  await is(chosen(page), 'Week');
  await page.getByRole('button', { name: 'Day', exact: true }).click();
  await is(chosen(page), 'Day');
  assert.equal(await page.getByRole('alert').count(), 0, 'a scale for the moment is refused aloud');
  await page.reload();
  await is(chosen(page), 'Week');
  assert.equal(await kept(), null, 'a locked view changed');
  // Unlocked, what was chosen for the moment is over.
  await page.getByRole('button', { name: 'Day', exact: true }).click();
  await is(chosen(page), 'Day');
  await api('DELETE', `/api/collections/${tasks.id}/lock`);
  await is(chosen(page), 'Week');

  // ---- A reader: another scale for the moment, and nothing else ----
  const reader = { name: 'Rita Reader', email: 'rita@example.test', password: 'next-timeline-test-1' };
  await api('POST', '/api/users', { ...reader, workspaces: [{ id: ws.id, role: 'viewer' }] });
  const theirs = await browser.newContext(wide);
  await (await signIn(theirs, base, reader)).close();
  await theirs.clock.setFixedTime(NOW);
  const reading = watch(await theirs.newPage());
  await reading.goto(`${base}/p/${tasks.id}`);
  const readPlan = planOf(reading, 'Plan');
  await line(readPlan, 'Launch').waitFor();
  assert.equal(await reading.getByRole('button', { name: /^New on/ }).count(), 0, 'a reader is offered a new row');
  assert.equal(await readPlan.locator('[data-end]').count(), 0, 'a reader is offered an end');
  const a = await bar(readPlan, 'Brochure').boundingBox();
  await reading.mouse.move(a.x + a.width / 2, a.y + 8);
  await reading.mouse.down();
  await reading.mouse.move(a.x + a.width / 2 + 100, a.y + 8, { steps: 6 });
  assert.deepEqual((await bar(readPlan, 'Brochure').boundingBox()).x, a.x, 'a reader moves a bar');
  await reading.mouse.move(a.x + a.width / 2, 5);
  await reading.mouse.up();
  await link(readPlan, 'Launch').focus();
  await reading.keyboard.press('Control+Shift+ArrowRight');
  await reading.keyboard.press('Shift+F10');
  await reading.getByRole('menuitem', { name: 'Open', exact: true }).waitFor();
  assert.equal(await reading.getByRole('menuitem', { name: /Move to a date|Change start/ }).count(), 0, 'a reader is offered a move');
  await reading.keyboard.press('Escape');
  await stored('Launch', '2026-12-21', '2026-12-23');
  await reading.getByRole('button', { name: 'Month', exact: true }).click();
  await is(chosen(reading), 'Month');
  assert.equal(await kept(), null, 'a reader saved a scale');
  await reading.reload();
  await is(chosen(reading), 'Week');
  await theirs.close();

  // ---- A phone ----
  const phones = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-US', timezoneId: 'Europe/Brussels', hasTouch: true, isMobile: true, deviceScaleFactor: scale, storageState: await context.storageState() });
  await phones.clock.setFixedTime(NOW);
  const hand = watch(await phones.newPage());
  await hand.goto(`${base}/p/${tasks.id}`);
  const small = planOf(hand, 'Plan');
  await line(small, 'Launch').waitFor();
  assert.equal(await hand.evaluate(() => document.documentElement.scrollWidth), 390, 'the page is wider than the phone');
  const name = await link(small, 'Launch').boundingBox();
  const under = await bar(small, 'Launch').boundingBox();
  assert(name.y + name.height <= under.y + 1, 'the name does not stand above its bar');
  const under44 = await hand.locator('[data-row] a[data-stop], [data-row] button, [role=group] button').evaluateAll((all) => all.map((el) => [el.getAttribute('aria-label') || el.textContent, el.getBoundingClientRect()]).filter(([, b]) => b.height < 44 || b.width < 44).map(([n, b]) => `${n} ${b.width}x${b.height}`));
  assert.deepEqual(under44, [], 'targets under 44px');
  await axe(hand, 'a timeline on a phone');
  await shot(hand, 'timeline-phone');
  // Held, then carried by its days; by an end where the finger lands on one.
  const cdp = await phones.newCDPSession(hand);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const carry = async (x, y, by, name) => {
    await touch('touchStart', x, y);
    await new Promise((r) => setTimeout(r, 500));
    for (let i = 1; i <= 6; i++) await touch('touchMove', x + (by * i) / 6, y);
    if (name) await shot(hand, name);
    await touch('touchEnd');
  };
  const wideDay = under.width / 3;
  await carry(under.x + under.width / 2, under.y + under.height / 2, 2 * wideDay, 'timeline-phone-drag');
  await stored('Launch', '2026-12-23', '2026-12-25');
  assert.equal(new URL(hand.url()).pathname, `/p/${tasks.id}`, 'letting go opened the row');
  const moved = await bar(small, 'Launch').boundingBox();
  await carry(moved.x + moved.width + 8, moved.y + moved.height / 2, 2 * wideDay);
  await stored('Launch', '2026-12-23', '2026-12-27');
  // A finger that moves at once scrolls.
  const box = small.locator('xpath=../../..');
  const was = await box.evaluate((el) => el.scrollLeft);
  await cdp.send('Input.synthesizeScrollGesture', { x: 200, y: Math.round(moved.y + 10), xDistance: -150, yDistance: 0 });
  await eventually(async () => (await box.evaluate((el) => el.scrollLeft)) > was);
  await stored('Launch', '2026-12-23', '2026-12-27');
  // What a drag does, the menu does too.
  await line(small, 'Contact page').getByRole('button', { name: 'Row actions: Contact page' }).tap();
  await hand.getByRole('menuitem', { name: 'Change start and end', exact: true }).tap();
  const sheet = hand.getByRole('dialog', { name: 'Change start and end' });
  await sheet.getByLabel('Till').fill('2026-12-26');
  await shot(hand, 'timeline-phone-ends');
  await sheet.getByRole('button', { name: 'Done' }).tap();
  await stored('Contact page', '2026-12-24', '2026-12-26');
  await hand.getByRole('button', { name: 'Today', exact: true }).tap();
  await hand.getByRole('button', { name: 'New on December 21' }).tap();
  await focusIn(hand, 'input');
  await hand.keyboard.type('From the phone');
  await hand.keyboard.press('Enter');
  await eventually(async () => (await made('From the phone'))?.props.due === '2026-12-21');
  await api('DELETE', `/api/pages/${(await made('From the phone')).id}`);
  // A bar is too thin to be pressed: a tap anywhere beside it opens the row too.
  // One that leaves a name's field only saves it.
  const beside = async () => {
    const thin = await bar(small, 'Launch').boundingBox();
    return [thin.x + thin.width / 2, thin.y + thin.height + 4];
  };
  await line(small, 'Launch').getByRole('button', { name: 'Row actions: Launch' }).tap();
  await hand.getByRole('menuitem', { name: 'Rename' }).tap();
  await focusIn(hand, 'input');
  await hand.touchscreen.tap(...(await small.locator('[data-row]').filter({ has: hand.locator('input') }).locator('[data-bar]').boundingBox().then((b) => [b.x + b.width / 2, b.y + b.height + 4])));
  await link(small, 'Launch').waitFor();
  await hand.waitForTimeout(500);
  assert.equal(new URL(hand.url()).pathname, `/p/${tasks.id}`, 'leaving a name opened its row');
  // With Ctrl it is a tab of its own: a narrow window on a computer.
  const [tab] = await Promise.all([phones.waitForEvent('page'), beside().then(([x, y]) => hand.keyboard.down('Control').then(() => hand.mouse.click(x, y)))]);
  await hand.keyboard.up('Control');
  assert.equal(new URL(hand.url()).pathname, `/p/${tasks.id}`);
  await tab.close();
  await hand.touchscreen.tap(...(await beside()));
  await eventually(() => new URL(hand.url()).pathname !== `/p/${tasks.id}`);
  await hand.getByRole('heading', { name: 'Launch' }).or(hand.getByRole('textbox', { name: 'Title' })).first().waitFor();
  await phones.close();

  // ---- In a document: whole, its scale the document's own ----
  await Promise.all(Array.from({ length: 30 }, (_, i) => api('POST', '/api/pages', { parentId: tasks.id, title: `Row ${i}`, props: { due: `2026-12-${String(1 + i).padStart(2, '0')}` } })));
  await page.goto(`${base}/p/${doc.id}`);
  const embed = page.getByRole('region', { name: 'Tasks' });
  const ours = planOf(embed, 'Ours');
  await is(() => ours.locator('[data-row]').count(), 35);
  assert.equal(await embed.getByRole('button', { name: /^Show more/ }).count(), 0, 'a timeline is cut off in a document');
  await link(ours, 'Row 29').focus();
  await page.keyboard.press('Control+Shift+ArrowRight');
  await is(async () => (await made('Row 29')).props.due, '2026-12-31');
  await embed.getByRole('button', { name: 'Month', exact: true }).click();
  await is(chosen(embed), 'Month');
  await is(async () => {
    const block = (await api('GET', `/api/pages/${doc.id}`)).content.blocks.find((b) => b.id === 'db');
    return JSON.parse(block.local).views[0].timelineScale;
  }, 'month');
  assert.equal(await kept(), null, 'the document changed the database’s own view');
  await shot(page, 'timeline-embed');

  // ---- Ten years, from a day long ago ----
  await dates('Launch', '2017-01-02', '2017-02-10');
  await page.goto(`${base}/p/${tasks.id}`);
  await line(plan, 'Launch').waitFor();
  await is(chosen(page), 'Month');
  assert(await page.locator('[data-today]').isVisible(), 'it does not open on today');
  await is(period(page), await period(page)());
  await link(plan, 'Launch').focus();
  await eventually(() => inSight(page, plan, 'Launch'));
  await is(async () => (await period(page)()).includes('2017'), true);

  assert.deepEqual(errors, []);
  console.log('ok: bars between their dates, moved by days');
});
