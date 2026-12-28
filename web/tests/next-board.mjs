import assert from 'node:assert/strict';
import { join } from 'node:path';
import { AxeBuilder } from '@axe-core/playwright';
import { eventually, focusIn, signIn, withNextFixture } from './fixture.mjs';
import { seedDatabase } from './database-seed.mjs';

// The board of the new frontend (spec 036, slice 3, T011 to T017): its columns
// and cards, a card moved by pointer, keyboard, menu and finger, a refusal that
// puts it back, somebody else's change during a drag, a card in two columns, a
// new card, choosing the kind of a view, a reader, a phone, and a board in a
// document. With NIGARI_SHOTS=<folder> it also takes the pictures for the review.

const VIEWS = [
  { id: 'steps', name: 'Steps', type: 'board', groupBy: 'step' },
  { id: 'tags', name: 'By tag', type: 'board', groupBy: 'tags', hidden: ['link'] },
  { id: 'goals', name: 'By goal', type: 'board', groupBy: 'goal' },
  { id: 'sorted', name: 'By hours', type: 'board', groupBy: 'step', sort: { property: 'hours', dir: 'desc' } },
  { id: 'web', name: 'Web only', type: 'board', groupBy: 'step', filters: [{ property: 'kind', op: 'is', value: 'web' }] },
  { id: 'app', name: 'With app', type: 'board', groupBy: 'tags', filters: [{ property: 'tags', op: 'is', value: 'app' }] },
  { id: 'none', name: 'Nothing', type: 'board', groupBy: 'step', filters: [{ property: 'note', op: 'is', value: 'never' }] },
  { id: 'all', name: 'All', type: 'table' },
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
  const { goal, tasks, rows, schema } = await seedDatabase(api, { workspaceId: ws.id, person: me.id, views: VIEWS });
  // A second note: a card shows one, and counts the rest.
  await api('PUT', `/api/collections/${tasks.id}`, { schema: [...schema, { id: 'aside', name: 'Aside', type: 'text' }] });
  await api('PATCH', `/api/pages/${rows.Launch.id}`, { propsPatch: { aside: 'With a party' } });
  const doc = await api('POST', '/api/pages', { title: 'Plan', workspaceId: ws.id });
  await api('PATCH', `/api/pages/${doc.id}`, {
    content: { format: 'plate', blocks: [{ type: 'p', id: 'above', children: [{ text: 'Above' }] }, { type: 'database', id: 'db', collectionId: tasks.id, local: JSON.stringify({ v: 2, viewId: 'own', views: [{ id: 'own', name: 'Ours', type: 'table' }] }), children: [{ text: '' }] }] },
  });
  // A new row gets a status of its own accord; this one has none.
  await api('PATCH', `/api/pages/${rows.Bare.id}`, { propsPatch: { step: null } });
  const plain = await api('POST', '/api/pages', { title: 'No board', workspaceId: ws.id });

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
  const value = async (title, prop) => (await api('GET', `/api/pages/${rows[title].id}`)).props[prop] ?? null;
  const stored = (title, prop, want) => is(() => value(title, prop), want, `${title}: ${prop}`);
  const set = (title, props) => api('PATCH', `/api/pages/${rows[title].id}`, { propsPatch: props });
  const axe = async (p, what) => {
    const { violations } = await new AxeBuilder({ page: p }).exclude('[data-base-ui-focus-guard]').analyze();
    assert.deepEqual(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes[0].target}`), [], `axe: ${what}`);
  };
  const shot = (p, name) => process.env.NIGARI_SHOTS && p.screenshot({ path: join(process.env.NIGARI_SHOTS, `${name}.png`) });
  const boardOf = (p, view) => p.getByRole('group', { name: `Tasks: ${view}`, exact: true });
  /** Each column with its count and cards, as drawn: "Next 1: Brochure". */
  const drawn = (board) => () =>
    board.evaluate((el) => {
      const counts = [...el.querySelectorAll('[role=img][aria-label$=" card"], [role=img][aria-label$=" cards"]')];
      return counts.map((c) => {
        const name = c.parentElement.textContent.slice(0, -c.textContent.length).trim();
        const list = [...el.querySelectorAll('[role=list]')].find((l) => l.getAttribute('aria-label') === name);
        return `${name} ${c.textContent}: ${[...(list?.querySelectorAll('a') ?? [])].map((a) => a.textContent.trim()).join(', ')}`;
      });
    });
  const cardIn = (board, column, name) => board.getByRole('list', { name: column, exact: true }).getByRole('listitem').filter({ hasText: name });
  const mid = async (l) => {
    const b = await l.boundingBox();
    return [b.x + b.width / 2, b.y + Math.min(b.height / 2, 40)];
  };
  const START = ['Next 1: Brochure', 'Doing 1: Launch', 'Shipped 1: Contact page', 'No Step 1: Bare'];

  // ---- What it loads, and what it shows ----
  const page = watch(await context.newPage());
  const fetched = [];
  page.on('request', (r) => fetched.push(r.url()));
  const chunk = (name) => fetched.some((u) => u.includes(name));
  await page.goto(`${base}/p/${plain.id}`);
  await page.getByLabel('Page text', { exact: true }).waitFor();
  assert(!chunk('BoardView') && !chunk('TableView'), 'a document without a database fetched a view (SC-005)');
  // Never opened here: its first view opens, a board.
  await page.goto(`${base}/p/${tasks.id}`);
  const board = boardOf(page, 'Steps');
  await is(drawn(board), START, 'the columns and their cards');
  assert(chunk('BoardView'), 'the chunk has another name: the check above checks nothing');
  assert(!chunk('TableView'), 'a board fetched the table (SC-005)');
  const launch = cardIn(board, 'Doing', 'Launch');
  const said = await launch.innerText();
  for (const word of ['Website', 'App', 'Grow', 'Mar 14, 2020', 'By spring']) assert(said.includes(word), `the card does not show ${word}: ${said}`);
  assert(!said.includes('Doing'), "a card repeats its column's value");
  await axe(page, 'a board');
  await shot(page, 'board');

  // What does not fit is counted, and opens in place.
  const more = launch.locator('[data-more]');
  assert.match(await more.innerText(), /^\+\d+ more$/);
  await more.click();
  await eventually(async () => (await more.innerText()) === 'less');
  await launch.getByText('With a party').waitFor();
  await more.click();

  // ---- Moved by the pointer ----
  const carry = async (from, to) => {
    await page.mouse.move(...(await mid(from)));
    await page.mouse.down();
    await page.mouse.move(...(await mid(to)), { steps: 6 });
  };
  await carry(launch, cardIn(board, 'Next', 'Brochure'));
  await page.locator('[data-landing]').waitFor();
  assert.equal(await page.locator('[data-carried]').count(), 1);
  await shot(page, 'board-drag');
  // Somebody else moves another card meanwhile: it is seen, and the one in the
  // hand stays there.
  await set('Bare', { step: 'todo' });
  await cardIn(board, 'Next', 'Bare').waitFor();
  assert.equal(await page.locator('[data-carried]').count(), 1, "another's change ended the drag");
  await page.mouse.up();
  await stored('Launch', 'step', 'todo');
  await is(drawn(board), ['Next 3: Launch, Brochure, Bare', 'Doing 0: ', 'Shipped 1: Contact page', 'No Step 0: '], 'after the drop');
  await set('Bare', { step: null });
  await set('Launch', { step: 'doing' });
  await is(drawn(board), START);

  // Called off, and onto "No …", which empties the value.
  await carry(launch, cardIn(board, 'Next', 'Brochure'));
  await page.keyboard.press('Escape');
  await page.mouse.up();
  assert.equal(await value('Launch', 'step'), 'doing', 'Escape moved the card');
  await carry(launch, cardIn(board, 'No Step', 'Bare'));
  await page.mouse.up();
  await cardIn(board, 'No Step', 'Launch').waitFor();
  await eventually(async () => !(await value('Launch', 'step')));
  await set('Launch', { step: 'doing' });
  await is(drawn(board), START);

  // ---- Refused: it goes back, with the reason ----
  const refused = (r) => (r.request().method() === 'PATCH' ? r.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: 'Not today' }) }) : r.fallback());
  await page.route(`**/api/pages/${rows.Launch.id}`, refused);
  await carry(launch, cardIn(board, 'Shipped', 'Contact page'));
  await page.mouse.up();
  await page.getByText('Not today').waitFor();
  await is(drawn(board), START, 'a refused drop stays');
  await page.unroute(`**/api/pages/${rows.Launch.id}`, refused);

  // ---- By keyboard, and from the menu ----
  await launch.locator('a').focus();
  await page.keyboard.press('Control+Shift+ArrowRight');
  await stored('Launch', 'step', 'done');
  await focusIn(page, `a[href="/p/${rows.Launch.id}"]`);
  await page.keyboard.press('Shift+F10');
  await page.getByRole('menuitem', { name: 'Move to', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Next', exact: true }).waitFor();
  assert.deepEqual(await page.getByRole('menuitem', { name: /^(Next|Doing|Shipped|No Step)$/ }).allInnerTexts(), ['Next', 'Doing', 'No Step'], 'the column it is in is offered');
  await shot(page, 'board-menu');
  await page.getByRole('menuitem', { name: 'Doing', exact: true }).click();
  await stored('Launch', 'step', 'doing');
  // The focus goes with the card.
  await focusIn(page, `a[href="/p/${rows.Launch.id}"]`);

  // ---- A new card: its column's value, its name ready to type ----
  // None for "No Step": the server gives a new row its first status.
  assert.deepEqual(await board.getByRole('button', { name: /^New in/ }).evaluateAll((all) => all.map((b) => b.getAttribute('aria-label'))), ['New in Next', 'New in Doing', 'New in Shipped']);
  await board.getByRole('button', { name: 'New in Shipped' }).click();
  await board.getByRole('textbox', { name: 'Name' }).waitFor();
  await focusIn(page, 'input, textarea');
  await page.keyboard.type('Made here');
  await page.keyboard.press('Enter');
  const made = async (title) => (await api('GET', `/api/collections/${tasks.id}/rows?limit=100`)).rows.find((r) => r.title === title);
  await eventually(async () => (await made('Made here'))?.props.step === 'done');
  await cardIn(board, 'Shipped', 'Made here').waitFor();
  await api('DELETE', `/api/pages/${(await made('Made here')).id}`);
  await is(drawn(board), START);

  // ---- The other boards ----
  const open = async (name) => {
    await page.getByRole('tab', { name, exact: true }).click();
    const b = boardOf(page, name);
    await b.waitFor();
    return b;
  };
  // In two columns at once: a drop puts the column's value in place of both.
  const tags = await open('By tag');
  await is(drawn(tags), ['Website 1: Launch', 'App 1: Launch', 'Print 0: ', 'No Tags 3: Brochure, Contact page, Bare']);
  await cardIn(tags, 'App', 'Launch').locator('a').focus();
  await page.keyboard.press('Control+Shift+ArrowRight');
  await stored('Launch', 'tags', ['print']);
  await is(drawn(tags), ['Website 0: ', 'App 0: ', 'Print 1: Launch', 'No Tags 3: Brochure, Contact page, Bare']);
  await set('Launch', { tags: ['web', 'app'] });
  // By a relation: a column for each of its rows.
  const goals = await open('By goal');
  await is(async () => (await drawn(goals)()).sort(), ['Grow 1: Launch', 'Hire 0: ', 'No Goal 3: Brochure, Contact page, Bare', 'Rest 0: ']);
  await cardIn(goals, 'No Goal', 'Bare').locator('a').focus();
  await page.keyboard.press('Shift+F10');
  await page.getByRole('menuitem', { name: 'Move to', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Hire', exact: true }).click();
  await stored('Bare', 'goal', [goal.Hire.id]);
  // Sorted: the view's order says where a card lands, not the pointer.
  const sorted = await open('By hours');
  await cardIn(sorted, 'Shipped', 'Contact page').locator('a').focus();
  await page.keyboard.press('Control+Shift+ArrowLeft');
  await is(async () => (await drawn(sorted)())[1], 'Doing 2: Launch, Contact page');
  await set('Contact page', { step: 'done' });
  // Filtered: a new card has what the view asks for.
  const web = await open('Web only');
  await is(drawn(web), ['Next 0: ', 'Doing 1: Launch', 'Shipped 1: Contact page', 'No Step 0: ']);
  await web.getByRole('button', { name: 'New in Next' }).click();
  await web.getByRole('textbox', { name: 'Name' }).fill('For the web');
  await page.keyboard.press('Enter');
  await eventually(async () => {
    const r = await made('For the web');
    return r?.props.kind === 'web' && r.props.step === 'todo';
  });
  await api('DELETE', `/api/pages/${(await made('For the web')).id}`);
  // The columns' own property filtered: the card has the column's tag and the
  // one asked for, which the server leaves alone once a value is given.
  const app = await open('With app');
  await app.getByRole('button', { name: 'New in Print' }).click();
  await app.getByRole('textbox', { name: 'Name' }).fill('Two tags');
  await page.keyboard.press('Enter');
  await eventually(async () => JSON.stringify((await made('Two tags'))?.props.tags?.slice().sort()) === '["app","print"]');
  await api('DELETE', `/api/pages/${(await made('Two tags')).id}`);
  // Nothing that matches: said, the columns stay.
  const none = await open('Nothing');
  await page.getByText('No rows match').waitFor();
  assert.equal((await drawn(none)()).length, 4);

  // ---- The kind of a view ----
  await open('Steps');
  const tabMenu = async (name) => {
    await page.getByRole('tab', { name, exact: true }).click();
    await page.getByRole('menuitem', { name: 'Rename', exact: true }).waitFor();
  };
  const viewNow = async (name) => (await api('GET', `/api/collections/${tasks.id}`)).views.find((v) => v.name === name);
  await tabMenu('Steps');
  await page.getByRole('menuitem', { name: /^Layout/ }).click();
  await page.getByRole('menuitemradio', { name: 'Table', exact: true }).click();
  await page.getByRole('grid', { name: 'Tasks: Steps', exact: true }).waitFor();
  await eventually(async () => (await viewNow('Steps')).type === 'table');
  await page.keyboard.press('Escape');
  await page.getByRole('menuitem').first().waitFor({ state: 'detached' });
  await tabMenu('Steps');
  await page.getByRole('menuitem', { name: /^Layout/ }).click();
  await page.getByRole('menuitemradio', { name: 'Board', exact: true }).click();
  await is(async () => (await drawn(board)()).length, 4, 'back to a board');
  await eventually(async () => {
    const v = await viewNow('Steps');
    return v.type === 'board' && v.groupBy === 'step';
  });
  await page.keyboard.press('Escape');
  await page.getByRole('menuitem').first().waitFor({ state: 'detached' });
  // Its Group button chooses the columns.
  await page.getByRole('button', { name: /^Group/ }).click();
  await page.getByRole('dialog', { name: 'Group' }).getByRole('button', { name: /^Columns/ }).click();
  const by = page.getByRole('dialog', { name: 'Columns' });
  await by.getByRole('option', { name: 'Kind', exact: true }).waitFor();
  assert.equal(await by.getByRole('option', { name: 'Due', exact: true }).count(), 0, 'a date is offered for columns');
  await by.getByRole('option', { name: 'Kind', exact: true }).click();
  await page.getByRole('dialog', { name: 'Group' }).getByRole('button', { name: 'Columns Kind' }).waitFor();
  await page.keyboard.press('Escape');
  await is(async () => (await drawn(board)()).map((c) => c.replace(/ \d+:.*/, '')), ['Website', 'App', 'Print', 'No Kind']);
  await eventually(async () => (await viewNow('Steps')).groupBy === 'kind');
  await api('PUT', `/api/collections/${tasks.id}`, { views: VIEWS });
  await is(async () => (await drawn(board)())[0], 'Next 1: Brochure');

  // ---- A reader ----
  const reader = { name: 'Rita Reader', email: 'rita@example.test', password: 'next-board-test-1' };
  await api('POST', '/api/users', { ...reader, workspaces: [{ id: ws.id, role: 'viewer' }] });
  const theirs = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-US' });
  await (await signIn(theirs, base, reader)).close();
  const reading = watch(await theirs.newPage());
  await reading.goto(`${base}/p/${tasks.id}`);
  const read = boardOf(reading, 'Steps');
  const readCard = cardIn(read, 'Doing', 'Launch');
  await readCard.waitFor();
  assert.equal(await read.getByRole('button', { name: /^New in/ }).count(), 0, 'a reader is offered a new card');
  await reading.mouse.move(...(await mid(readCard)));
  await reading.mouse.down();
  await reading.mouse.move(...(await mid(cardIn(read, 'Next', 'Brochure'))), { steps: 6 });
  assert.equal(await reading.locator('[data-carried]').count(), 0, 'a reader can pick a card up');
  await reading.mouse.up();
  await reading.goto(`${base}/p/${tasks.id}`);
  await readCard.locator('a').focus();
  await reading.keyboard.press('Control+Shift+ArrowRight');
  await reading.keyboard.press('Shift+F10');
  await reading.getByRole('menuitem').first().waitFor();
  assert.equal(await reading.getByRole('menuitem', { name: 'Move to', exact: true }).count(), 0, 'a reader is offered a move');
  assert.equal(await value('Launch', 'step'), 'doing');
  await theirs.close();

  // ---- A phone ----
  const phones = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-US', hasTouch: true, isMobile: true, deviceScaleFactor: scale, storageState: await context.storageState() });
  const hand = watch(await phones.newPage());
  await hand.goto(`${base}/p/${tasks.id}`);
  const small = boardOf(hand, 'Steps');
  const from = cardIn(small, 'Next', 'Brochure');
  await from.waitFor();
  const second = await cardIn(small, 'Doing', 'Launch').boundingBox();
  assert(second.x < 390 && second.x + second.width > 390, 'the next column does not show at the edge');
  assert.equal(await hand.evaluate(() => document.documentElement.scrollWidth), 390, 'the page is wider than the phone');
  await axe(hand, 'a board on a phone');
  await shot(hand, 'board-phone');
  const finger = await phones.newCDPSession(hand);
  const touch = (type, ...points) => finger.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y]) => ({ x, y })) });
  const [x, y] = await mid(from);
  await touch('touchStart', [x, y]);
  // Held first: a finger that moves at once scrolls the board.
  await hand.waitForTimeout(450);
  for (let i = 1; i <= 8; i++) await touch('touchMove', [x + ((second.x + 30 - x) * i) / 8, y]);
  await hand.locator('[data-landing]').waitFor();
  await shot(hand, 'board-phone-drag');
  await touch('touchEnd');
  await stored('Brochure', 'step', 'doing');
  await set('Brochure', { step: 'todo' });
  await phones.close();

  // ---- In a document ----
  await page.goto(`${base}/p/${doc.id}`);
  const embed = page.getByRole('region', { name: 'Tasks' });
  await embed.getByRole('grid').waitFor();
  await embed.hover();
  await embed.getByRole('button', { name: 'New view' }).click();
  await page.getByRole('menuitem', { name: 'Copy of Steps', exact: true }).click();
  await page.keyboard.press('Escape');
  const inside = embed.getByRole('group', { name: 'Tasks: Copy of Steps', exact: true });
  await is(drawn(inside), ['Next 1: Brochure', 'Doing 1: Launch', 'Shipped 1: Contact page', 'No Step 1: Bare']);
  await shot(page, 'board-embed');
  await cardIn(inside, 'Doing', 'Launch').locator('a').focus();
  await page.keyboard.press('Control+Shift+ArrowLeft');
  await stored('Launch', 'step', 'todo');
  assert.equal((await api('GET', `/api/collections/${tasks.id}`)).views.length, VIEWS.length, "a document's board is one of the database's views");
  const kept = async () => JSON.parse((await api('GET', `/api/pages/${doc.id}`)).content.blocks.find((b) => b.type === 'database').local).views.find((v) => v.name === 'Copy of Steps');
  await eventually(async () => (await kept())?.type === 'board' && (await kept()).groupBy === 'step');

  // ---- A relation whose rows are not to be had ----
  // It said "Loading…" for good, without a card (code review, 2026-12-28).
  const related = `**/api/collections/${schema.find((p) => p.id === 'goal').relationCollection}/rows?*`;
  const answer = (status) => page.route(related, (r) => r.fulfill({ status, contentType: 'application/json', body: '{"error":"no"}' }));
  await page.goto(`${base}/p/${tasks.id}`);
  await answer(403);
  await page.reload();
  const unread = await open('By goal');
  await is(async () => (await drawn(unread)()).map((c) => c.split(':')[0]), ['No Goal 4']);
  await page.unroute(related);
  await answer(500);
  await page.reload();
  await page.getByText('This view could not be loaded.').waitFor();
  await page.unroute(related);

  // ---- Nothing to make columns from ----
  await api('PUT', `/api/collections/${tasks.id}`, { schema: [{ id: 'note', name: 'Note', type: 'text' }], views: [{ id: 'bare', name: 'Bare board', type: 'board' }] });
  await page.goto(`${base}/p/${tasks.id}`);
  await page.getByText('This board has no property to make columns from.').waitFor();

  assert.deepEqual(errors, []);
  console.log('ok: a board, its cards and moving them');
});
