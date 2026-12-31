import assert from 'node:assert/strict';
import { eventually, withFixture } from './fixture.mjs';

// From one chart to another that is grouped by something else (#1629). The
// numbers of the first stay until those of the second are there, and were read
// with the settings of the second: a status's "todo" taken for a month, which
// no date can be made of, and the whole view was an error. Held back here, the
// new numbers take long enough to see what stands there meanwhile.
await withFixture(async ({ page, api, base, workspace }) => {
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const c = await api('POST', '/api/pages', { title: 'Tasks', type: 'collection', workspaceId: workspace.id });
  const options = ['To do', 'Done'].map((name, i) => ({ id: `s${i}`, name, color: '#337ea9' }));
  const views = [
    { id: 'status', name: 'By status', type: 'chart', groupBy: 'status' },
    { id: 'due', name: 'By month', type: 'chart', groupBy: 'due', groupPeriod: 'month' },
  ];
  await api('PUT', `/api/collections/${c.id}`, { schema: [{ id: 'status', name: 'Status', type: 'select', options }, { id: 'due', name: 'Due', type: 'date' }], views });
  for (let i = 0; i < 3; i++) await api('POST', '/api/pages', { parentId: c.id, title: `Task ${i + 1}`, props: { status: `s${i % 2}`, due: `2026-0${i + 1}-10` } });

  const figure = page.locator('figure.chart');
  const labels = () => figure.locator('.chart-group .chart-group-label').allInnerTexts();
  const shows = (want, why) => eventually(async () => (await labels()).join() === want).catch(async () => assert.fail(`${why}: ${(await labels()).join() || (await page.locator('body').innerText()).slice(-300)}`));
  const STATUS = 'To do,Done';
  const MONTHS = 'Jan 26,Feb 26,Mar 26';
  const broken = page.getByText('This view hit an error');
  let gate = Promise.resolve();
  let asked = 0;
  let refuse = false;
  await page.route('**/aggregate', async (route) => {
    asked++;
    await gate;
    if (refuse) await route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"made up"}' });
    else await route.continue();
  });
  /** Does something whose numbers are held back, and looks before they come. */
  const held = async (act, look) => {
    let answer;
    asked = 0;
    gate = new Promise((r) => (answer = r));
    await act();
    // A chart that breaks asks for nothing, so either ends the wait.
    await eventually(async () => asked > 0 || (await broken.count()) > 0);
    assert.equal(await broken.count(), 0, 'the view broke on numbers read with the wrong settings');
    await look();
    assert.equal(await broken.count(), 0, 'the view broke while its numbers were on their way');
    answer();
  };
  const tab = (name) => page.locator('.collection-toolbar').getByText(name, { exact: true }).first().click();

  await page.goto(`${base}/p/${c.id}`);
  await shows(STATUS, 'the first chart');

  // ---- Another view, with the rows of a group listed ----
  await figure.locator('.chart-group').first().click();
  await figure.locator('.chart-rows').waitFor();
  await held(
    () => tab('By month'),
    async () => {
      await shows(STATUS, 'until its numbers come, the chart is the one before');
      assert.match(await figure.locator('figcaption').innerText(), /Status/, 'numbers by status are said to be by date');
    },
  );
  await shows(MONTHS, 'the second chart');
  assert.match(await figure.locator('figcaption').innerText(), /Due/);
  assert.equal(await figure.locator('.chart-rows').count(), 0, 'the rows of a group of the first chart are still listed');
  await held(() => tab('By status'), () => shows(MONTHS, 'and the way back'));
  await shows(STATUS, 'the first chart again');

  // ---- Its numbers do not come: the chart before does not stand in for it ----
  refuse = true;
  await tab('By month');
  await figure.getByRole('alert').waitFor();
  assert.equal(await figure.locator('.chart-group').count(), 0, 'the chart by status still stands under By month');
  refuse = false;
  await tab('By status');
  await shows(STATUS, 'the first chart after a failure');

  // ---- Another property, chosen in the settings ----
  await page.locator('.chart-settings').getByRole('button', { name: 'Chart settings' }).click();
  const panel = page.getByRole('dialog', { name: 'Chart settings' });
  await panel.getByRole('switch', { name: 'To do' }).waitFor();
  await held(
    async () => {
      await panel.getByRole('combobox', { name: 'What to show' }).click();
      await page.getByRole('option', { name: 'Due', exact: true }).click();
    },
    async () => {
      await shows(STATUS, 'a changed setting');
      assert.equal(await panel.locator('.chart-panel-groups').getByRole('switch').count(), 0, 'a status can be hidden from a chart by month');
    },
  );
  await shows(MONTHS, 'the chart by month');
  await panel.getByRole('switch', { name: 'Jan 26' }).waitFor();

  // ---- One number for all rows, and back to months with the settings open ----
  const kind = (name) => panel.getByLabel(name, { exact: true }).first().click();
  await kind('Number');
  await figure.locator('.chart-number').waitFor();
  await held(() => kind('Vertical bars'), async () => assert.equal(await figure.locator('.chart-number').count(), 1, 'the number does not stay until the months are there'));
  await shows(MONTHS, 'months again');

  // ---- The property itself changes while the settings are open ----
  const what = async (name) => {
    await panel.getByRole('combobox', { name: 'What to show' }).click();
    await page.getByRole('option', { name, exact: true }).click();
  };
  const due = { id: 'due', name: 'Due', type: 'date' };
  await what('Status');
  await panel.getByRole('switch', { name: 'To do' }).waitFor();
  // Another type, by someone else: its groups can still be hidden.
  await api('PUT', `/api/collections/${c.id}`, { schema: [{ id: 'status', name: 'Kind', type: 'multiselect', options }, due] });
  await eventually(async () => /Kind/.test(await figure.locator('figcaption').innerText()));
  await panel.getByRole('switch', { name: 'To do' }).waitFor();
  // Deleted: the server lets the chart group by what is left.
  await api('PUT', `/api/collections/${c.id}`, { schema: [due] });
  await shows(MONTHS, 'the chart by the property that is left');
  assert.equal(await broken.count(), 0);
  assert.deepEqual(errors, []);
});
console.log('ok — from a chart by status to one by date and back: by its tab and in the settings');
