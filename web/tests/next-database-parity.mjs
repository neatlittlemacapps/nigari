import assert from 'node:assert/strict';
import { eventually, signIn, withNextFixture } from './fixture.mjs';
import { OPTIONS, seedDatabase } from './database-seed.mjs';

// Both frontends show the same table (spec 035, SC-001, T020): the same rows
// in the same order with the same totals, for every table view of one seeded
// database. Which rows a view asks for (the armed-filter rule, copied in
// database/viewQuery.ts) and their order are read from the requests and the
// screen of each. Then every condition of every type of property, one after
// another in one view (T031): the same rows, and a chip that says what it
// asks. And every way a table is grouped (T037): the same groups, rows and
// figures. Rows under rows are drawn in the same order (T048), and views that
// were locked there are locked here, for a colleague too (T045).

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

// Every kind of property that groups, and each setting of a group. Chosen
// calculations are the new frontend's alone (next-groups.mjs).
const GROUPED = [
  { groupBy: 'step' },
  { groupBy: 'step', statusGroups: true, groupReverse: true },
  { groupBy: 'kind', hiddenGroups: ['app'], showEmptyGroups: true },
  { groupBy: 'kind', groupReverse: true, sort: { property: 'hours', dir: 'desc' } },
  { groupBy: 'tags', filters: [{ property: 'hours', op: 'gt', value: '1' }] },
  { groupBy: 'due' },
  { groupBy: 'due', groupPeriod: 'day' },
  { groupBy: 'due', groupPeriod: 'week' },
  { groupBy: 'due', groupPeriod: 'year', groupReverse: true },
  { groupBy: 'check' },
  { groupBy: 'who' },
  { groupBy: 'goal' },
  { groupBy: 'twice' },
  // Kept, and switched off.
  { groupBy: 'step', grouped: false },
].map((v, i) => ({ id: `g${i}`, name: `Group ${i}`, type: 'table', grouped: true, ...v }));
// Every property a board makes columns from, sorted and filtered (spec 036,
// T017); without one named it takes the first.
const BOARDS = [
  { groupBy: 'step' },
  {},
  { groupBy: 'kind', sort: { property: 'hours', dir: 'desc' }, hidden: ['due'] },
  { groupBy: 'tags' },
  { groupBy: 'goal' },
  { groupBy: 'step', filters: [{ property: 'hours', op: 'gt', value: '4' }], sort: { property: 'due', dir: 'asc' } },
].map((v, i) => ({ id: `b${i}`, name: `Columns ${i}`, type: 'board', ...v }));
const theirBoards = {};
// And of what lanes are made (T023): options, all of them; what the rows hold.
const LANED = [
  { groupBy: 'step', subGroupBy: 'kind' },
  { groupBy: 'step', subGroupBy: 'tags', sort: { property: 'hours', dir: 'desc' } },
  { groupBy: 'kind', subGroupBy: 'who' },
  { groupBy: 'kind', subGroupBy: 'goal' },
  { groupBy: 'kind', subGroupBy: 'twice' },
  { groupBy: 'tags', subGroupBy: 'step', filters: [{ property: 'hours', op: 'gt', value: '1' }] },
].map((v, i) => ({ id: `l${i}`, name: `Lanes ${i}`, type: 'board', ...v }));
const theirLanes = {};
// The rows a list and a gallery show, in order (T028), with a list's values
// and a gallery's pictures. A hidden property can hold one.
const FLAT = [
  { type: 'list' },
  // The order its columns had as a table is not a list's (code review).
  { type: 'list', colOrder: ['step', 'tags', 'kind', 'hours', 'note', 'check'], hidden: ['note'] },
  { type: 'list', sort: { property: 'hours', dir: 'desc' }, filters: [{ property: 'kind', op: 'is', value: 'web' }] },
  { type: 'list', grouped: true, groupBy: 'kind', groupReverse: true },
  { type: 'gallery', sort: { property: 'due', dir: 'asc' } },
  { type: 'gallery', cardImage: 'cover', filters: [{ property: 'hours', op: 'gt', value: '4' }] },
  { type: 'gallery', cardImage: 'prop:files', hidden: ['files'] },
  // One that is gone reads as Automatic.
  { type: 'gallery', cardImage: 'prop:gone' },
  { type: 'gallery', cardImage: 'none' },
].map((v, i) => ({ id: `f${i}`, name: `Flat ${i}`, ...v }));
const theirFlat = {};
let flat;
// The rows on each day of this month, in order (T034): no more than three on
// one, as the new calendar counts the rest.
const MONTHS = [{}, { sort: { property: 'hours', dir: 'desc' } }, { filters: [{ property: 'kind', op: 'is', value: 'web' }] }].map((v, i) => ({ id: `m${i}`, name: `Month ${i}`, type: 'calendar', dateProp: 'due', ...v }));
const theirMonths = {};
// The rows of a timeline in order, each with the day it starts on, counted from
// today, and how many it lasts (T039): with an end and without, sorted.
const SPANS = [{ endDateProp: 'till' }, {}, { endDateProp: 'till', sort: { property: 'hours', dir: 'desc' } }].map((v, i) => ({ id: `s${i}`, name: `Span ${i}`, type: 'timeline', dateProp: 'due', ...v }));
const theirSpans = {};
// What a chart draws, in order: every group with its value and its colour, and
// the lines under it (spec 036, T045). Each kind, everything it is grouped by,
// each value and order, what is hidden or folded, one bar for each row.
const CHARTS = [
  { groupBy: 'kind' },
  { groupBy: 'kind', chartKind: 'hbar', agg: 'sum', aggProp: 'hours', chartSort: 'value_asc' },
  { groupBy: 'step', chartKind: 'donut', chartStyle: { palette: 'colorful' } },
  { groupBy: 'step', statusGroups: true, agg: 'avg', aggProp: 'hours', chartSort: 'label_desc' },
  { groupBy: 'due', chartKind: 'line' },
  { groupBy: 'due', groupPeriod: 'week', agg: 'max', aggProp: 'hours', filters: [{ property: 'due', op: 'gt', value: '2026-01-01' }, { property: 'due', op: 'lt', value: '2030-01-01' }] },
  { groupBy: 'due', groupPeriod: 'year', filters: [{ property: 'due', op: 'lt', value: '2030-01-01' }] },
  { groupBy: 'tags', agg: 'min', aggProp: 'hours' },
  { groupBy: 'check', showZero: true, filters: [{ property: 'check', op: 'is', value: 'true' }] },
  { groupBy: 'kind', showZero: true, hiddenGroups: ['web'], filters: [{ property: 'kind', op: 'is', value: 'web' }] },
  { groupBy: 'kind', showEmpty: false, chartStyle: { palette: 'blue', caption: 'Counted by hand' } },
  { groupBy: 'who' },
  { groupBy: 'goal' },
  { groupBy: '__row', agg: 'sum', aggProp: 'hours' },
  { groupBy: '__row', chartKind: 'donut', agg: 'sum', aggProp: 'hours', chartSort: 'label_asc' },
  { groupBy: 'kind', chartKind: 'number', agg: 'avg', aggProp: 'hours', chartStyle: { title: 'Mean' } },
].map((v, i) => ({ id: `c${i}`, name: `Chart ${i}`, type: 'chart', ...v }));
const theirCharts = {};
let dated;
let grouped;
const theirGroups = {};
const days = new Set(['2020-03-14', '2031-01-02']);

// Every condition the current frontend offers for each type
// (CollectionView.tsx), stored as it stores it, and what the chip says.
let goalId;
const me = { id: '', name: '' };
const conditions = () => {
  const empties = (name) => [['is_empty', '', undefined, `${name} is empty`], ['is_not_empty', '', undefined, `${name} is not empty`]];
  const ticked = (name, one, two, words) => [
    ['is', '', { values: [one] }, `${name} is ${words[0]}`],
    ['is_not', '', { values: [one, two] }, `${name} is none of ${words.join(', ')}`],
    ...empties(name),
  ];
  const typed = (name, value, said = value) => [['is', value, undefined, `${name} is ${said}`], ['is_not', value, undefined, `${name} is not ${said}`], ...empties(name)];
  const counted = (name) => [...typed(name, '3'), ['gt', '2.7', undefined, `${name} greater than 2.7`], ['lt', '5', undefined, `${name} less than 5`], ['between', '2', { value2: '6' }, `${name} between 2 and 6`]];
  return Object.entries({
    check: typed('Ready', 'true', 'Checked'),
    note: [...typed('Note', 'Short'), ['contains', 'spr', undefined, 'Note contains spr']],
    hours: counted('Hours'),
    kind: ticked('Kind', 'web', 'print', ['Website', 'Print']),
    tags: ticked('Tags', 'web', 'print', ['Website', 'Print']),
    step: [...ticked('Step', 'doing', 'done', ['Doing', 'Shipped']), ['group_is', '', { values: ['complete'] }, 'Step is Complete (group)'], ['group_is_not', '', { values: ['complete', 'in_progress'] }, 'Step is none of Complete, In progress (group)']],
    due: [...typed('Due', '2020-03-14', 'Mar 14, 2020'), ['gt', 'today-7d', undefined, 'Due after 7 days ago'], ['lt', 'tomorrow', undefined, 'Due before tomorrow'], ['between', '2020-01-01', { value2: 'today' }, 'Due between Jan 1, 2020 and today']],
    link: typed('Link', 'https://example.com/a'),
    who: [...typed('Who', me.id, me.name), ['contains', 'a', undefined, 'Who contains a']],
    goal: [['is', '', { values: [goalId] }, 'Goal is Grow'], ['is_not', '', { values: [goalId] }, 'Goal is not Grow'], ...empties('Goal')],
    list: empties('Steps'),
    files: empties('Papers'),
    twice: counted('Twice'),
  }).flatMap(([property, all]) => all.map(([op, value, more, chip]) => ({ filter: { property, op, value, ...more }, chip })));
};
let small;
// Rows under rows, one of them under two, as each view orders the rows.
const TREES = [
  { id: 'hand', name: 'Tree', type: 'table', subItemProp: 'parts' },
  { id: 'hours', name: 'Tree by hours', type: 'table', subItemProp: 'parts', sort: { property: 'hours', dir: 'desc' } },
  { id: 'web', name: 'Tree on the web', type: 'table', subItemProp: 'parts', filters: [{ property: 'kind', op: 'is', value: 'web' }] },
];
const theirTrees = {};
let tree;
const colleague = { name: 'Bob Builder', email: 'bob@example.test', password: 'next-parity-test-2' };
const theirAnswers = [];
/** Puts one condition on the view, and what the open page then asks for and gets. */
async function ask(api, page, filter) {
  // As both send it: short when it is one value, else as JSON.
  const is = (sent) => (sent.startsWith('{') ? JSON.parse(sent).property === filter.property && JSON.parse(sent).op === filter.op : sent.startsWith(`${filter.property}:${filter.op}:`));
  const asked = page.waitForResponse((r) => {
    const u = new URL(r.url());
    return u.pathname === `/api/collections/${small}/rows` && u.searchParams.getAll('filter').some(is);
  });
  await api('PUT', `/api/collections/${small}`, { views: [{ id: 'one', name: 'One', type: 'table', filters: [filter] }] });
  return (await (await asked).json()).rows.map((r) => r.title);
}
const caller = (context, base) => async (method, path, data) => {
  const r = await context.request.fetch(base + path, { method, data });
  assert(r.ok(), `${method} ${path}: HTTP ${r.status()} ${await r.text()}`);
  return r.json();
};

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
    // Many groups, above the rows that are drawn at once: a group is drawn
    // when it comes near, header and all (T038), and none is missed.
    const api = caller(context, base);
    const view = { id: 'days', name: 'Days', type: 'table', groupBy: 'due', groupPeriod: 'day' };
    await api('PUT', `/api/collections/${database}`, { views: [view] });
    await page.goto(`${base}/p/${database}`);
    // Every row is here first: the first few of a loading table are all drawn.
    await page.locator('tfoot').waitFor();
    await api('PUT', `/api/collections/${database}`, { views: [{ ...view, grouped: true }] });
    const headers = page.locator('button[aria-label^="Rows of "]');
    await headers.first().waitFor();
    const all = days.size + 1;
    assert(all > 30, `only ${all} groups`);
    assert((await headers.count()) < all, 'every group is drawn at once');
    const met = new Set();
    for (let y = 0; ; y += 500) {
      await page.evaluate((to) => window.scrollTo(0, to), y);
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      for (const h of await headers.evaluateAll((bs) => bs.map((b) => b.closest('[data-line]').dataset.line))) met.add(h);
      if (await page.evaluate(() => window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 1)) break;
    }
    assert.deepEqual([...met].sort(), [...days, ''].map((d) => `group ${d}`).sort(), 'a group is missed while scrolling');
    // The keyboard goes on into groups that were not drawn.
    await api('PUT', `/api/collections/${database}`, { views: [view] });
    await headers.first().waitFor({ state: 'detached' });
    await page.evaluate(() => window.scrollTo(0, 0));
    await api('PUT', `/api/collections/${database}`, { views: [{ ...view, grouped: true }] });
    await headers.first().waitFor();
    await page.locator('[data-line^="group "]').first().focus();
    const lines = new Set();
    for (let i = 0; i < 120; i++) {
      await page.keyboard.press('ArrowDown');
      const line = await page.evaluate(() => document.activeElement?.closest('[data-line]')?.dataset.line);
      assert(line, `the focus is lost after ${i + 1} arrows`);
      if (line.startsWith('group ')) lines.add(line);
    }
    assert(lines.size > 10, `the arrows reach ${lines.size} groups`);

    await page.goto(`${base}/p/${grouped}`);
    for (const v of GROUPED) {
      await page.getByRole('tab', { name: v.name, exact: true }).click();
      const grid = page.getByRole('grid', { name: `Tasks: ${v.name}`, exact: true });
      await grid.locator('tfoot').waitFor();
      const read = () =>
        grid.evaluate((table) => {
          const out = [];
          for (const tr of table.querySelectorAll('tbody tr')) {
            const line = tr.querySelector('[data-line]')?.dataset.line ?? '';
            const of = (kind) => (line.startsWith(`${kind} `) ? line.slice(kind.length + 1) : null);
            if (of('group') !== null) out.push({ key: of('group'), name: tr.querySelector('[aria-expanded]').getAttribute('aria-label').replace(/^Rows of /, ''), count: tr.querySelector('[role=img][aria-label$=" row"], [role=img][aria-label$=" rows"]').textContent, rows: [], foot: [] });
            // Its rows are counted there too, as the approved drawing has it.
            else if (of('foot') !== null) out.at(-1).foot = [...tr.children].map((c) => c.textContent).filter((x) => !/^[\d,]+ rows?$/.test(x));
            else if (tr.dataset.row !== undefined) (out.at(-1) ?? out[out.push({ key: null, rows: [] }) - 1]).rows.push(tr.querySelector('a[href^="/p/"]').textContent);
          }
          return out;
        });
      const tidy = (all) => all.map((g) => ({ ...g, foot: words(g.foot ?? []) }));
      const want = tidy(theirGroups[v.name]);
      await eventually(async () => JSON.stringify(tidy(await read())) === JSON.stringify(want)).catch(async () => assert.deepEqual(tidy(await read()), want, `${v.name} (${JSON.stringify(v)})`));
    }
    for (const v of BOARDS) {
      await page.getByRole('tab', { name: v.name, exact: true }).click();
      const board = page.getByRole('group', { name: `Tasks: ${v.name}`, exact: true });
      await board.waitFor();
      const read = () =>
        board.evaluate((el) =>
          [...el.querySelectorAll('[role=img][aria-label$=" card"], [role=img][aria-label$=" cards"]')].map((c) => {
            const name = c.parentElement.textContent.slice(0, -c.textContent.length).trim();
            const list = [...el.querySelectorAll('[role=list]')].find((l) => l.getAttribute('aria-label') === name);
            return { name, count: c.textContent, cards: [...(list?.querySelectorAll('a') ?? [])].map((a) => a.textContent.trim()) };
          }),
        );
      const want = theirBoards[v.name];
      await eventually(async () => JSON.stringify(await read()) === JSON.stringify(want)).catch(async () => assert.deepEqual(await read(), want, `${v.name} (${JSON.stringify(v)})`));
    }
    await page.goto(`${base}/p/${flat}`);
    for (const v of FLAT) {
      await page.getByRole('tab', { name: v.name, exact: true }).click();
      const box = page.getByRole(v.type === 'list' ? 'grid' : 'list', { name: `Tasks: ${v.name}`, exact: true });
      await box.waitFor();
      const read = () =>
        box.evaluate((el, type) => {
          if (type === 'list') return [...el.querySelectorAll('tr[data-row]')].map((tr) => `${tr.querySelector('a[href^="/p/"]').lastElementChild.textContent}: ${[...tr.querySelectorAll('td[title]')].map((td) => td.textContent.trim()).join(' | ')}`);
          return [...el.querySelectorAll('[role=listitem]')].map((c) => {
            const over = c.querySelector('a').closest('div').previousElementSibling;
            const kind = !over ? 'none' : over.querySelector('img') ? 'image' : over.querySelector('linearGradient') ? 'gradient' : over.textContent.trim() || 'placeholder';
            return `${c.querySelector('a').lastElementChild.textContent}: ${kind}`;
          });
        }, v.type);
      const want = theirFlat[v.name];
      await eventually(async () => JSON.stringify(await read()) === JSON.stringify(want)).catch(async () => assert.deepEqual(await read(), want, `${v.name} (${JSON.stringify(v)})`));
    }
    await page.goto(`${base}/p/${dated}`);
    for (const v of MONTHS) {
      await page.getByRole('tab', { name: v.name, exact: true }).click();
      const month = page.getByRole('table', { name: `Tasks: ${v.name}`, exact: true });
      await month.waitFor();
      const read = () => month.evaluate((el) => [...el.querySelectorAll('[data-day]')].map((d) => `${Number(d.dataset.day.slice(8))}: ${[...d.querySelectorAll('a')].map((a) => a.textContent.trim()).join(', ')}`).filter((d) => !d.endsWith(': ')));
      const want = theirMonths[v.name];
      await eventually(async () => JSON.stringify(await read()) === JSON.stringify(want)).catch(async () => assert.deepEqual(await read(), want, `${v.name} (${JSON.stringify(v)})`));
    }
    for (const v of SPANS) {
      await page.getByRole('tab', { name: v.name, exact: true }).click();
      await page.getByRole('list', { name: `Tasks: ${v.name}`, exact: true }).waitFor();
      // By day, so that no bar is wider than its days.
      await page.getByRole('button', { name: 'Day', exact: true }).click();
      const read = () =>
        page.getByRole('list', { name: `Tasks: ${v.name}`, exact: true }).evaluate((el) => {
          const bars = [...el.querySelectorAll('[data-bar]')].map((b) => b.getBoundingClientRect());
          const day = Math.min(...bars.map((b) => b.width));
          const today = document.querySelector('[data-today]').getBoundingClientRect().left + 1 - day / 2;
          return [...el.querySelectorAll('a[data-stop]')].map((a, i) => `${a.textContent.trim()}: ${Math.round((bars[i].left - today) / day)}, ${Math.round(bars[i].width / day)}`);
        });
      const want = theirSpans[v.name];
      await eventually(async () => JSON.stringify(await read()) === JSON.stringify(want)).catch(async () => assert.deepEqual(await read(), want, `${v.name} (${JSON.stringify(v)})`));
    }
    for (const v of CHARTS) {
      await page.getByRole('tab', { name: v.name, exact: true }).click();
      const read = () =>
        page.evaluate(() => {
          const figure = document.querySelector('figure');
          const words = (el) => el.textContent.trim();
          const caption = figure?.querySelector('figcaption');
          const canvas = figure?.querySelector('canvas');
          // The number stands where the chart would, after the caption's line.
          const number = !canvas && caption ? [...caption.parentElement.nextElementSibling.querySelectorAll('span')].map(words) : [];
          return {
            caption: caption && words(caption),
            groups: [...(figure?.querySelectorAll('[role=group] button') ?? [])].filter((b) => b.querySelector('rect')).map((b) => `${words(b).replace(/\s+/g, ' ')} ${b.querySelector('rect').getAttribute('fill').match(/--[a-z0-9-]+/)[0]}`),
            number,
            centre: [...(canvas?.parentElement.querySelectorAll('p span') ?? [])].map(words),
            notes: [...(figure?.querySelectorAll('p') ?? [])].filter((p) => !p.querySelector('span')).map(words).sort(),
          };
        });
      const want = theirCharts[v.name];
      await eventually(async () => JSON.stringify(await read()) === JSON.stringify(want)).catch(async () => assert.deepEqual(await read(), want, `${v.name} (${JSON.stringify(v)})`));
    }
    await page.goto(`${base}/p/${grouped}`);
    for (const v of LANED) {
      await page.getByRole('tab', { name: v.name, exact: true }).click();
      const board = page.getByRole('group', { name: `Tasks: ${v.name}`, exact: true });
      await board.waitFor();
      const read = () =>
        board.evaluate((el) => {
          const counted = (box) => {
            const c = box.querySelector('[role=img][aria-label$=" card"], [role=img][aria-label$=" cards"]');
            return { name: c.parentElement.textContent.slice(0, -c.textContent.length).trim(), count: c.textContent };
          };
          const [heads, ...rest] = el.querySelectorAll('tr');
          const columns = [...heads.children].map((td) => counted(td).name);
          return rest
            .filter((tr) => tr.dataset.lane !== undefined)
            .map((tr) => ({
              // Its whole name: a person's chip has a face, with a letter, too.
              ...counted(tr.previousElementSibling),
              name: tr.previousElementSibling.querySelector('span[title]').title,
              cells: [...tr.children].map((td, i) => `${columns[i]}: ${[...td.querySelectorAll('[role=listitem] a')].map((a) => a.textContent.trim()).join(', ')}`),
            }));
        });
      const want = theirLanes[v.name];
      await eventually(async () => JSON.stringify(await read()) === JSON.stringify(want)).catch(async () => assert.deepEqual(await read(), want, `${v.name} (${JSON.stringify(v)})`));
    }
    // As somebody who did not lock the views: a member, who may edit the rows.
    const colleagues = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'en-US' });
    const bob = await signIn(colleagues, base, colleague);
    await bob.goto(`${base}/p/${tree}`);
    for (const v of TREES) {
      await bob.getByRole('tab', { name: v.name, exact: true }).click();
      const rows = () => bob.getByRole('treegrid', { name: `Tasks: ${v.name}`, exact: true }).locator('tr[data-row]').evaluateAll((all) => all.map((r) => ({ name: r.querySelector('a').textContent, under: r.hasAttribute('aria-expanded') })));
      await eventually(async () => JSON.stringify(await rows()) === JSON.stringify(theirTrees[v.name])).catch(async () => assert.deepEqual(await rows(), theirTrees[v.name], v.name));
    }
    await bob.getByRole('button', { name: 'Locked', exact: true }).click();
    await bob.getByText(/^Locked by Ann Writer on /).waitFor();
    await bob.keyboard.press('Escape');
    const open = bob.getByRole('tab', { selected: true });
    await open.focus();
    for (const key of ['Enter', 'Shift+F10']) await bob.keyboard.press(key);
    assert.equal(await bob.getByRole('menuitem').count(), 0, 'a locked view offers its settings');
    assert.equal(await bob.getByRole('button', { name: 'New view' }).count(), 0, 'a locked database offers another view');
    // Rows can still be moved, by keyboard, and a sort is still one's own.
    await bob.getByRole('tab', { name: 'Tree by hours', exact: true }).click();
    const first = bob.locator('tr[data-row][aria-level="1"] td[data-line][data-cell="1"]').first();
    await first.focus();
    await bob.keyboard.press('Control+Shift+ArrowDown');
    await bob.getByRole('button', { name: 'Reset', exact: true }).click();
    assert.equal((await caller(colleagues, base)('GET', `/api/collections/${tree}`)).views.find((v) => v.id === 'hours').sort.dir, 'desc');
    await colleagues.close();

    await api('PUT', `/api/collections/${small}`, { views: [{ id: 'one', name: 'One', type: 'table' }] });
    await page.goto(`${base}/p/${small}`);
    await page.locator('tr[data-row]').first().waitFor();
    for (const [i, { filter, chip }] of conditions().entries()) {
      const what = `${filter.property} ${filter.op}`;
      assert.deepEqual(await ask(api, page, filter), theirAnswers[i], `${what}: other rows`);
      await page.getByRole('group', { name: 'Filters', exact: true }).getByRole('button', { name: chip, exact: true }).waitFor({ timeout: 5000 }).catch(async () => {
        assert.fail(`${what}: no chip “${chip}” but ${await page.getByRole('group', { name: 'Filters', exact: true }).innerText()}`);
      });
      await eventually(async () => (await page.locator('tr[data-row]').count()) === theirAnswers[i].length).catch(() => assert.fail(`${what}: other rows on the screen`));
    }
  },

  async ({ context, base }) => {
    const api = caller(context, base);
    Object.assign(me, (await api('GET', '/api/me')).user);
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
      if (props.due) days.add(props.due);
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

    // Fewer rows, so that all of them are drawn at once.
    const inGroups = await seedDatabase(api, { workspaceId: ws.id, person: me.id, views: [...GROUPED, ...BOARDS, ...LANED] });
    grouped = inGroups.tasks.id;
    for (let i = 0; i < 40; i++) {
      const props = { hours: (i * 7) % 11, step: steps[i % 3] };
      if (i % 4) props.kind = kinds[i % 3];
      if (i % 5) props.tags = [kinds[i % 3], kinds[(i + 1) % 3]];
      if (i % 2) props.due = `202${i % 3}-0${1 + (i % 9)}-1${i % 7}`;
      if (i % 7 === 0) props.check = true;
      if (i % 6 === 0) props.goal = [inGroups.goal.Hire.id, inGroups.goal.Rest.id];
      await api('POST', '/api/pages', { parentId: grouped, title: `Row ${i}`, props });
    }
    await page.goto(`${base}/p/${grouped}`);
    for (const v of GROUPED) {
      await page.locator('.collection-toolbar').getByText(v.name, { exact: true }).first().click();
      let last = '';
      let still = 0;
      await eventually(async () => {
        theirGroups[v.name] = await page.locator('table.db-table').first().evaluate((table) => {
          const rows = (box) => [...box.querySelectorAll('tr[data-row-id] .db-title-link')].map((a) => a.textContent);
          const groups = [...table.querySelectorAll('tbody.db-group')];
          if (!groups.length) return [{ key: null, rows: rows(table) }];
          return groups.map((g) => ({
            key: g.dataset.groupKey,
            // The new frontend words a day ("Mar 14, 2020"), as in its cells.
            name: g.querySelector('.db-group-name').textContent.trim().replace(/(\d\d)\/(\d\d)\/(\d{4})/, (_, m, d, y) => new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })),
            count: g.querySelector('.db-group-count').textContent,
            rows: rows(g),
            foot: [...g.querySelectorAll('tr.db-calc-row td')].map((d) => d.textContent.trim()),
          }));
        });
        const now = JSON.stringify([v.name, theirGroups[v.name]]);
        still = now === last ? still + 1 : 0;
        last = now;
        return still >= 5 && theirGroups[v.name].some((g) => g.rows.length > 0);
      });
    }
    assert(theirGroups['Group 0'].length === 3 && theirGroups['Group 13'][0].key === null, 'the current frontend did not group as asked');

    for (const v of BOARDS) {
      await page.locator('.collection-toolbar').getByText(v.name, { exact: true }).first().click();
      let last = '';
      let still = 0;
      await eventually(async () => {
        theirBoards[v.name] = await page.locator('.board').first().evaluate((el) =>
          [...el.querySelectorAll('.board-col')].map((c) => ({
            name: c.querySelector('.board-chip').textContent.trim(),
            count: c.querySelector('.board-count').textContent,
            cards: [...c.querySelectorAll('.board-card-title')].map((t) => t.textContent.trim()),
          })),
        );
        const now = JSON.stringify([v.name, theirBoards[v.name]]);
        still = now === last ? still + 1 : 0;
        last = now;
        return still >= 5 && theirBoards[v.name].some((c) => c.cards.length > 0);
      });
    }
    for (const v of LANED) {
      await page.locator('.collection-toolbar').getByText(v.name, { exact: true }).first().click();
      let last = '';
      let still = 0;
      await eventually(async () => {
        theirLanes[v.name] = await page.locator('.board').first().evaluate((el) =>
          [...el.querySelectorAll('.board-lane')].map((lane) => ({
            name: lane.querySelector('.board-lane-name').textContent.trim(),
            count: lane.querySelector('.board-lane-head .board-count').textContent,
            cells: [...lane.querySelectorAll('.board-col')].map((c) => `${c.querySelector('.board-chip').textContent.trim()}: ${[...c.querySelectorAll('.board-card-title')].map((t) => t.textContent.trim()).join(', ')}`),
          })),
        );
        const now = JSON.stringify([v.name, theirLanes[v.name]]);
        still = now === last ? still + 1 : 0;
        last = now;
        return still >= 5 && theirLanes[v.name].some((l) => l.cells.some((c) => !c.endsWith(': ')));
      });
    }
    assert.equal(new Set(LANED.map((v) => JSON.stringify(theirLanes[v.name]))).size, LANED.length, 'the current frontend drew the same lanes twice');
    // Each a board of its own, or the comparison compares nothing.
    assert(new Set(BOARDS.map((v) => JSON.stringify(theirBoards[v.name]))).size >= BOARDS.length - 1, 'the current frontend drew the same board twice');

    // Rows with a picture of each kind.
    const pictured = await seedDatabase(api, { workspaceId: ws.id, person: me.id, views: [] });
    flat = pictured.tasks.id;
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
    const { url } = await (await context.request.post(`${base}/api/upload`, { multipart: { file: { name: 'dot.png', mimeType: 'image/png', buffer: png } } })).json();
    await api('PATCH', `/api/pages/${pictured.rows.Launch.id}`, { cover: 'gradient:linear-gradient(120deg,#4fa872,#2f7d4f)', propsPatch: { files: [{ url, name: 'dot.png' }] } });
    await api('PATCH', `/api/pages/${pictured.rows.Brochure.id}`, { icon: '📦', cover: 'gradient:linear-gradient(120deg,#4fa872,#2f7d4f)' });
    await api('PATCH', `/api/pages/${pictured.rows.Bare.id}`, { icon: '📮' });
    for (let i = 0; i < 8; i++) await api('POST', '/api/pages', { parentId: flat, title: `Row ${i}`, props: { hours: (i * 7) % 11, kind: kinds[i % 3] } });
    // The property one gallery took its pictures from is deleted after that, and
    // the list with an order of columns was a table: the server refuses a view
    // that names a property that never was, and an order for a new list.
    await api('PUT', `/api/collections/${flat}`, { schema: [...pictured.schema, { id: 'gone', name: 'Gone', type: 'files' }], views: FLAT.map((v) => (v.colOrder ? { ...v, type: 'table' } : v)) });
    await api('PUT', `/api/collections/${flat}`, { schema: pictured.schema, views: FLAT });
    assert.deepEqual((await api('GET', `/api/collections/${flat}`)).views[1].colOrder, FLAT[1].colOrder, 'the list no longer has the order it had as a table');
    assert.equal((await api('GET', `/api/collections/${flat}`)).views.find((v) => v.id === 'f7').cardImage, 'prop:gone', 'the view no longer names the property that went');
    await page.goto(`${base}/p/${flat}`);
    for (const v of FLAT) {
      await page.locator('.collection-toolbar').getByText(v.name, { exact: true }).first().click();
      let last = '';
      let still = 0;
      await eventually(async () => {
        theirFlat[v.name] = await page.evaluate((type) =>
          type === 'list'
            ? [...document.querySelectorAll('.list-row')].map((r) => `${r.querySelector('.list-row-title').textContent.trim()}: ${[...r.querySelectorAll('.list-row-prop')].map((p) => (p.querySelector('input')?.value ?? p.textContent.trim()).replace(/^—$/, '')).join(' | ')}`) // a number stands in a field, — for no option
            : [...document.querySelectorAll('.gallery-card')].map((c) => {
                const over = c.querySelector('.gallery-cover');
                const kind = !over ? 'none' : over.querySelector('img') ? 'image' : /gradient/.test(over.getAttribute('style') ?? '') ? 'gradient' : over.textContent.trim().replace('📄', 'placeholder') || 'placeholder';
                return `${c.querySelector('.gallery-title-link').textContent.trim()}: ${kind}`;
              }), v.type);
        const now = JSON.stringify([v.name, theirFlat[v.name]]);
        still = now === last ? still + 1 : 0;
        last = now;
        return still >= 5 && theirFlat[v.name].length > 0;
      });
    }
    assert.equal(new Set(FLAT.map((v) => JSON.stringify(theirFlat[v.name]))).size, FLAT.length, 'the current frontend drew the same list twice');
    for (const kind of ['image', 'gradient', 'placeholder', 'none', '📮']) assert(Object.values(theirFlat).flat().some((c) => c.endsWith(`: ${kind}`)), `no card of the current frontend has the picture ${kind}`);

    const inMonth = await seedDatabase(api, { workspaceId: ws.id, person: me.id, views: MONTHS });
    dated = inMonth.tasks.id;
    await api('PUT', `/api/collections/${dated}`, { schema: [...inMonth.schema, { id: 'till', name: 'Till', type: 'date' }], views: [...MONTHS, ...SPANS, ...CHARTS] });
    const thisMonth = await page.evaluate(() => `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`);
    for (let i = 0; i < 15; i++) await api('POST', '/api/pages', { parentId: dated, title: `Row ${i}`, props: { hours: (i * 7) % 11, kind: kinds[i % 3], due: `${thisMonth}-${String(1 + (i % 6) * 5).padStart(2, '0')}${i % 4 ? '' : 'T09:30'}`, ...(i % 3 && { till: `${thisMonth}-${String(3 + ((i * 5) % 25)).padStart(2, '0')}` }) } });
    await page.goto(`${base}/p/${dated}`);
    for (const v of MONTHS) {
      await page.locator('.collection-toolbar').getByText(v.name, { exact: true }).first().click();
      let last = '';
      let still = 0;
      await eventually(async () => {
        theirMonths[v.name] = await page.evaluate(() => [...document.querySelectorAll('.calendar-cell:not(.empty)')].map((c) => `${c.querySelector('.calendar-daynum').textContent}: ${[...c.querySelectorAll('.calendar-event')].map((e) => e.title).join(', ')}`).filter((d) => !d.endsWith(': ')));
        const now = JSON.stringify([v.name, theirMonths[v.name]]);
        still = now === last ? still + 1 : 0;
        last = now;
        return still >= 5 && theirMonths[v.name].length > 0;
      });
    }
    assert.equal(new Set(MONTHS.map((v) => JSON.stringify(theirMonths[v.name]))).size, MONTHS.length, 'the current frontend drew the same month twice');
    for (const v of SPANS) {
      await page.locator('.collection-toolbar').getByText(v.name, { exact: true }).first().click();
      let last = '';
      let still = 0;
      await eventually(async () => {
        // A day is 26 px there, and a bar 4 less than its days.
        theirSpans[v.name] = await page.evaluate(() => [...document.querySelectorAll('.tl-row')].map((r) => {
          const [bar, now] = ['.tl-bar', '.tl-today-line'].map((s) => r.querySelector(s));
          return `${r.querySelector('.tl-label-text').textContent}: ${(parseFloat(bar.style.left) - parseFloat(now.style.left)) / 26}, ${(parseFloat(bar.style.width) + 4) / 26}`;
        }));
        const now = JSON.stringify([v.name, theirSpans[v.name]]);
        still = now === last ? still + 1 : 0;
        last = now;
        return still >= 5 && theirSpans[v.name].length > 0;
      });
    }
    assert.equal(new Set(SPANS.map((v) => JSON.stringify(theirSpans[v.name]))).size, SPANS.length, 'the current frontend drew the same timeline twice');
    for (const v of CHARTS) {
      // By way of another view: from one chart straight to the next, the
      // current frontend reads the old numbers with the new settings and may
      // fail (#1629).
      await page.locator('.collection-toolbar').getByText(SPANS[0].name, { exact: true }).first().click();
      await page.locator('.tl-row').first().waitFor();
      await page.locator('.collection-toolbar').getByText(v.name, { exact: true }).first().click();
      let last = '';
      let still = 0;
      await eventually(async () => {
        theirCharts[v.name] = await page.evaluate(() => {
          const figure = document.querySelector('figure.chart');
          const text = (of, sel) => [...(of?.querySelectorAll(sel) ?? [])].map((el) => el.textContent.trim());
          return {
            caption: text(figure, 'figcaption')[0],
            groups: [...(figure?.querySelectorAll('.chart-group') ?? [])].map((g) => `${text(g, '.chart-group-label')} ${text(g, '.chart-group-value')} ${g.querySelector('.chart-swatch').getAttribute('style').match(/--[a-z0-9-]+/)[0]}`),
            number: text(figure, '.chart-number-title, .chart-number-value'),
            centre: text(figure, '.chart-centre span'),
            notes: text(figure, '.chart-summary, .chart-note').sort(),
          };
        });
        const now = JSON.stringify([v.name, theirCharts[v.name]]);
        still = now === last ? still + 1 : 0;
        last = now;
        return still >= 5 && theirCharts[v.name].groups.length + theirCharts[v.name].number.length > 0;
      }).catch(() => assert.fail(`the current frontend does not draw ${v.name}: ${JSON.stringify(theirCharts[v.name])}`));
    }
    // The same month, with its whole year: "Dec 24" is also a day.
    const inFull = (text) => text.replace(/^(\d+ groups · largest: )?([A-Z][a-z]{2}) (\d{2})(?=,? \d+( --|$))/, (_, before = '', month, year) => `${before}${month} 20${year}`);
    for (const c of CHARTS.filter((v) => v.groupBy === 'due').map((v) => theirCharts[v.name])) Object.assign(c, { groups: c.groups.map(inFull), notes: c.notes.map(inFull) });
    assert.equal(new Set(CHARTS.map((v) => JSON.stringify(theirCharts[v.name]))).size, CHARTS.length, 'the current frontend drew the same chart twice');

    const treed = await seedDatabase(api, { workspaceId: ws.id, person: me.id, views: [] });
    tree = treed.tasks.id;
    await api('PUT', `/api/collections/${tree}`, { schema: [...treed.schema, { id: 'parts', name: 'Parts', type: 'relation', relationCollection: tree }], views: TREES });
    const { Launch, Brochure, Bare } = treed.rows;
    await api('PATCH', `/api/pages/${Launch.id}`, { propsPatch: { parts: [treed.rows['Contact page'].id, Brochure.id] } });
    await api('PATCH', `/api/pages/${Brochure.id}`, { propsPatch: { parts: [Bare.id] } });
    const other = await api('POST', '/api/pages', { parentId: tree, title: 'Other', props: { hours: 20, kind: 'web', parts: [Bare.id] } });
    assert(other.id);
    await page.goto(`${base}/p/${tree}`);
    for (const v of TREES) {
      await page.locator('.collection-toolbar').getByText(v.name, { exact: true }).first().click();
      // Not reloaded in between: a new order left a ghost of the row under
      // two rows (#1558).
      await page.locator('tr[data-row-id]').first().waitFor();
      let last = '';
      let still = 0;
      await eventually(async () => {
        theirTrees[v.name] = await page.locator('table.db-table').first().evaluate((table) => [...table.querySelectorAll('tr[data-row-id]')].map((tr) => ({ name: tr.querySelector('.db-title-link').textContent, under: !!tr.querySelector('.db-tree-toggle') })));
        const now = JSON.stringify([v.name, theirTrees[v.name]]);
        still = now === last ? still + 1 : 0;
        last = now;
        return still >= 5 && theirTrees[v.name].length > 0;
      });
    }
    assert.equal(theirTrees.Tree.length, 6, 'the row under two others is drawn under both');
    await api('POST', '/api/users', { ...colleague, workspaces: [{ id: ws.id, role: 'member' }] });
    await api('PUT', `/api/collections/${tree}/lock`);

    const seeded = await seedDatabase(api, { workspaceId: ws.id, person: me.id, views: [{ id: 'one', name: 'One', type: 'table' }] });
    small = seeded.tasks.id;
    goalId = seeded.goal.Grow.id;
    await page.goto(`${base}/p/${small}`);
    await page.locator('tr[data-row-id]').first().waitFor();
    for (const { filter } of conditions()) theirAnswers.push(await ask(api, page, filter));
    // Each has to be able to tell two answers apart.
    assert(theirAnswers.some((a) => a.length === 0) && theirAnswers.some((a) => a.length === 4) && new Set(theirAnswers.map(String)).size > 5, 'the conditions all give the same rows');
  },
);
console.log(`ok — ${VIEWS.length} views: the same columns, rows, order and totals in both frontends; ${GROUPED.length} groupings: the same groups and figures; ${BOARDS.length} boards: the same columns and cards; ${LANED.length} with lanes: the same in each cell; ${FLAT.length} lists and galleries: the same rows and pictures; ${MONTHS.length} calendars: the same rows on each day; ${SPANS.length} timelines: the same bars; ${CHARTS.length} charts: the same groups, values, colours and lines;${TREES.length} trees: the same rows, and the lock; ${theirAnswers.length} conditions: the same rows`);
