import assert from 'node:assert/strict';
import { join } from 'node:path';
import { AxeBuilder } from '@axe-core/playwright';
import { eventually, signIn, withNextFixture } from './fixture.mjs';
import { seedDatabase, STEPS } from './database-seed.mjs';

// A board's columns and lanes (spec 036, slice 4, T019 to T022): the columns
// put in order by dragging, by keyboard, from their menu and in the Group
// panel; hidden and shown again; found so by somebody else; a new option; a
// table with hidden groups turned into a board; lanes, a drop that sets both
// values at once, folding, a new card in a cell; a locked view, a reader and a
// phone. With NIGARI_SHOTS=<folder> it also takes the pictures for the review.

const VIEWS = [
  { id: 'steps', name: 'Steps', type: 'board', groupBy: 'step' },
  { id: 'lanes', name: 'Lanes', type: 'board', groupBy: 'step', subGroupBy: 'kind' },
  { id: 'sums', name: 'Twice', type: 'board', groupBy: 'step', subGroupBy: 'twice' },
  { id: 'table', name: 'Grouped', type: 'table', grouped: true, groupBy: 'step', hiddenGroups: ['todo'] },
  { id: 'bare', name: 'Bare', type: 'board', groupOrder: ['app', 'web'] },
  { id: 'part', name: 'Part', type: 'table', grouped: true, groupBy: 'twice', groupOrder: ['16', '5', '6', '0'], filters: [{ property: 'hours', op: 'gt', value: '2.9' }] },
  { id: 'dates', name: 'Dates', type: 'table', grouped: true, groupBy: 'due', groupPeriod: 'year' },
];

await withNextFixture(async ({ browser, base, owner }) => {
  const scale = process.env.NIGARI_SHOTS ? 2 : 1;
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-US', deviceScaleFactor: scale });
  await (await signIn(context, base, owner)).close();
  const api = async (method, path, data) => {
    const r = await context.request.fetch(base + path, { method, data });
    assert(r.ok(), `${method} ${path}: HTTP ${r.status()} ${await r.text()}`);
    return r.json();
  };
  const me = (await api('GET', '/api/me')).user;
  const ws = (await api('GET', '/api/workspaces'))[0];
  const { tasks, rows, schema } = await seedDatabase(api, { workspaceId: ws.id, person: me.id, views: VIEWS });
  // A new row gets a status of its own accord; this one has none.
  await api('PATCH', `/api/pages/${rows.Bare.id}`, { propsPatch: { step: null } });
  const url = `${base}/p/${tasks.id}`;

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
  const viewNow = async (id) => (await api('GET', `/api/collections/${tasks.id}`)).views.find((v) => v.id === id);
  const values = async (title) => {
    const { props } = await api('GET', `/api/pages/${rows[title].id}`);
    return [props.step ?? null, props.kind ?? null];
  };
  const axe = async (p, what) => {
    const { violations } = await new AxeBuilder({ page: p }).exclude('[data-base-ui-focus-guard]').analyze();
    assert.deepEqual(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes[0].target}`), [], `axe: ${what}`);
  };
  const shot = (p, name) => process.env.NIGARI_SHOTS && p.screenshot({ path: join(process.env.NIGARI_SHOTS, `${name}.png`) });
  const boardOf = (p, view) => p.getByRole('group', { name: `Tasks: ${view}`, exact: true });
  /** The columns' headings, as drawn: "Next 1". */
  const heads = (board) => () => board.evaluate((el) => [...el.querySelector('tr').children].map((td) => {
    const c = td.querySelector('[role=img]');
    return `${c.parentElement.textContent.slice(0, -c.textContent.length).trim()} ${c.textContent}`;
  }));
  const head = (board, name) => board.getByRole('button', { name, exact: true });
  const cardIn = (board, list, name) => board.getByRole('list', { name: list, exact: true }).getByRole('listitem').filter({ hasText: name });
  const mid = async (l) => {
    const b = await l.boundingBox();
    return [b.x + b.width / 2, b.y + Math.min(b.height / 2, 40)];
  };
  const carryIn = async (p, from, to) => {
    await p.mouse.move(...(await mid(from)));
    await p.mouse.down();
    await p.mouse.move(...(await mid(to)), { steps: 8 });
  };
  const focused = (p) => () => p.evaluate(() => (document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent || '').trim());
  const openTab = async (p, name) => {
    await p.getByRole('tab', { name, exact: true }).click();
    const b = boardOf(p, name);
    await b.waitFor();
    return b;
  };
  const groupButton = (p) => p.getByRole('button', { name: /^Group(: .*)?$/ });
  const panel = (p, name = 'Group') => p.getByRole('dialog', { name, exact: true });
  const closed = async (p) => {
    await p.keyboard.press('Escape');
    await p.getByRole('dialog').waitFor({ state: 'detached' });
  };

  const page = watch(await context.newPage());
  await page.goto(url);
  const board = boardOf(page, 'Steps');
  const START = ['Next 1', 'Doing 1', 'Shipped 1', 'No Step 1'];
  await is(heads(board), START);

  // ---- The columns' order, by dragging ----
  const pull = async (name, to, left = true) => {
    const b = await head(board, to).boundingBox();
    await page.mouse.move(...(await mid(head(board, name))));
    await page.mouse.down();
    await page.mouse.move(left ? b.x - 4 : b.x + 220, b.y + 10, { steps: 8 });
  };
  await pull('Shipped', 'Next');
  await board.locator('[data-drop-line]').waitFor();
  await shot(page, 'column-drag');
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await is(heads(board), START, 'Escape leaves the order');
  assert.equal((await viewNow('steps')).groupOrder, undefined);
  await pull('Shipped', 'Next');
  await page.mouse.up();
  await is(heads(board), ['Shipped 1', 'Next 1', 'Doing 1', 'No Step 1'], 'dragged to the front');
  await is(async () => (await viewNow('steps')).groupOrder, ['done', 'todo', 'doing'], 'kept with the view');
  assert.equal(await page.getByRole('menu').count(), 0, 'a drag opened the menu');
  // Never behind the one without a value, and that one not at all.
  await pull('Shipped', 'No Step', false);
  await page.mouse.up();
  await is(heads(board), START, 'dropped at the end it stands before No Step');
  await pull('No Step', 'Next');
  assert.equal(await board.locator('[data-drop-line]').count(), 0, 'No Step can be dragged');
  await page.mouse.up();
  await page.keyboard.press('Escape');
  await page.getByRole('menu').waitFor({ state: 'detached' });
  await is(heads(board), START);
  // The database's own order of options, and its other views, are untouched.
  assert.deepEqual((await api('GET', `/api/collections/${tasks.id}`)).schema.find((p) => p.id === 'step').options.map((o) => o.id), ['todo', 'doing', 'done']);
  assert.equal((await viewNow('lanes')).groupOrder, undefined);

  // ---- By keyboard, and from its menu; the focus goes with it ----
  await head(board, 'Next').focus();
  await page.keyboard.press('Control+Shift+ArrowRight');
  await is(heads(board), ['Doing 1', 'Next 1', 'Shipped 1', 'No Step 1'], 'Ctrl+Shift+right');
  await is(focused(page), 'Next', 'the focus after a move by keyboard');
  await page.keyboard.press('Control+Shift+ArrowRight');
  await page.keyboard.press('Control+Shift+ArrowRight');
  await is(heads(board), ['Doing 1', 'Shipped 1', 'Next 1', 'No Step 1'], 'not past No Step');
  await is(focused(page), 'Next');
  await page.keyboard.press('Enter');
  const menu = page.getByRole('menu', { name: 'Column actions' });
  await menu.waitFor();
  assert.deepEqual(await menu.getByRole('menuitem').allTextContents(), ['Move left', 'Hide column'], 'the last that moves goes left only');
  await axe(page, 'a column’s menu');
  await menu.getByRole('menuitem', { name: 'Move left' }).click();
  await is(heads(board), ['Doing 1', 'Next 1', 'Shipped 1', 'No Step 1'], 'Move left');
  await is(focused(page), 'Next', 'the focus after a move from the menu');

  // ---- In the Group panel ----
  await groupButton(page).click();
  await panel(page).getByText('Order, for everyone').waitFor();
  await panel(page).getByRole('button', { name: 'Sub-group None' }).waitFor();
  assert.equal(await panel(page).getByRole('button', { name: 'Move No Step' }).count(), 0, 'No Step has a grip');
  await axe(page, 'the Group panel');
  await shot(page, 'group-panel');
  await panel(page).getByRole('button', { name: 'Move Doing', exact: true }).focus();
  await page.keyboard.press('ArrowDown');
  await is(heads(board), START, 'the grip moved it');
  await panel(page).getByRole('button', { name: 'Hide Shipped', exact: true }).click();
  await panel(page).getByRole('button', { name: 'Show Shipped', exact: true }).waitFor();
  await is(heads(board), ['Next 1', 'Doing 1', 'No Step 1'], 'hidden by its eye');
  await closed(page);
  await is(focused(page), 'Group: Step', 'the focus after the panel');
  const line = (p) => p.getByText('1 column is hidden: Shipped, 1 card.', { exact: true });
  await line(page).waitFor();
  await axe(page, 'a board with a hidden column');
  await shot(page, 'hidden-column');

  // Somebody else finds the same; who only reads cannot change it.
  const person = async (who, role) => {
    await api('POST', '/api/users', { ...who, workspaces: [{ id: ws.id, role }] });
    const theirs = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-US' });
    await (await signIn(theirs, base, who)).close();
    const p = watch(await theirs.newPage());
    await p.goto(url);
    return p;
  };
  await head(board, 'Doing').focus();
  await page.keyboard.press('Control+Shift+ArrowLeft');
  await is(heads(board), ['Doing 1', 'Next 1', 'No Step 1']);
  const reading = await person({ name: 'Rita Reader', email: 'rita@example.test', password: 'board-groups-test-1' }, 'viewer');
  const read = boardOf(reading, 'Steps');
  await is(heads(read), ['Doing 1', 'Next 1', 'No Step 1'], 'a reader finds the order and what is hidden');
  await line(reading).waitFor();
  assert.equal(await reading.getByRole('button', { name: 'Show', exact: true }).count(), 0, 'a reader can show a column');
  assert.equal(await head(read, 'Doing').count(), 0, 'a reader’s heading is a button');

  // A new option stands after those that were put in order.
  const withOption = schema.map((p) => (p.id === 'step' ? { ...p, options: [{ id: 'wait', name: 'Waiting', color: '#448361', group: 'todo' }, ...STEPS] } : p));
  await api('PUT', `/api/collections/${tasks.id}`, { schema: withOption });
  await is(heads(board), ['Doing 1', 'Next 1', 'Waiting 0', 'No Step 1'], 'a new option');
  await api('PUT', `/api/collections/${tasks.id}`, { schema });
  await is(heads(board), ['Doing 1', 'Next 1', 'No Step 1']);

  // Moving a shown column past a hidden one leaves that one where it was.
  await page.getByRole('button', { name: 'Show', exact: true }).click();
  await is(heads(board), ['Doing 1', 'Next 1', 'Shipped 1', 'No Step 1'], 'Show brings it back');
  await is(focused(page), 'Group: Step', 'the focus after Show');
  assert.equal(await line(page).count(), 0);
  // From its own menu too, and a new card that would stand there is said.
  await head(board, 'Next').click();
  await menu.getByRole('menuitem', { name: 'Hide column' }).click();
  await is(heads(board), ['Doing 1', 'Shipped 1', 'No Step 1'], 'Hide column');
  await is(focused(page), 'Group: Step', 'the focus after Hide column');
  // Its card's menu offers only columns that are drawn.
  await cardIn(board, 'Doing', 'Launch').locator('a').focus();
  await page.keyboard.press('Shift+F10');
  await page.getByRole('menuitem', { name: 'Move to', exact: true }).click();
  await is(() => page.getByRole('menuitem', { name: /^(Next|Shipped|No Step)$/ }).allTextContents(), ['Shipped', 'No Step'], 'the columns to move to');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.getByRole('menu').first().waitFor({ state: 'detached' });

  // Another property's columns: the order and what was hidden go.
  await groupButton(page).click();
  await panel(page).getByRole('button', { name: 'Columns Step' }).click();
  await panel(page, 'Columns').getByRole('option', { name: 'Kind', exact: true }).click();
  await is(heads(board), ['Website 2', 'App 0', 'Print 1', 'No Kind 1'], 'by another property');
  await is(focused(page), 'Columns Kind', 'the focus back in the panel');
  const changed = await viewNow('steps');
  assert.deepEqual([changed.groupBy, changed.groupOrder, changed.hiddenGroups], ['kind', undefined, undefined]);
  await closed(page);

  // A board that names no property: choosing the one it draws by keeps both.
  const bare = await openTab(page, 'Bare');
  const asSet = [['App', 'Website', 'Print', 'No Kind'], ['app', 'web']];
  const named = async () => [(await heads(bare)()).map((h) => h.replace(/ \d+$/, '')), (await viewNow('bare')).groupOrder];
  await is(named, asSet);
  await groupButton(page).click();
  await panel(page).getByRole('button', { name: 'Columns Kind' }).click();
  await panel(page, 'Columns').getByRole('option', { name: 'Kind', exact: true }).click();
  await is(async () => (await viewNow('bare')).groupBy, 'kind');
  await is(named, asSet, 'the order after choosing the same property');
  await closed(page);

  // ---- A table's groups: the same list, and turned into a board ----
  await page.getByRole('tab', { name: 'Grouped', exact: true }).click();
  const groups = () => page.evaluate(() => [...document.querySelectorAll('main button[aria-expanded][aria-label^="Rows of "]')].map((b) => b.getAttribute('aria-label').slice(8)));
  await is(groups, ['Doing', 'Shipped', 'No Step']);
  await groupButton(page).click();
  await page.getByRole('menuitem', { name: 'Groups (1 hidden)' }).click();
  await panel(page, 'Groups').getByRole('button', { name: 'Move Shipped', exact: true }).focus();
  await page.keyboard.press('ArrowUp');
  await is(groups, ['Shipped', 'Doing', 'No Step'], 'a table’s groups in order');
  await axe(page, 'a table’s groups');
  await closed(page);
  // Put in order by hand, Reverse is off: what is on the screen is the order.
  await groupButton(page).click();
  await page.getByRole('menuitemcheckbox', { name: 'Reverse order' }).click();
  const reversed = ['No Step', 'Doing', 'Shipped'];
  await eventually(async () => JSON.stringify((await groups()).filter((g) => g !== 'No Step')) === JSON.stringify(reversed.slice(1)));
  await groupButton(page).click();
  await page.getByRole('menuitem', { name: 'Groups (1 hidden)' }).click();
  await panel(page, 'Groups').getByRole('button', { name: 'Move Shipped', exact: true }).focus();
  await page.keyboard.press('ArrowUp');
  await is(async () => (await viewNow('table')).groupReverse, undefined, 'Reverse is still on');
  await is(async () => (await groups()).slice(0, 2), ['Shipped', 'Doing'], 'moved in the reversed list');
  await closed(page);
  // Groups whose rows are filtered away keep a place in the order.
  await page.getByRole('tab', { name: 'Part', exact: true }).click();
  await is(groups, ['16', '6']);
  await groupButton(page).click();
  await page.getByRole('menuitem', { name: 'Groups', exact: true }).click();
  await panel(page, 'Groups').getByRole('button', { name: 'Move 6', exact: true }).focus();
  await page.keyboard.press('ArrowUp');
  await is(groups, ['6', '16']);
  await is(async () => (await viewNow('part')).groupOrder, ['6', '0', '16', '5'], 'the order of groups that are not on the screen');
  await closed(page);
  // Of dates nothing is put in order; shown and hidden they are.
  await page.getByRole('tab', { name: 'Dates', exact: true }).click();
  await is(groups, ['2020', '2031', 'No Due']);
  await groupButton(page).click();
  await page.getByRole('menuitem', { name: 'Groups', exact: true }).click();
  await panel(page, 'Groups').getByText('Shown, for everyone').waitFor();
  assert.equal(await panel(page, 'Groups').getByRole('button', { name: /^Move / }).count(), 0, 'a date can be moved');
  await panel(page, 'Groups').getByRole('button', { name: 'Hide 2020', exact: true }).click();
  await is(groups, ['2031', 'No Due']);
  await closed(page);

  await api('PUT', `/api/collections/${tasks.id}`, { views: VIEWS });
  await page.getByRole('tab', { name: 'Grouped', exact: true }).click();
  await is(groups, ['Doing', 'Shipped', 'No Step']);
  await page.getByRole('tab', { name: 'Grouped', exact: true }).click();
  await page.getByRole('menuitem', { name: /^Layout/ }).click();
  await page.getByRole('menuitemradio', { name: 'Board', exact: true }).click();
  await is(async () => (await viewNow('table')).type, 'board');
  await page.keyboard.press('Escape');
  await page.getByRole('menuitem').first().waitFor({ state: 'detached' });
  await is(heads(boardOf(page, 'Grouped')), ['Doing 1', 'Shipped 1', 'No Step 1'], 'a table’s hidden groups stay hidden on a board');
  await page.getByText('1 column is hidden: Next, 1 card.', { exact: true }).waitFor();
  await api('PUT', `/api/collections/${tasks.id}`, { views: VIEWS });

  // ---- Lanes ----
  await openTab(page, 'Steps');
  await is(heads(board), START);
  await groupButton(page).click();
  await panel(page).getByRole('button', { name: 'Sub-group None' }).click();
  const lanesOf = panel(page, 'Sub-group');
  await lanesOf.getByRole('option', { name: 'Kind', exact: true }).waitFor();
  assert.equal(await lanesOf.getByRole('option', { name: 'Step', exact: true }).count(), 0, 'the columns’ property is offered for lanes');
  await lanesOf.getByRole('option', { name: 'Kind', exact: true }).click();
  await panel(page).getByRole('button', { name: 'Sub-group Kind' }).waitFor();
  await closed(page);
  const laneNames = (b) => () => b.evaluate((el) => [...el.querySelectorAll('button[aria-expanded]')].map((x) => `${x.getAttribute('aria-label').slice(9)}${x.getAttribute('aria-expanded') === 'true' ? '' : ' folded'}`));
  await is(laneNames(board), ['Website', 'App', 'Print', 'No Kind'], 'lanes from the panel');
  // Taken away again.
  await groupButton(page).click();
  await panel(page).getByRole('button', { name: 'Sub-group Kind' }).click();
  await lanesOf.getByRole('option', { name: 'None', exact: true }).click();
  await closed(page);
  await is(laneNames(board), [], 'without lanes');
  await is(async () => (await viewNow('steps')).subGroupBy || undefined, undefined);

  const laned = await openTab(page, 'Lanes');
  await is(laneNames(laned), ['Website', 'App', 'Print', 'No Kind']);
  await axe(page, 'lanes');
  await shot(page, 'lanes');
  // A drop in another lane and column: both values, in one request.
  const patches = [];
  page.on('request', (r) => r.method() === 'PATCH' && r.url().includes('/api/pages/') && patches.push(r.postDataJSON()));
  const carry = async (from, [x, y]) => {
    await page.mouse.move(...(await mid(from)));
    await page.mouse.down();
    await page.mouse.move(x, y, { steps: 8 });
  };
  const launch = cardIn(laned, 'Website, Doing', 'Launch');
  await carry(launch, await mid(cardIn(laned, 'Print, Next', 'Brochure')));
  await page.locator('[data-drop-line]').waitFor();
  await page.mouse.up();
  await cardIn(laned, 'Print, Next', 'Launch').waitFor();
  await is(() => values('Launch'), ['todo', 'print'], 'both values');
  assert.deepEqual(patches, [{ propsPatch: { step: 'todo', kind: 'print' } }], 'one request for both');
  assert.equal(await launch.count(), 0);
  // Refused: back where it was, both of them.
  const refused = (r) => (r.request().method() === 'PATCH' ? r.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: 'Not today' }) }) : r.fallback());
  await page.route(`**/api/pages/${rows.Launch.id}`, refused);
  await carry(cardIn(laned, 'Print, Next', 'Launch'), await mid(cardIn(laned, 'Website, Shipped', 'Contact page')));
  await page.mouse.up();
  await page.getByText('Not today').first().waitFor();
  await cardIn(laned, 'Print, Next', 'Launch').waitFor();
  assert.equal(await cardIn(laned, 'Website, Shipped', 'Launch').count(), 0);
  await page.unroute(`**/api/pages/${rows.Launch.id}`, refused);
  assert.deepEqual(await values('Launch'), ['todo', 'print']);

  // A move that did not get through is not drawn over, or sent after, the next.
  const lost = (r) => (r.request().method() === 'PATCH' ? r.abort() : r.fallback());
  await page.route(`**/api/pages/${rows.Launch.id}`, lost);
  const aborted = page.waitForEvent('requestfailed');
  await cardIn(laned, 'Print, Next', 'Launch').locator('a').focus();
  await page.keyboard.press('Control+Shift+ArrowRight');
  await aborted;
  await page.unroute(`**/api/pages/${rows.Launch.id}`, lost);
  await carry(cardIn(laned, 'Print, Doing', 'Launch'), await mid(cardIn(laned, 'Website, Shipped', 'Contact page')));
  await page.mouse.up();
  await cardIn(laned, 'Website, Shipped', 'Launch').waitFor();
  await is(() => values('Launch'), ['done', 'web'], 'the last move');
  await page.waitForTimeout(5500);
  assert.deepEqual(await values('Launch'), ['done', 'web'], 'an older move was sent after the last one');
  await api('PATCH', `/api/pages/${rows.Launch.id}`, { propsPatch: { step: 'todo', kind: 'print' } });
  await cardIn(laned, 'Print, Next', 'Launch').waitFor();

  // By keyboard to the next lane, and by its menu to any; the focus follows.
  await cardIn(laned, 'Print, Next', 'Launch').locator('a').focus();
  await page.keyboard.press('Control+Shift+ArrowUp');
  await is(() => values('Launch'), ['todo', 'app'], 'Ctrl+Shift+up');
  await is(focused(page), 'Launch');
  // Its lane folded meanwhile: it opens for the card.
  await laned.getByRole('button', { name: 'Cards of Website' }).click();
  await is(laneNames(laned), ['Website folded', 'App', 'Print', 'No Kind']);
  await cardIn(laned, 'App, Next', 'Launch').locator('a').focus();
  await page.keyboard.press('Shift+F10');
  await page.getByRole('menuitem', { name: 'Move to lane', exact: true }).click();
  await is(() => page.getByRole('menuitem', { name: /^(Website|App|Print|No Kind)$/ }).allTextContents(), ['Website', 'Print', 'No Kind'], 'the lanes it is not in');
  await page.getByRole('menuitem', { name: 'Website', exact: true }).click();
  await is(() => values('Launch'), ['todo', 'web'], 'Move to lane');
  await cardIn(laned, 'Website, Next', 'Launch').waitFor();
  await is(focused(page), 'Launch', 'the focus after Move to lane');

  // Folding is one's own.
  await laned.getByRole('button', { name: 'Cards of Print' }).click();
  await is(laneNames(laned), ['Website', 'App', 'Print folded', 'No Kind']);
  await is(async () => (await api('GET', `/api/collections/${tasks.id}/personal`)).states.lanes?.foldedLanes, ['print']);
  await is(laneNames(await openTab(reading, 'Lanes')), ['Website', 'App', 'Print', 'No Kind'], 'somebody else’s lanes are open');
  await laned.getByRole('button', { name: 'Cards of Print' }).click();

  // A new card has the values of its cell.
  await laned.getByRole('button', { name: 'New in Shipped, Print', exact: true }).click();
  const made = async () => (await api('GET', `/api/collections/${tasks.id}/rows?limit=100`)).rows.find((r) => r.title === 'Made here')?.props;
  await page.getByRole('textbox', { name: /Name/ }).waitFor();
  await page.keyboard.type('Made here');
  await page.keyboard.press('Enter');
  await is(async () => [(await made())?.step, (await made())?.kind], ['done', 'print'], 'a new card’s values');
  await cardIn(laned, 'Print, Shipped', 'Made here').waitFor();

  // A card held at the edge scrolls to a lane that is out of sight.
  await page.setViewportSize({ width: 1280, height: 460 });
  await laned.getByRole('button', { name: 'Cards of Website' }).scrollIntoViewIfNeeded();
  const last = cardIn(laned, 'No Kind, No Step', 'Bare');
  assert((await last.boundingBox()).y > 460, 'the last lane is in sight already: this checks nothing');
  const [x] = await mid(last);
  await carry(cardIn(laned, 'Website, Next', 'Launch'), [x, 452]);
  await eventually(async () => {
    const b = await last.boundingBox();
    return b.y + 30 < 440;
  });
  await page.mouse.move(...(await mid(last)), { steps: 3 });
  await page.locator('[data-drop-line]').waitFor();
  await page.mouse.up();
  await is(() => values('Launch'), ['', ''], 'dropped in the lane it scrolled to');
  await page.setViewportSize({ width: 1280, height: 900 });

  // What a formula comes to is nobody's to choose: sideways only.
  await api('PATCH', `/api/pages/${rows.Launch.id}`, { propsPatch: { step: 'doing', kind: 'web' } });
  const sums = await openTab(page, 'Twice');
  await is(async () => (await laneNames(sums)()).length > 1, true);
  const from = cardIn(sums, '16, Doing', 'Launch');
  await carry(from, await mid(cardIn(sums, '5, Next', 'Brochure')));
  assert.equal(await page.locator('[data-drop-line]').count(), 0, 'a card may be put in a formula’s lane');
  await page.mouse.up();
  await from.locator('a').focus();
  await page.keyboard.press('Shift+F10');
  await page.getByRole('menuitem', { name: 'Move to', exact: true }).waitFor();
  assert.equal(await page.getByRole('menuitem', { name: 'Move to lane' }).count(), 0, 'a formula’s lanes are offered');
  await page.keyboard.press('Escape');

  // ---- A locked view: its cards move, its columns do not ----
  await api('PUT', `/api/collections/${tasks.id}`, { views: VIEWS.map((v) => ({ ...v, ...(v.id === 'steps' ? { hiddenGroups: ['todo'] } : {}) })) });
  await api('PUT', `/api/collections/${tasks.id}/lock`);
  const member = await person({ name: 'Bob Builder', email: 'bob@example.test', password: 'board-groups-test-2' }, 'editor');
  const theirs = boardOf(member, 'Steps');
  await is(heads(theirs), ['Doing 1', 'Shipped 2', 'No Step 1']);
  await member.getByText('1 column is hidden: Next, 1 card.', { exact: true }).waitFor();
  await theirs.getByRole('button', { name: 'New in Doing' }).waitFor();
  assert.equal(await member.getByRole('button', { name: 'Show', exact: true }).count(), 0, 'a column can be shown in a locked view');
  assert.equal(await head(theirs, 'Doing').count(), 0, 'a column has a menu in a locked view');
  assert.equal(await groupButton(member).count(), 0, 'the groups can be set in a locked view');
  await carryIn(member, theirs.getByText('Doing', { exact: true }), theirs.getByText('No Step', { exact: true }));
  assert.equal(await theirs.locator('[data-drop-line]').count(), 0, 'a column can be dragged in a locked view');
  await member.mouse.up();
  await cardIn(theirs, 'Doing', 'Launch').locator('a').focus();
  await member.keyboard.press('Control+Shift+ArrowRight');
  await is(async () => (await values('Launch'))[0], 'done', 'a card moves in a locked view');
  await api('PATCH', `/api/pages/${rows.Launch.id}`, { propsPatch: { step: 'doing' } });
  await api('DELETE', `/api/collections/${tasks.id}/lock`);

  // ---- More columns than an order holds: said, not silently undone ----
  const many = { id: 'many', name: 'Many', type: 'select', options: Array.from({ length: 502 }, (_, i) => ({ id: `m${i}`, name: `M${i}`, color: '#448361' })) };
  const { views: before } = await api('GET', `/api/collections/${tasks.id}`);
  await api('PUT', `/api/collections/${tasks.id}`, { schema: [...schema, many], views: [...before, { id: 'many', name: 'Many', type: 'board', groupBy: 'many' }] });
  await page.reload();
  const wide = await openTab(page, 'Many');
  await head(wide, 'M501').focus();
  await page.keyboard.press('Control+Shift+ArrowLeft');
  await page.getByText('Only the first 500 groups can be put in an order.').first().waitFor();
  assert.equal((await viewNow('many')).groupOrder, undefined);
  await head(wide, 'M1').focus();
  await page.keyboard.press('Control+Shift+ArrowLeft');
  await is(async () => (await viewNow('many')).groupOrder?.slice(0, 3), ['m1', 'm0', 'm2'], 'one of the first 500');
  await api('PUT', `/api/collections/${tasks.id}`, { schema, views: before });

  // ---- A phone ----
  const phones = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-US', hasTouch: true, isMobile: true, deviceScaleFactor: scale, storageState: await context.storageState() });
  const hand = watch(await phones.newPage());
  await hand.goto(url);
  // Its browser remembers the view that was open last.
  const openOn = async (name) => {
    await hand.getByRole('button', { name: /^View: / }).tap();
    await hand.getByRole('menu').getByText(name, { exact: true }).first().tap();
    await boardOf(hand, name).waitFor();
    await hand.getByRole('menu').first().waitFor({ state: 'detached' });
  };
  await openOn('Steps');
  const small = boardOf(hand, 'Steps');
  await is(heads(small), ['Doing 1', 'Shipped 2', 'No Step 1']);
  await groupButton(hand).tap();
  await panel(hand).getByText('Order, for everyone').waitFor();
  await axe(hand, 'the Group panel on a phone');
  await shot(hand, 'group-panel-phone');
  const eye = panel(hand).getByRole('button', { name: 'Show Next', exact: true });
  const { width, height } = await eye.boundingBox();
  assert(width >= 44 && height >= 44, `an eye is ${width} by ${height} on a phone`);
  await eye.tap();
  await panel(hand).getByRole('button', { name: 'Hide Next', exact: true }).waitFor();
  await hand.getByRole('button', { name: 'Done', exact: true }).tap();
  await hand.getByRole('dialog').waitFor({ state: 'detached' });
  await is(heads(small), ['Next 1', 'Doing 1', 'Shipped 2', 'No Step 1']);
  await head(small, 'Next').tap();
  await hand.getByRole('menuitem', { name: 'Move right' }).tap();
  await is(heads(small), ['Doing 1', 'Next 1', 'Shipped 2', 'No Step 1'], 'moved on a phone');
  // A finger that holds a heading takes the column along; a swipe does not.
  await hand.getByRole('menu').first().waitFor({ state: 'detached' });
  await small.evaluate((el) => (el.scrollLeft = 0));
  const finger = await phones.newCDPSession(hand);
  const touch = (type, ...at) => finger.send('Input.dispatchTouchEvent', { type, touchPoints: at.map(([x, y]) => ({ x, y })) });
  const slide = async (from, to, y) => {
    for (let i = 1; i <= 10; i++) {
      await touch('touchMove', [from + ((to - from) * i) / 10, y]);
      await hand.waitForTimeout(16);
    }
  };
  const [hx, hy] = await mid(head(small, 'Doing'));
  await touch('touchStart', [hx, hy]);
  await slide(hx, hx - 40, hy);
  assert.equal(await small.locator('[data-drop-line]').count(), 0, 'a swipe on a heading takes the column');
  await touch('touchEnd');
  await small.evaluate((el) => (el.scrollLeft = 0));
  await hand.waitForTimeout(500);
  await touch('touchStart', [hx, hy]);
  await hand.waitForTimeout(450);
  await slide(hx, 370, hy);
  await small.locator('[data-drop-line]').waitFor();
  await touch('touchEnd');
  await is(async () => (await viewNow('steps')).groupOrder[0], 'todo', 'a column moved by a finger');
  await openOn('Lanes');
  await axe(hand, 'lanes on a phone');
  await shot(hand, 'lanes-phone');
  assert(await hand.evaluate(() => document.documentElement.scrollWidth <= 390), 'the page scrolls sideways');

  assert.deepEqual(errors, [], 'errors on the page');
});

console.log("ok — a board's columns: in order by hand, hidden and shown for everyone; lanes: both values in one change, folded for oneself");
