import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { AxeBuilder } from '@axe-core/playwright';
import { eventually, focusIn, signIn, withNextFixture } from './fixture.mjs';
import { seedDatabase } from './database-seed.mjs';

// The chart of the new frontend (spec 036, slice 8, T041 to T045): a view made
// into a chart, its kind, what it is grouped by and its value; every group with
// its name and value for a keyboard and a screen reader; the rows behind a
// group, by the picture and by the keyboard; groups hidden, more of them than
// are drawn, one bar for each row; the picture kept as a file and copied; what
// it says without anything to draw; locked, for a reader, on a phone and in a
// document. That it shows what the current frontend shows is
// next-database-parity.mjs. With NIGARI_SHOTS=<folder> it also takes the
// pictures for the review.

const VIEWS = [
  { id: 'c', name: 'By kind', type: 'chart', groupBy: 'kind' },
  { id: 'all', name: 'All', type: 'table' },
  { id: 'web', name: 'Web hours', type: 'chart', groupBy: 'step', agg: 'sum', aggProp: 'hours', filters: [{ property: 'kind', op: 'is', value: 'web' }] },
];

await withNextFixture(async ({ browser, base, owner }) => {
  const scale = process.env.NIGARI_SHOTS ? 2 : 1;
  const wide = { viewport: { width: 1280, height: 1000 }, locale: 'en-US', timezoneId: 'Europe/Brussels' };
  const context = await browser.newContext({ ...wide, deviceScaleFactor: scale, permissions: ['clipboard-read', 'clipboard-write'] });
  await (await signIn(context, base, owner)).close();
  const api = async (method, path, data) => {
    const r = await context.request.fetch(base + path, { method, data });
    assert(r.ok(), `${method} ${path}: HTTP ${r.status()} ${await r.text()}`);
    return r.json();
  };
  const me = (await api('GET', '/api/me')).user;
  const ws = (await api('GET', '/api/workspaces'))[0];
  const { tasks, rows, schema } = await seedDatabase(api, { workspaceId: ws.id, person: me.id, views: VIEWS });
  await api('PATCH', `/api/pages/${rows.Brochure.id}`, { propsPatch: { due: '2020-05-02' } });
  const doc = await api('POST', '/api/pages', { title: 'Plan', workspaceId: ws.id });
  await api('PATCH', `/api/pages/${doc.id}`, {
    content: { format: 'plate', blocks: [{ type: 'p', id: 'above', children: [{ text: 'Above' }] }, { type: 'database', id: 'db', collectionId: tasks.id, local: JSON.stringify({ v: 2, viewId: 'own', views: [{ id: 'own', name: 'Ours', type: 'chart', groupBy: 'kind', filters: [{ property: 'hours', op: 'gt', value: '1' }] }] }), children: [{ text: '' }] }] },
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
  const axe = async (p, what) => {
    const { violations } = await new AxeBuilder({ page: p }).exclude('[data-base-ui-focus-guard]').analyze();
    assert.deepEqual(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes[0].target}`), [], `axe: ${what}`);
  };
  const shot = async (p, name) => {
    if (!process.env.NIGARI_SHOTS) return;
    for (const colorScheme of ['dark', 'light']) {
      await p.emulateMedia({ colorScheme });
      // The buttons' colours fade over, and the chart is drawn anew.
      await new Promise((r) => setTimeout(r, 500));
      await p.screenshot({ path: join(process.env.NIGARI_SHOTS, `${name}${colorScheme === 'dark' ? '-dark' : ''}.png`) });
    }
  };
  const chart = (p, caption) => p.getByRole('figure', { name: caption, exact: true });
  const group = (box) => box.getByRole('group', { name: 'Groups in this chart' });
  /** Every group with its value, as a screen reader has them. */
  const said = (box) => async () => (await group(box).getByRole('button').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ').trim());
  const part = (box, name) => group(box).getByRole('button', { name });
  const behind = (p, name) => p.getByRole('region', { name: `Rows in ${name}`, exact: true });
  const titles = (box) => () => box.locator('[data-row] a').allInnerTexts();
  const onPart = (name) => is(() => page.evaluate(() => document.activeElement?.textContent.replace(/ [^ ]*$/, '')), name, 'the focus is elsewhere');
  const open = (p, name) => p.getByRole('tab', { name, exact: true }).click();
  const view = async (id = 'c') => (await api('GET', `/api/collections/${tasks.id}`)).views.find((v) => v.id === id);
  const keeps = (read, want, why) => is(async () => read(await view()), want, why);
  const reset = () => api('PUT', `/api/collections/${tasks.id}`, { schema, views: VIEWS });

  // ---- A table made into a chart ----
  const page = watch(await context.newPage());
  const fetched = [];
  page.on('request', (r) => fetched.push(r.url()));
  const chunk = (name) => fetched.some((u) => u.includes(name));
  const settings = page.getByRole('dialog', { name: 'Chart settings' });
  /** A few choices are a menu, many a list. */
  const pick = (p, value) => p.getByRole('menuitemradio', { name: value, exact: true }).or(p.getByRole('option', { name: value, exact: true }));
  const choose = async (label, value) => {
    await settings.getByRole('button', { name: `${label}: ` }).click();
    await pick(page, value).click();
    await pick(page, value).waitFor({ state: 'detached' });
  };
  const asRows = () => fetched.filter((u) => u.includes(`/collections/${tasks.id}/rows`)).length;
  await page.goto(`${base}/p/${tasks.id}`);
  const kinds = chart(page, 'Count of rows by Kind');
  await is(said(kinds), ['Website 2', 'Print 1', 'No value 1']);
  assert(chunk('ChartView'), 'the chunk has another name: the check below checks nothing');
  assert(!chunk('TableView') && !chunk('BoardView') && !chunk('ListView'), 'a chart fetched another kind of view (SC-005)');
  assert.equal(asRows(), 0, 'a chart asked for the rows it does not show');
  await kinds.getByText('3 groups · largest: Website, 2').waitFor();
  await axe(page, 'a chart');
  await shot(page, 'chart');

  await open(page, 'All');
  await page.getByRole('link', { name: 'Launch', exact: true }).waitFor();
  await open(page, 'All');
  await page.getByRole('menuitem', { name: /^Layout/ }).click();
  await page.getByRole('menuitemradio', { name: 'Chart', exact: true }).click();
  await kinds.waitFor();
  await is(async () => (({ type, groupBy }) => [type, groupBy])(await view('all')), ['chart', 'kind']);
  await page.keyboard.press('Escape');
  await reset();

  // ---- Its kind, its grouping and its value ----
  await open(page, 'By kind');
  await is(said(kinds), ['Website 2', 'Print 1', 'No value 1']);
  await page.getByRole('button', { name: 'Chart settings' }).click();
  await axe(page, 'the settings');
  await shot(page, 'chart-settings');
  await choose('Chart', 'Horizontal bars');
  await keeps((v) => v.chartKind, 'hbar');
  await choose('What to show', 'Step');
  const steps = chart(page, 'Count of rows by Step');
  await is(said(steps), ['Next 2', 'Doing 1', 'Shipped 1']);
  await choose('Group by', 'Status group');
  await is(said(steps), ['To-do 2', 'In progress 1', 'Complete 1']);
  await choose('Value', 'Sum');
  await is(said(chart(page, 'Sum of Hours by Step')), ['To-do 2.5', 'In progress 8', 'Complete 3']);
  await keeps((v) => [v.agg, v.aggProp, v.statusGroups], ['sum', 'hours', true]);
  await chart(page, 'Sum of Hours by Step').getByText('1 row has no number in Hours and is left out.').waitFor();
  await choose('Sort', 'Value, high to low');
  await is(said(chart(page, 'Sum of Hours by Step')), ['In progress 8', 'Complete 3', 'To-do 2.5']);
  await choose('What to show', 'Due');
  await choose('Sort', 'Automatic');
  const dates = chart(page, 'Sum of Hours by Due');
  // A month without rows is one all the same.
  await is(said(dates), ['Mar 2020 8', 'Apr 2020 0', 'May 2020 2.5', 'No value 3']);
  await choose('Period', 'Year');
  await is(said(dates), ['2020 10.5', 'No value 3']);
  await choose('Period', 'Week');
  await is(async () => (await said(dates)())[0], 'Week 11, 2020 8');
  await choose('Period', 'Day');
  await is(async () => (await said(dates)())[0], 'Mar 14, 2020 8');
  await keeps((v) => [v.chartSort ?? null, v.groupPeriod], [null, 'day']);
  await choose('Chart', 'Number');
  await page.getByRole('textbox', { name: 'Title' }).fill('Hours planned');
  await page.keyboard.press('Enter');
  await keeps((v) => [v.chartKind, v.chartStyle?.title], ['number', 'Hours planned']);
  await page.getByText('13.5', { exact: true }).waitFor();
  await page.keyboard.press('Escape');
  await settings.waitFor({ state: 'detached' });
  await focusIn(page, 'button[aria-label="Chart settings"]');
  await shot(page, 'chart-number');
  await reset();
  await is(said(kinds), ['Website 2', 'Print 1', 'No value 1']);

  // ---- Its look ----
  await page.getByRole('button', { name: 'Chart settings' }).click();
  await choose('Chart', 'Donut');
  await kinds.getByText('Total', { exact: true }).waitFor();
  await settings.getByRole('textbox', { name: 'Total label' }).fill('Tasks');
  await page.keyboard.press('Enter');
  await kinds.getByText('Tasks', { exact: true }).waitFor();
  await choose('Legend', 'Right');
  await choose('Colours', 'Blue');
  await choose('Height', 'Large');
  await settings.getByRole('checkbox', { name: 'Value labels' }).click();
  await settings.getByRole('textbox', { name: 'Caption' }).fill('Counted once a week');
  await page.keyboard.press('Enter');
  await keeps((v) => v.chartStyle, { centerLabel: 'Tasks', legend: 'right', palette: 'blue', height: 'large', labels: true, caption: 'Counted once a week' });
  await kinds.getByText('Counted once a week').waitFor();
  await page.keyboard.press('Escape');
  await shot(page, 'chart-donut');
  // Hidden, the legend is still a keyboard's.
  await page.getByRole('button', { name: 'Chart settings' }).click();
  await choose('Legend', 'Hidden');
  await is(async () => (await group(kinds).boundingBox())?.height ?? 0, 0, 'the hidden legend is in sight');
  await page.keyboard.press('Escape');
  await focusIn(page, 'button[aria-label="Chart settings"]');
  await page.keyboard.press('Tab');
  await is(async () => (await group(kinds).boundingBox()).height > 20, true, 'the legend in use is out of sight');
  await reset();

  // ---- The rows behind a group, by the keyboard ----
  await is(said(kinds), ['Website 2', 'Print 1', 'No value 1']);
  await is(() => group(kinds).getByRole('button').evaluateAll((all) => all.filter((el) => el.tabIndex === 0).length), 1, 'more than one Tab stop');
  await part(kinds, 'Website').focus();
  // What the focus is on is lit, and said over it.
  await page.getByText('Click to view data').waitFor();
  await shot(page, 'chart-focus');
  await page.keyboard.press('End');
  await onPart('No value');
  await page.keyboard.press('ArrowRight');
  await onPart('No value');
  await page.keyboard.press('Home');
  await onPart('Website');
  await page.keyboard.press('Enter');
  await is(titles(behind(page, 'Website')), ['Launch', 'Contact page']);
  assert.equal(await part(kinds, 'Website').getAttribute('aria-pressed'), 'true');
  await axe(page, 'the rows behind a group');
  await part(kinds, 'Website').blur();
  await shot(page, 'chart-rows');
  // They are the view's rows: renamed there, and the numbers follow a change.
  await behind(page, 'Website').getByRole('link', { name: 'Launch', exact: true }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Rename' }).click();
  await focusIn(page, 'input');
  await page.keyboard.type('Launched');
  await page.keyboard.press('Enter');
  await is(async () => (await api('GET', `/api/pages/${rows.Launch.id}`)).title, 'Launched');
  await api('PATCH', `/api/pages/${rows.Launch.id}`, { title: 'Launch', propsPatch: { kind: 'print' } });
  await is(said(kinds), ['Website 1', 'Print 2', 'No value 1']);
  await is(titles(behind(page, 'Website')), ['Contact page']);
  await api('PATCH', `/api/pages/${rows.Launch.id}`, { propsPatch: { kind: 'web' } });
  await behind(page, 'Website').getByRole('button', { name: 'Close' }).click();
  await behind(page, 'Website').waitFor({ state: 'detached' });
  await onPart('Website');

  // ---- And in the picture ----
  const canvas = kinds.locator('canvas');
  const at = async (x, y) => {
    const b = await canvas.boundingBox();
    return [b.x + b.width * x, b.y + b.height * y];
  };
  await page.mouse.move(...(await at(0.5, 0.8)));
  await page.getByText('Click to view data').waitFor();
  await page.mouse.click(...(await at(0.5, 0.8)));
  await is(titles(behind(page, 'Print')), ['Brochure']);
  // The one without a value is a group like another.
  await part(kinds, 'No value').click();
  await is(titles(behind(page, 'No value')), ['Bare']);
  await part(kinds, 'No value').click();
  await behind(page, 'No value').waitFor({ state: 'detached' });
  // From one to another: never the first one's rows under the second's name,
  // however long the answer takes.
  await part(kinds, 'Website').click();
  await is(titles(behind(page, 'Website')), ['Launch', 'Contact page']);
  let answer;
  const held = new Promise((r) => (answer = r));
  await page.route(`**/collections/${tasks.id}/rows?**`, async (route) => (await held, route.continue()));
  await part(kinds, 'Print').click();
  await behind(page, 'Print').getByText('Loading…').waitFor();
  assert.deepEqual(await titles(behind(page, 'Print'))(), []);
  answer();
  await is(titles(behind(page, 'Print')), ['Brochure']);
  await page.unroute(`**/collections/${tasks.id}/rows?**`);
  // Hidden, it has no rows to list either.
  await api('PUT', `/api/collections/${tasks.id}`, { views: VIEWS.map((v) => (v.id === 'c' ? { ...v, hiddenGroups: ['print'], showZero: true } : v)) });
  await is(said(kinds), ['Website 2', 'App 0', 'No value 1']);
  await behind(page, 'Print').waitFor({ state: 'detached' });
  // One with no rows is not a database without any.
  await part(kinds, 'App').click();
  await behind(page, 'App').getByText('No rows yet.', { exact: true }).waitFor();
  await reset();
  await is(said(kinds), ['Website 2', 'Print 1', 'No value 1']);

  // ---- The filters stay, for the rows behind too ----
  await open(page, 'Web hours');
  const hours = chart(page, 'Sum of Hours by Step');
  await is(said(hours), ['Doing 8', 'Shipped 3']);
  await part(hours, 'Shipped').click();
  await is(titles(behind(page, 'Shipped')), ['Contact page']);
  await open(page, 'By kind');
  await is(said(kinds), ['Website 2', 'Print 1', 'No value 1']);
  assert.equal(await page.getByRole('region', { name: /^Rows in/ }).count(), 0, 'the rows of another chart are still there');

  // ---- As a table, and groups that are hidden ----
  await page.getByRole('button', { name: 'Show as table' }).click();
  const table = kinds.getByRole('table', { name: 'Count of rows by Kind' });
  const cells = () => table.getByRole('row').evaluateAll((all) => all.map((r) => [...r.children].map((c) => c.textContent)));
  await is(cells, [['Kind', 'Count all', 'Rows'], ['Website', '2', '2'], ['Print', '1', '1'], ['No value', '1', '1']]);
  await page.getByRole('button', { name: 'Chart settings' }).click();
  await settings.getByRole('button', { name: /^Groups/ }).click();
  const hiding = page.getByRole('dialog', { name: 'Groups' });
  await hiding.getByRole('option', { name: 'Print', exact: true }).click();
  await keeps((v) => v.hiddenGroups, ['print']);
  await is(said(kinds), ['Website 2', 'No value 1']);
  await is(cells, [['Kind', 'Count all', 'Rows'], ['Website', '2', '2'], ['Print (hidden)', '1', '1'], ['No value', '1', '1']]);
  await shot(page, 'chart-groups');
  await hiding.getByRole('button', { name: 'Hide all' }).click();
  await page.getByText('Every group of this chart is hidden.').waitFor();
  await page.keyboard.press('Escape');
  await hiding.waitFor({ state: 'detached' });
  await kinds.getByRole('button', { name: 'Show all' }).click();
  await is(said(kinds), ['Website 2', 'Print 1', 'No value 1']);
  await page.getByRole('button', { name: 'Show as table' }).click();
  await reset();

  // ---- As a picture ----
  await is(said(kinds), ['Website 2', 'Print 1', 'No value 1']);
  const save = async (how) => {
    await page.getByRole('button', { name: 'Save chart as' }).click();
    await page.getByRole('dialog', { name: 'Save chart as' }).getByRole('button', { name: how }).click();
  };
  const [file] = await Promise.all([page.waitForEvent('download'), save('Download PNG')]);
  assert.equal(file.suggestedFilename(), 'By kind.png');
  const png = await readFile(await file.path());
  assert.equal(png.subarray(1, 4).toString(), 'PNG');
  assert(png.readUInt32BE(16) >= 2 * (await canvas.boundingBox()).width, 'the picture is not drawn at twice its pixels');
  if (process.env.NIGARI_SHOTS) await file.saveAs(join(process.env.NIGARI_SHOTS, 'chart-saved.png'));
  await save('Copy as PNG');
  await page.getByText('Chart copied as a picture.').waitFor();
  assert.deepEqual(await page.evaluate(async () => (await navigator.clipboard.read())[0].types), ['image/png']);
  await page.getByRole('button', { name: 'Dismiss' }).click();

  // ---- A new row, which a chart has no place for ----
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await page.getByText('A row was added.').waitFor();
  await is(said(kinds), ['Website 2', 'Print 1', 'No value 2']);
  await page.getByRole('button', { name: 'Dismiss' }).click();
  const made = (await api('GET', `/api/collections/${tasks.id}/rows?limit=100`)).rows.find((r) => !r.title);
  await api('DELETE', `/api/pages/${made.id}`);

  // ---- One bar for each row, which opens its row ----
  await page.getByRole('button', { name: 'Chart settings' }).click();
  await choose('What to show', 'Each row');
  const each = chart(page, 'Hours of each row');
  await is(said(each), ['Launch 8', 'Contact page 3', 'Brochure 2.5']);
  await page.keyboard.press('Escape');
  await each.getByText('3 bars · largest: Launch, 8').waitFor();
  assert.equal(await part(each, 'Launch').getAttribute('aria-pressed'), null, 'a bar that opens its row says it can be pressed in');
  await part(each, 'Brochure').click();
  await eventually(() => new URL(page.url()).pathname === `/p/${rows.Brochure.id}` || new URL(page.url()).searchParams.size > 0);
  await page.goto(`${base}/p/${tasks.id}`);
  await reset();

  // ---- More groups than are drawn ----
  const many = Array.from({ length: 15 }, (_, i) => ({ id: `o${i}`, name: `Kind ${i}`, color: '#337ea9' }));
  await api('PUT', `/api/collections/${tasks.id}`, { schema: schema.map((p) => (p.id === 'kind' ? { ...p, options: [...p.options, ...many] } : p)), views: VIEWS });
  const extra = [];
  for (const { id } of many) extra.push((await api('POST', '/api/pages', { parentId: tasks.id, title: `Row ${id}`, props: { kind: id } })).id);
  // Once they are all in: the chart follows each of them as it is made.
  let drawn = [];
  await is(async () => (drawn = await said(kinds)()).reduce((sum, g) => sum + Number(g.split(' ').pop()), 0), 19, 'a row is counted nowhere');
  assert(drawn.some((g) => /^Other \d+$/.test(g)), 'no group stands for the rest');
  assert(drawn.length < 18, `all ${drawn.length} groups are drawn`);
  await part(kinds, /^Other/).click();
  // Several groups at once, and as many rows as it counts.
  await is(async () => (await titles(behind(page, 'Other'))()).length, Number(drawn.find((g) => g.startsWith('Other')).slice(6)), 'Other lists other rows than it counts');
  // Another order folds others into it, and the list goes along.
  const folded = await titles(behind(page, 'Other'))();
  await api('PUT', `/api/collections/${tasks.id}`, { views: VIEWS.map((v) => (v.id === 'c' ? { ...v, chartSort: 'label_desc' } : v)) });
  await is(async () => {
    const [list, bars] = [await titles(behind(page, 'Other'))(), (await said(kinds)()).filter((g) => /^Kind /.test(g)).map((g) => `Row o${g.split(' ')[1]}`)];
    return list.length > 0 && list.join() !== folded.join() && !list.some((r) => bars.includes(r));
  }, true, 'the rows of Other are those of the order before');
  for (const id of extra) await api('DELETE', `/api/pages/${id}`);

  // ---- Numbers that do not come ----
  await reset();
  await is(said(kinds), ['Website 2', 'Print 1', 'No value 1']);
  await page.route('**/aggregate', (route) => route.fulfill({ status: 500, json: { error: 'try later' } }));
  await api('PATCH', `/api/pages/${rows.Bare.id}`, { propsPatch: { kind: 'app' } });
  await kinds.getByRole('alert').waitFor();
  await is(said(kinds), ['Website 2', 'Print 1', 'No value 1'], 'the last numbers are gone');
  await page.unroute('**/aggregate');
  await kinds.getByRole('button', { name: 'Try again' }).click();
  await is(said(kinds), ['Website 2', 'App 1', 'Print 1']);
  await api('PATCH', `/api/pages/${rows.Bare.id}`, { propsPatch: { kind: null } });

  // ---- Nothing to draw with (FR-005) ----
  await api('PUT', `/api/collections/${tasks.id}`, { schema: schema.filter((p) => p.id !== 'kind') });
  await page.getByText('The property this chart groups by no longer exists.').waitFor();
  await reset();
  const bare = await api('POST', '/api/pages', { title: 'Plain', type: 'collection', workspaceId: ws.id });
  await api('PUT', `/api/collections/${bare.id}`, { schema: [{ id: 'note', name: 'Note', type: 'text' }], views: [{ id: 'n', name: 'Total', type: 'chart', chartKind: 'number' }] });
  await page.goto(`${base}/p/${bare.id}`);
  await page.getByText('There is nothing to chart: no rows match.').waitFor();
  await api('POST', '/api/pages', { parentId: bare.id, title: 'One' });
  await chart(page, 'Count all').getByText('1', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Chart settings' }).click();
  await choose('Chart', 'Vertical bars');
  await page.getByText('This database has nothing to group by.').waitFor();
  assert.equal((await api('GET', `/api/collections/${bare.id}`)).views[0].chartKind, 'number', 'a kind it cannot draw was saved');
  // Saved as soon as it can be drawn.
  await api('PUT', `/api/collections/${bare.id}`, { schema: [{ id: 'note', name: 'Note', type: 'text' }, { id: 'ok', name: 'Fine', type: 'checkbox' }] });
  await is(async () => (({ chartKind, groupBy }) => [chartKind, groupBy])((await api('GET', `/api/collections/${bare.id}`)).views[0]), ['bar', 'ok']);
  await is(said(chart(page, 'Count of rows by Fine')), ['Unchecked 1']);
  await page.keyboard.press('Escape');

  // ---- Locked, and for a reader: looked at, saved as a picture, not changed ----
  await api('PUT', `/api/collections/${tasks.id}/lock`);
  await page.goto(`${base}/p/${tasks.id}`);
  await is(said(kinds), ['Website 2', 'Print 1', 'No value 1']);
  await page.getByRole('button', { name: 'Save chart as' }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Chart settings' }).count(), 0, 'a locked view offers its settings');
  await api('DELETE', `/api/collections/${tasks.id}/lock`);
  await page.getByRole('button', { name: 'Chart settings' }).waitFor();
  const reader = { name: 'Rita Reader', email: 'rita@example.test', password: 'next-chart-test-1' };
  await api('POST', '/api/users', { ...reader, workspaces: [{ id: ws.id, role: 'viewer' }] });
  const theirs = await browser.newContext(wide);
  await (await signIn(theirs, base, reader)).close();
  const reading = watch(await theirs.newPage());
  await reading.goto(`${base}/p/${tasks.id}`);
  const readKinds = chart(reading, 'Count of rows by Kind');
  await part(readKinds, 'Website').click();
  await is(titles(behind(reading, 'Website')), ['Launch', 'Contact page']);
  assert.equal(await reading.getByRole('button', { name: 'Chart settings' }).count(), 0, 'a reader is offered the settings');
  await reading.getByRole('button', { name: 'Show as table' }).click();
  await readKinds.getByRole('table', { name: 'Count of rows by Kind' }).waitFor();
  await theirs.close();

  // ---- A phone ----
  const phones = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-US', timezoneId: 'Europe/Brussels', hasTouch: true, isMobile: true, deviceScaleFactor: scale, storageState: await context.storageState() });
  const hand = watch(await phones.newPage());
  await hand.goto(`${base}/p/${tasks.id}`);
  const small = chart(hand, 'Count of rows by Kind');
  await is(said(small), ['Website 2', 'Print 1', 'No value 1']);
  assert.equal(await hand.evaluate(() => document.documentElement.scrollWidth), 390, 'the page is wider than the phone');
  const tiny = () => small.locator('button').evaluateAll((all) => all.map((el) => [el.getAttribute('aria-label') || el.textContent, el.getBoundingClientRect()]).filter(([, b]) => b.height < 44 || b.width < 44).map(([n, b]) => `${n} ${b.width}x${b.height}`));
  assert.deepEqual(await tiny(), [], 'targets under 44px');
  await axe(hand, 'a chart on a phone');
  await shot(hand, 'chart-phone');
  await part(small, 'Website').tap();
  await is(titles(behind(hand, 'Website')), ['Launch', 'Contact page']);
  assert.equal(await hand.evaluate(() => document.documentElement.scrollWidth), 390, 'the rows are wider than the phone');
  await behind(hand, 'Website').scrollIntoViewIfNeeded();
  await shot(hand, 'chart-phone-rows');
  await hand.getByRole('button', { name: 'Chart settings' }).tap();
  const sheet = hand.getByRole('dialog', { name: 'Chart settings' });
  await sheet.getByRole('button', { name: 'Done' }).waitFor();
  await shot(hand, 'chart-phone-settings');
  await sheet.getByRole('button', { name: 'Chart: ' }).tap();
  await pick(hand, 'Donut').tap();
  await keeps((v) => v.chartKind, 'donut');
  await sheet.getByRole('button', { name: 'Done' }).tap();
  await sheet.waitFor({ state: 'detached' });
  // A name without room is cut off, its value is not (it went with the name).
  const now = (await api('GET', `/api/collections/${tasks.id}`)).schema;
  const endless = 'A name that somebody typed in one go without thinking of a chart';
  await api('PUT', `/api/collections/${tasks.id}`, { schema: now.map((p) => (p.id === 'kind' ? { ...p, options: p.options.map((o) => (o.id === 'print' ? { ...o, name: endless } : o)) } : p)) });
  await part(small, endless).waitFor();
  const room = await part(small, endless).evaluate((el) => el.getBoundingClientRect().right - [...el.querySelectorAll('span')].pop().getBoundingClientRect().right);
  assert(room >= 0, `the value of a long name is cut off by ${-room}px`);
  await api('PUT', `/api/collections/${tasks.id}`, { schema: now });
  await phones.close();
  await reset();

  // ---- In a document: its own filters, its own settings (#26) ----
  await page.goto(`${base}/p/${doc.id}`);
  await is(said(kinds), ['Website 2', 'Print 1']);
  await part(kinds, 'Print').click();
  await is(titles(behind(page, 'Print')), ['Brochure']);
  await shot(page, 'chart-document');
  await page.getByRole('button', { name: 'Chart settings' }).click();
  await choose('Chart', 'Line');
  await is(async () => {
    const block = (await api('GET', `/api/pages/${doc.id}`)).content.blocks.find((b) => b.type === 'database');
    return JSON.parse(block.local).views[0].chartKind ?? null;
  }, 'line', 'the document did not keep its chart');
  assert.equal((await view()).chartKind ?? null, null, 'the document changed the database’s own view');
  await page.keyboard.press('Escape');
  assert.deepEqual(errors, []);
});
console.log('ok — a chart: made, set, read by keyboard, its rows, its picture; locked, for a reader, on a phone and in a document');
