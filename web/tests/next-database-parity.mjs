import assert from 'node:assert/strict';
import { eventually, signIn, withNextFixture } from './fixture.mjs';
import { OPTIONS, seedDatabase } from './database-seed.mjs';

// Both frontends show the same table (spec 035, SC-001, T020): the same rows
// in the same order with the same totals, for every table view of one seeded
// database. Which rows a view asks for (the armed-filter rule, copied in
// database/viewQuery.ts) and their order are read from the requests and the
// screen of each. Each later slice adds its part: filters, groups.

// Each a way the two could differ: an unfinished condition that must not
// filter, a finished one, sorts by each kind of value, an order of columns.
const VIEWS = [
  { id: 'all', name: 'All', type: 'table' },
  { id: 'half', name: 'Half a filter', type: 'table', filters: [{ property: 'kind', op: 'is', value: '' }, { property: 'due', op: 'gt', value: 'today-' }, { property: 'due', op: 'is', value: 'soon' }] },
  { id: 'between', name: 'Between', type: 'table', filters: [{ property: 'hours', op: 'between', value: '2', value2: '6' }, { property: 'due', op: 'between', value: '2020-01-01' }] },
  { id: 'empty', name: 'Without a date', type: 'table', filters: [{ property: 'due', op: 'is_empty', value: '' }] },
  { id: 'either', name: 'Either', type: 'table', filters: [{ property: 'kind', op: 'is', value: '', values: ['web', 'print'] }], sort: { property: 'kind', dir: 'asc' } },
  { id: 'relative', name: 'Before today', type: 'table', filters: [{ property: 'due', op: 'lt', value: 'today' }] },
  { id: 'hours', name: 'By hours', type: 'table', sort: { property: 'hours', dir: 'desc' }, colOrder: ['step', 'hours'], hidden: ['files', 'seen'] },
  { id: 'step', name: 'By step', type: 'table', sort: { property: 'step', dir: 'asc' } },
  { id: 'due', name: 'By date', type: 'table', sort: { property: 'due', dir: 'asc' }, hidden: ['check'] },
  { id: 'note', name: 'By note', type: 'table', sort: { property: 'note', dir: 'desc' } },
];

// The new frontend writes thousands apart ("1,559"); the number is the same.
const words = (all) => all.map((x) => x.replace(/\s+/g, ' ').replace(/(\d),(\d{3})/g, '$1$2').trim()).filter(Boolean);
const theirs = {};
let database;

await withNextFixture(
  async ({ browser, base, owner }) => {
    const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'en-US' });
    await (await signIn(context, base, owner)).close();
    const page = await context.newPage();
    await page.goto(`${base}/p/${database}`);
    for (const v of VIEWS) {
      await page.getByRole('tab', { name: v.name, exact: true }).click();
      const grid = page.getByRole('grid', { name: `Tasks: ${v.name}`, exact: true });
      // The foot comes with the last row.
      await grid.locator('tfoot').waitFor();
      // Scrolled through: only the rows near the screen are drawn.
      const seen = new Map();
      for (let y = 0; ; y += 700) {
        await page.evaluate((to) => window.scrollTo(0, to), y);
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        for (const [at, name] of await grid.locator('tr[data-row]').evaluateAll((all) => all.map((r) => [Number(r.getAttribute('aria-rowindex')), r.querySelector('a').textContent]))) seen.set(at, name);
        if (await page.evaluate(() => window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 1)) break;
      }
      await page.evaluate(() => window.scrollTo(0, 0));
      const old = theirs[v.name];
      const rows = [...seen].sort((a, b) => a[0] - b[0]).map(([, name]) => name);
      assert.deepEqual(rows, old.rows, `${v.name}: other rows, or another order`);
      assert.deepEqual(words(await grid.locator('tfoot td').allTextContents()), words(old.foot), `${v.name}: other totals`);
      // The checkbox that leads has its name for a screen reader alone.
      const heads = await grid.locator('thead th:not([aria-label])').allTextContents();
      assert.deepEqual(words(heads).map((h) => h.toLowerCase()), words(old.heads).map((h) => h.toLowerCase()).filter((h) => h !== 'ready'), `${v.name}: other columns`);
    }
  },

  async ({ context, base }) => {
    const api = async (method, path, data) => {
      const r = await context.request.fetch(base + path, { method, data });
      assert(r.ok(), `${method} ${path}: HTTP ${r.status()} ${await r.text()}`);
      return r.json();
    };
    const me = (await api('GET', '/api/me')).user;
    const ws = (await api('GET', '/api/workspaces'))[0];
    const { tasks } = await seedDatabase(api, { workspaceId: ws.id, person: me.id, views: VIEWS });
    database = tasks.id;
    // Enough rows for a second batch, with ties, and words whose order is a
    // matter of language.
    const kinds = OPTIONS.map((o) => o.id);
    const steps = ['todo', 'doing', 'done'];
    for (let i = 0; i < 230; i++) {
      const props = { note: ['Ärger', 'arm', 'Zebra', 'zoo', 'Item 10', 'Item 9'][i % 6] };
      if (i % 3) props.hours = (i * 7) % 11;
      if (i % 4) props.kind = kinds[i % 3];
      if (i % 5) props.step = steps[(i * 2) % 3];
      if (i % 2) props.due = `20${20 + (i % 15)}-0${1 + (i % 9)}-11`;
      if (i % 7 === 0) props.check = true;
      await api('POST', '/api/pages', { parentId: tasks.id, title: `Row ${i}`, props });
    }
    const page = await context.newPage();
    await page.goto(`${base}/p/${tasks.id}`);
    for (const v of VIEWS) {
      await page.locator('.collection-toolbar').getByText(v.name, { exact: true }).first().click();
      // Its rows arrive in batches: read until nothing changes for a while.
      let last = '';
      let still = 0;
      await eventually(async () => {
        theirs[v.name] = await page.locator('table.db-table').first().evaluate((table) => ({
          rows: [...table.querySelectorAll('tr[data-row-id] .db-title-link')].map((a) => a.textContent),
          heads: [...table.querySelectorAll('thead th')].map((h) => h.innerText.trim()),
          foot: [...table.querySelectorAll('tr.db-calc-row td')].map((d) => d.textContent.trim()),
        }));
        const now = JSON.stringify(theirs[v.name]);
        still = now === last ? still + 1 : 0;
        last = now;
        return still >= 5 && theirs[v.name].rows.length > 0;
      });
    }
    assert.equal(theirs.All.rows.length, 234);
    assert.equal(theirs['Half a filter'].rows.length, 234, 'an unfinished condition filtered');
  },
);
console.log(`ok — ${VIEWS.length} views: the same columns, rows, order and totals in both frontends`);
