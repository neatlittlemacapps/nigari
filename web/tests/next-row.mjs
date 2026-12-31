import assert from 'node:assert/strict';
import { AxeBuilder } from '@axe-core/playwright';
import { eventually, signIn, withNextFixture } from './fixture.mjs';
import { seedDatabase } from './database-seed.mjs';

// A database's row as a page, and beside or over its table (spec 035, slice 4,
// T022 to T026): its properties edited where they are read, what the database
// folds away, both peeks, the address and Back, the keyboard, a reader, a
// refusal, a lost connection, and a phone.

const VIEWS = [
  { id: 'side', name: 'Beside', type: 'table', openIn: 'side_peek' },
  { id: 'center', name: 'Over', type: 'table', openIn: 'center_peek' },
  { id: 'page', name: 'Pages', type: 'table' },
  { id: 'web', name: 'Web only', type: 'table', openIn: 'side_peek', filters: [{ property: 'kind', op: 'is', value: 'web' }] },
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
  const { tasks, rows, schema } = await seedDatabase(api, { workspaceId: ws.id, person: me.id, views: VIEWS });
  const doc = await api('POST', '/api/pages', { title: 'A document', workspaceId: ws.id });
  // Hidden on row pages; and hidden only where there is no value.
  await api('PUT', `/api/collections/${tasks.id}`, {
    schema: schema.map((p) => (p.id === 'seen' ? { ...p, pageVisibility: 'hide' } : p.id === 'note' ? { ...p, pageVisibility: 'hide_empty' } : p)),
  });
  const stored = (title, prop, want) =>
    eventually(async () => JSON.stringify((await api('GET', `/api/pages/${rows[title].id}`)).props[prop] ?? null) === JSON.stringify(want)).catch(() => assert.fail(`${title}: ${prop} was not stored as ${JSON.stringify(want)}`));

  const errors = [];
  const newPage = async (from = context) => {
    const p = await from.newPage();
    p.setDefaultTimeout(15000);
    p.on('pageerror', (e) => errors.push(e.message));
    return p;
  };
  const axe = async (p, what) => {
    const { violations } = await new AxeBuilder({ page: p }).analyze();
    const bad = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    assert.deepEqual(bad.map((v) => `${v.id}: ${v.nodes[0].target}`), [], `axe: ${what}`);
  };
  const propertiesIn = (scope) => scope.getByRole('region', { name: 'Properties' });
  const valueIn = (scope, name, of = scope.page?.() ?? scope) => propertiesIn(scope).locator('dl > div').filter({ has: of.locator('dt', { hasText: new RegExp(`^${name}$`) }) }).locator('dd');
  const eventuallyIs = (read, want, why) =>
    eventually(async () => (await read()) === want).catch(async () => assert.equal(await read(), want, why));

  // ---- A row on a page of its own ----
  const page = await newPage();
  const fetched = [];
  page.on('request', (r) => fetched.push(r.url()));
  await page.goto(`${base}/p/${doc.id}`);
  await page.getByRole('textbox').first().waitFor();
  assert(!fetched.some((u) => /RowPage|RowProperties|DatabaseScreen/.test(u)), 'a document fetched the code of a row');
  assert.equal(await propertiesIn(page).count(), 0, 'a document has properties');

  await page.goto(`${base}/p/${rows.Launch.id}`);
  await propertiesIn(page).waitFor();
  assert(fetched.some((u) => u.includes('RowPage')), 'the chunk has another name: the check above checks nothing');
  assert.equal(await page.title(), 'Launch');
  assert.deepEqual(await propertiesIn(page).locator('dt').allTextContents(), schema.filter((p) => p.id !== 'seen').map((p) => p.name), 'the properties, in the order of the database');
  const textBox = page.locator('[data-slate-editor]');
  await textBox.waitFor();
  assert((await propertiesIn(page).boundingBox()).y < (await textBox.boundingBox()).y, 'the properties are not above the text');
  // Press a value, change it as in the table.
  await valueIn(page, 'Note').getByRole('button').click();
  await valueIn(page, 'Note').getByLabel('Note').fill('From its own page');
  await page.keyboard.press('Enter');
  await stored('Launch', 'note', 'From its own page');
  await valueIn(page, 'Step').getByRole('button').click();
  await page.getByRole('option', { name: 'Shipped' }).click();
  await stored('Launch', 'step', 'done');
  await valueIn(page, 'Ready').getByRole('checkbox').click();
  await stored('Launch', 'check', false);
  await valueIn(page, 'Hours').getByRole('button').click();
  await valueIn(page, 'Hours').getByLabel('Hours').fill('6');
  await page.keyboard.press('Enter');
  await stored('Launch', 'hours', 6);
  // A computed value follows, and is not a button.
  await eventuallyIs(() => valueIn(page, 'Twice').textContent(), '12', 'the formula did not follow');
  assert.equal(await valueIn(page, 'Twice').getByRole('button').count(), 0);
  // The folded one.
  const more = propertiesIn(page).getByRole('button', { name: '1 more property' });
  assert.equal(await more.getAttribute('aria-expanded'), 'false');
  await more.click();
  await propertiesIn(page).locator('dt', { hasText: 'Activity' }).waitFor();
  // Hidden when empty: folded where it is empty at the start, and it stays
  // where it is once filled in.
  await page.goto(`${base}/p/${rows.Bare.id}`);
  await propertiesIn(page).getByRole('button', { name: '2 more properties' }).click();
  await valueIn(page, 'Note').getByRole('button', { name: 'Empty' }).click();
  await valueIn(page, 'Note').getByLabel('Note').fill('Filled');
  await page.keyboard.press('Enter');
  await stored('Bare', 'note', 'Filled');
  await propertiesIn(page).getByRole('button', { name: '2 more properties' }).waitFor();
  await axe(page, 'a row on its page');

  // ---- Beside the table: the independent test ----
  await page.goto(`${base}/p/${tasks.id}`);
  const grid = page.getByRole('grid');
  await grid.waitFor();
  const row = (title) => grid.getByRole('row').filter({ has: page.getByRole('link', { name: title, exact: true }) });
  const link = (title) => grid.getByRole('link', { name: title, exact: true });
  const order = ['check', '__name', ...schema.filter((p) => p.id !== 'check').map((p) => p.id)];
  const cell = (title, prop) => row(title).getByRole('gridcell').nth(order.indexOf(prop));
  const side = page.getByRole('complementary', { name: 'Page preview' });
  const heading = (scope) => scope.getByRole('heading', { level: 2 }).first();
  const query = () => new URL(page.url()).search;
  // A press on the open tab opens its settings.
  const pick = async (name) => {
    const tab = page.getByRole('tab', { name, exact: true });
    await tab.waitFor();
    if ((await tab.getAttribute('aria-selected')) !== 'true') await tab.click();
  };

  await pick('Beside');
  await link('Launch').click();
  await heading(side).waitFor();
  assert.equal(await heading(side).textContent(), 'Launch');
  assert.equal(new URL(page.url()).pathname, `/p/${tasks.id}`);
  assert.equal(query(), `?peek=${rows.Launch.id}`, "the address is not web/'s");
  assert.equal(await page.title(), 'Tasks', "the tab's title is no longer the database's");
  assert.equal(await row('Launch').getAttribute('aria-current'), 'true', 'the open row is not marked');
  assert(await side.evaluate((p) => p.contains(document.activeElement)), 'focus did not go in');
  assert.equal(await page.getByRole('main').count(), 1, 'two main landmarks');
  // A property and the text; the table shows the property at once.
  await valueIn(side, 'Hours').getByRole('button').click();
  await valueIn(side, 'Hours').getByLabel('Hours').fill('7');
  await page.keyboard.press('Enter');
  await eventuallyIs(() => cell('Launch', 'hours').textContent(), '7', 'the table does not show what the peek changed');
  await stored('Launch', 'hours', 7);
  await side.locator('[data-slate-editor]').click();
  await page.keyboard.type('Written beside the table');
  await eventually(async () => JSON.stringify((await api('GET', `/api/pages/${rows.Launch.id}`)).content).includes('Written beside the table'));
  // The other way round.
  await cell('Launch', 'hours').getByRole('button').click();
  await cell('Launch', 'hours').getByLabel('Hours').fill('9');
  await page.keyboard.press('Enter');
  await eventuallyIs(() => valueIn(side, 'Hours').textContent(), '9', 'the peek does not show what the table changed');
  // Another row in the same panel, then Back twice.
  await link('Brochure').click();
  await eventuallyIs(() => heading(side).textContent(), 'Brochure', 'another row did not take the panel');
  assert.equal(await side.count(), 1);
  await page.goBack();
  await eventuallyIs(() => heading(side).textContent(), 'Launch', 'Back did not step to the row before');
  await side.locator('[data-slate-editor]').getByText('Written beside the table').waitFor();
  await page.goBack();
  await side.waitFor({ state: 'hidden' });
  assert.equal(query(), '');
  assert.equal(new URL(page.url()).pathname, `/p/${tasks.id}`, 'Back left the table');
  assert.equal(await row('Launch').getAttribute('aria-current'), null, 'the row is still marked');

  // Closing after two rows stands on the table alone, in one step, and Back
  // from there does not open them again.
  const entries = await page.evaluate(() => history.length);
  await link('Launch').click();
  await heading(side).waitFor();
  await link('Brochure').click();
  await eventuallyIs(() => heading(side).textContent(), 'Brochure', 'another row did not take the panel');
  await side.getByRole('button', { name: 'Close', exact: true }).click();
  await side.waitFor({ state: 'hidden' });
  assert.equal(query(), '');
  assert((await page.evaluate(() => history.state.peeks ?? 0)) === 0, 'closing did not go back to the table alone');
  assert(entries <= (await page.evaluate(() => history.length)));
  assert(await cell('Brochure', '__name').evaluate((c) => c === document.activeElement), 'focus did not go back to the row');

  // By keyboard alone: Enter opens, Escape in the text leaves the text, the
  // next closes, and focus is on the row again.
  await page.keyboard.press('Enter');
  await heading(side).waitFor();
  assert(await side.evaluate((p) => p.contains(document.activeElement)), 'focus did not go in by key');
  await side.locator('[data-slate-editor]').focus();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  assert(await side.isVisible(), 'Escape in the text closed the panel');
  // A value's editor has its own Escape, and so has a panel over the page.
  await valueIn(side, 'Hours').getByRole('button').press('Enter');
  await valueIn(side, 'Hours').getByLabel('Hours').fill('99');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  assert(await side.isVisible(), "Escape in a value's field closed the panel");
  await stored('Brochure', 'hours', 2.5);
  await valueIn(side, 'Kind').getByRole('button').press('Enter');
  await page.getByRole('dialog', { name: 'Kind' }).waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('dialog', { name: 'Kind' }).waitFor({ state: 'hidden' });
  await page.waitForTimeout(150);
  assert(await side.isVisible(), "Escape in a value's list closed the panel");
  await page.keyboard.press('Escape');
  await side.waitFor({ state: 'hidden' });
  await eventually(async () => cell('Brochure', '__name').evaluate((c) => c === document.activeElement)).catch(() => assert.fail('Escape did not bring focus back to the row'));

  // Comments, inside the panel; Escape closes them first.
  await link('Launch').click();
  await side.getByRole('button', { name: /^Comments/ }).click();
  const comments = side.getByRole('complementary', { name: 'Comments' });
  await comments.getByRole('textbox').fill('Said beside the table');
  await page.keyboard.press('Control+Enter');
  await comments.getByText('Said beside the table').waitFor();
  const [outer, inner] = [await side.boundingBox(), await comments.boundingBox()];
  assert(inner.x >= outer.x && inner.y > outer.y && inner.width <= outer.width, 'the comments are not inside the panel');
  // Not by losing what is being written: the first Escape leaves the text. The
  // next closes the comments, with the focus on nothing in them.
  await comments.getByRole('textbox').fill('Half a thought');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  assert.equal(await comments.getByRole('textbox').inputValue(), 'Half a thought', 'Escape in a comment lost it');
  await comments.getByText('Said beside the table').click();
  await page.keyboard.press('Escape');
  await comments.waitFor({ state: 'hidden' });
  assert(await side.isVisible(), 'Escape in the comments closed the row');
  await axe(page, 'a row beside the table');

  // The rest of the interface still works over it.
  await page.keyboard.press('Control+k');
  await page.getByRole('combobox', { expanded: true }).waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('combobox', { expanded: true }).waitFor({ state: 'hidden' });
  assert(await side.isVisible(), 'closing search closed the row');

  // Renamed elsewhere: the panel follows.
  await api('PATCH', `/api/pages/${rows.Launch.id}`, { title: 'Launch day' });
  await eventuallyIs(() => heading(side).textContent(), 'Launch day', 'a new name did not reach the panel');
  await api('PATCH', `/api/pages/${rows.Launch.id}`, { title: 'Launch' });
  await eventuallyIs(() => heading(side).textContent(), 'Launch', 'a new name did not reach the panel');

  // A filter that hides the row leaves it open.
  await side.getByRole('button', { name: 'Close', exact: true }).click();
  await side.waitFor({ state: 'hidden' });
  await pick('Web only');
  await link('Contact page').click();
  await heading(side).waitFor();
  await valueIn(side, 'Kind').getByRole('button').click();
  await page.getByRole('option', { name: 'Print' }).click();
  await link('Contact page').waitFor({ state: 'hidden' });
  assert.equal(await heading(side).textContent(), 'Contact page', 'a filter closed the row');
  await page.keyboard.press('Escape');
  await side.waitFor({ state: 'hidden' });
  assert.notEqual(await page.evaluate(() => document.activeElement.tagName), 'BODY', 'focus was lost with the hidden row');

  // A refusal is said once, where it was made, and the old value comes back.
  await pick('Beside');
  await link('Brochure').click();
  await heading(side).waitFor();
  const refuse = (route) => (route.request().method() === 'GET' ? route.fallback() : route.fulfill({ status: 403, contentType: 'application/json', body: '{"error":"Not allowed here"}' }));
  await page.route(`**/api/pages/${rows.Brochure.id}*`, refuse);
  await valueIn(side, 'Hours').getByRole('button').click();
  await valueIn(side, 'Hours').getByLabel('Hours').fill('50');
  await page.keyboard.press('Enter');
  await side.getByRole('alert').waitFor();
  assert.equal(await page.getByRole('alert').count(), 1, 'the refusal is said twice');
  await eventuallyIs(() => valueIn(side, 'Hours').textContent(), '2.5', 'the old value did not come back');
  await side.getByRole('button', { name: 'Dismiss' }).click();
  await page.unroute(`**/api/pages/${rows.Brochure.id}*`, refuse);
  // Without a connection: kept, said once, and sent when it is back.
  await context.setOffline(true);
  await valueIn(side, 'Hours').getByRole('button').click();
  await valueIn(side, 'Hours').getByLabel('Hours').fill('3');
  await page.keyboard.press('Enter');
  await side.getByText(/^Not saved\. It is sent again/).waitFor();
  assert.equal(await page.getByText(/^Not saved\. It is sent again/).count(), 1, 'the lost connection is said twice');
  await context.setOffline(false);
  await stored('Brochure', 'hours', 3);
  await side.getByText(/^Not saved\. It is sent again/).waitFor({ state: 'hidden' });

  // ---- Reload, a copied link, a page of its own, a tab ----
  await page.reload();
  await heading(side).waitFor();
  assert.equal(await heading(side).textContent(), 'Brochure', 'a reload lost the row');
  await page.keyboard.press('Escape');
  await side.waitFor({ state: 'hidden' });
  assert.equal(query(), '');

  const copied = await newPage();
  await copied.goto(`${base}/p/${tasks.id}?peek=${rows.Bare.id}`);
  const there = copied.getByRole('complementary', { name: 'Page preview' });
  await heading(there).waitFor();
  assert.equal(await heading(there).textContent(), 'Bare');
  // Nothing to go back to: closing stays on the database.
  await there.getByRole('button', { name: 'Close', exact: true }).click();
  await there.waitFor({ state: 'hidden' });
  assert.equal(copied.url(), `${base}/p/${tasks.id}`);
  await copied.close();

  // A value saved after the page was read and before its properties are drawn.
  // On a settled table: a page just loaded reads all again by itself.
  const late = await newPage();
  await late.goto(`${base}/p/${tasks.id}`);
  await late.getByRole('grid').getByRole('link', { name: 'Launch', exact: true }).waitFor();
  await late.waitForTimeout(1000);
  await late.route(`**/api/pages/${rows.Launch.id}`, async (route) => {
    const old = await route.fetch();
    await api('PATCH', `/api/pages/${rows.Launch.id}`, { propsPatch: { hours: 11 } });
    await late.waitForTimeout(1000);
    await route.fulfill({ response: old });
  }, { times: 1 });
  await late.getByRole('grid').getByRole('link', { name: 'Launch', exact: true }).click();
  await eventuallyIs(() => valueIn(late.getByRole('complementary', { name: 'Page preview' }), 'Hours').textContent(), '11', 'a value saved while the row was opening is not shown');
  // A tab closed while a row is open stays closed with the row.
  await late.evaluate((ids) => localStorage.setItem('nigari-tabs', JSON.stringify(ids)), [doc.id, tasks.id]);
  await late.goto(`${base}/p/${tasks.id}`);
  const tab2 = late.getByRole('button', { name: 'Close tab A document' });
  await tab2.waitFor();
  await late.getByRole('grid').getByRole('link', { name: 'Launch', exact: true }).click();
  await heading(late.getByRole('complementary', { name: 'Page preview' })).waitFor();
  await tab2.click();
  await tab2.waitFor({ state: 'hidden' });
  await late.getByRole('complementary', { name: 'Page preview' }).getByRole('button', { name: 'Close', exact: true }).click();
  await late.getByRole('complementary', { name: 'Page preview' }).waitFor({ state: 'hidden' });
  await late.waitForTimeout(200);
  assert.equal(await tab2.count(), 0, 'closing the row brought a closed tab back');
  // The page list is not there: a row's page still has its properties.
  await late.route(/\/api\/pages(\?.*)?$/, (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{}' }));
  await late.goto(`${base}/p/${rows.Launch.id}`);
  await valueIn(late, 'Hours').waitFor();
  await late.close();

  // A database of names alone: nothing but the way to add a property, and a
  // refused name is said in the row's panel.
  const names = await api('POST', '/api/pages', { title: 'Names', workspaceId: ws.id, type: 'collection' });
  await api('PUT', `/api/collections/${names.id}`, { schema: [], views: [{ id: 'v', name: 'All', type: 'table', openIn: 'side_peek' }] });
  const only = await api('POST', '/api/pages', { title: 'Only a name', parentId: names.id });
  const bare = await newPage();
  await bare.goto(`${base}/p/${names.id}`);
  await bare.getByRole('link', { name: 'Only a name' }).click();
  const barePeek = bare.getByRole('complementary', { name: 'Page preview' });
  await heading(barePeek).waitFor();
  assert.deepEqual(await propertiesIn(barePeek).getByRole('button').allTextContents(), ['Add a property']);
  await bare.route(`**/api/pages/${only.id}`, (route) => (route.request().method() === 'GET' ? route.fallback() : route.fulfill({ status: 403, contentType: 'application/json', body: '{"error":"Not allowed here"}' })));
  await bare.getByRole('gridcell', { name: /Only a name/ }).first().focus();
  await bare.keyboard.press('Shift+F10');
  await bare.getByRole('menuitem', { name: 'Rename' }).click();
  await bare.getByRole('grid').getByRole('textbox').fill('Another name');
  await bare.keyboard.press('Enter');
  await barePeek.getByRole('alert').waitFor();
  await bare.close();

  await link('Launch').click();
  await side.getByRole('button', { name: 'Open as full page' }).click();
  await page.waitForURL(`${base}/p/${rows.Launch.id}`);
  await page.getByRole('heading', { level: 1, name: 'Launch' }).waitFor();
  assert.equal(await side.count(), 0);
  await page.goBack();
  await heading(side).waitFor();
  assert.equal(await heading(side).textContent(), 'Launch', 'Back from the full page did not open the row beside the table');
  // The sidebar's own link to the database closes the row.
  await page.getByRole('navigation').getByText('Tasks', { exact: true }).first().click();
  await side.waitFor({ state: 'hidden' });

  const opened = context.waitForEvent('page');
  await link('Launch').click({ modifiers: ['ControlOrMeta'] });
  const tab = await opened;
  await tab.waitForURL(`${base}/p/${rows.Launch.id}`);
  await tab.close();
  assert.equal(await side.count(), 0, 'a click for a new tab opened the row here');
  await pick('Pages');
  await link('Launch').click();
  await page.waitForURL(`${base}/p/${rows.Launch.id}`);
  await page.goBack();

  // ---- Over the table ----
  await grid.waitFor();
  await pick('Over');
  await link('Launch').click();
  const centre = page.getByRole('dialog', { name: 'Page preview' });
  await heading(centre).waitFor();
  assert.equal(query(), `?peek=${rows.Launch.id}&as=center`);
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    assert(await centre.evaluate((p) => p.contains(document.activeElement)), `Tab ${i + 1} left the panel`);
  }
  await axe(page, 'a row over the table');
  await page.reload();
  await heading(centre).waitFor();
  // A press beside an open list closes the list alone.
  await valueIn(centre, 'Kind').getByRole('button').click();
  await page.getByRole('dialog', { name: 'Kind' }).waitFor();
  // Tab belongs to the list while it is open: the panel does not take it.
  await page.keyboard.press('Tab');
  assert(!(await centre.evaluate((p) => p.contains(document.activeElement))), 'Tab in an open list went to the panel under it');
  await page.mouse.click(5, 5);
  await page.getByRole('dialog', { name: 'Kind' }).waitFor({ state: 'hidden' });
  assert(await centre.isVisible(), 'a press that closed a list closed the row too');
  await page.mouse.click(5, 5);
  await centre.waitFor({ state: 'hidden' });
  await eventually(async () => cell('Launch', '__name').evaluate((c) => c === document.activeElement)).catch(() => assert.fail('focus did not go back to the row'));

  // A window made narrow keeps the page inside as it is.
  await pick('Beside');
  await link('Launch').click();
  const text = side.locator('[data-slate-editor]');
  await text.waitFor();
  await text.evaluate((el) => (el.dataset.kept = 'yes'));
  await page.setViewportSize({ width: 800, height: 900 });
  await centre.waitFor();
  assert.equal(await centre.locator('[data-slate-editor]').getAttribute('data-kept'), 'yes', 'the page was drawn anew');
  assert.equal((await centre.boundingBox()).width, 800);
  await page.close();

  // ---- Who may only read ----
  const guest = { name: 'Rita Reader', email: 'rita@example.test', password: 'next-reader-test-1' };
  await api('POST', '/api/users', { ...guest, workspaces: [{ id: ws.id, role: 'viewer' }] });
  const readers = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US' });
  await (await signIn(readers, base, guest)).close();
  const reading = await newPage(readers);
  await reading.goto(`${base}/p/${tasks.id}?peek=${rows.Launch.id}`);
  const read = reading.getByRole('complementary', { name: 'Page preview' });
  await valueIn(read, 'Hours').waitFor();
  assert.equal(await read.getByText('Can view').count(), 1);
  assert.equal(await propertiesIn(read).getByRole('button', { name: /^Edit / }).count(), 0);
  assert.equal(await valueIn(read, 'Hours').getByRole('button').count(), 0, 'a reader is offered an editor');
  await readers.close();

  // ---- A phone ----
  const phones = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'en-US', storageState: await context.storageState() });
  const phone = await newPage(phones);
  await phone.goto(`${base}/p/${tasks.id}`);
  await phone.getByRole('link', { name: 'Launch', exact: true }).tap();
  const full = phone.getByRole('dialog', { name: 'Page preview' });
  await heading(full).waitFor();
  await valueIn(full, 'Hours').waitFor();
  const box = await full.boundingBox();
  assert.deepEqual([box.x, box.y, box.width, box.height], [0, 0, 390, 844], 'it does not fill the screen');
  assert(await phone.evaluate(() => document.documentElement.scrollWidth <= 390), 'the screen scrolls sideways');
  const small = await full.evaluate((p) =>
    [...p.querySelectorAll('header button, section button')].filter((b) => b.getClientRects().length && b.getBoundingClientRect().height < 43.9).map((b) => b.getAttribute('aria-label') ?? b.textContent),
  );
  assert.deepEqual(small, [], 'too small for a finger');
  await axe(phone, 'a row on a phone');
  await valueIn(full, 'Kind').getByRole('button').tap();
  await phone.getByRole('option', { name: 'App' }).tap();
  await stored('Launch', 'kind', 'app');
  await phone.getByRole('dialog', { name: 'Kind' }).waitFor({ state: 'hidden' });
  await phone.goBack();
  await full.waitFor({ state: 'hidden' });
  await phone.locator(`[data-row="${rows.Launch.id}"]`).getByText('App', { exact: true }).first().waitFor();
  await phones.close();

  assert.deepEqual(errors, [], 'errors in the page');
  await context.close();
  console.log('ok — a row has its properties on its page, opens beside and over its table, and Back, Escape, a reader, a refusal, a lost connection and a phone behave');
});
