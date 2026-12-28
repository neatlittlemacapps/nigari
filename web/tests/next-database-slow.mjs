import assert from 'node:assert/strict';
import { eventually, signIn, withNextFixture } from './fixture.mjs';
import { seedDatabase, TABLE_VIEWS } from './database-seed.mjs';

// The database screen of the new frontend on a slow connection (spec 035,
// slice 3): what a code review found that only shows while an answer is still
// under way. Each step holds one kind of request back, does something else
// meanwhile, and lets it go.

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
  const views = [...TABLE_VIEWS, { id: 'print', name: 'Print only', type: 'table', filters: [{ property: 'kind', op: 'is', value: 'print' }] }];
  const { goals, tasks, rows, schema } = await seedDatabase(api, { workspaceId: ws.id, person: me.id, views });
  const value = async (title, prop) => (await api('GET', `/api/pages/${rows[title].id}`)).props[prop];
  const becomes = (title, prop, want) =>
    eventually(async () => JSON.stringify(await value(title, prop)) === JSON.stringify(want)).catch(async () => assert.deepEqual(await value(title, prop), want, `${title}: ${prop}`));

  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  /** Holds back requests that match until the function it answers is called. */
  const hold = async (url, method, end = (r) => r.continue()) => {
    const held = [];
    let open = false;
    const handler = (r) => {
      if (r.request().method() !== method) return r.fallback();
      if (open) return end(r);
      held.push(r);
    };
    await page.route(url, handler);
    return {
      waiting: () => eventually(() => held.length > 0),
      go: async () => {
        open = true;
        await Promise.all(held.map(end));
      },
      stop: () => page.unroute(url, handler),
    };
  };
  await page.goto(`${base}/p/${tasks.id}`);
  const grid = page.getByRole('grid');
  await grid.waitFor();
  const order = ['check', '__name', ...schema.filter((p) => p.id !== 'check').map((p) => p.id)];
  const cell = (title, prop) =>
    grid.getByRole('row').filter({ has: page.getByRole('link', { name: title, exact: true }) }).getByRole('gridcell').nth(order.indexOf(prop));
  const dialog = (name) => page.getByRole('dialog', { name, exact: true });

  // ---- Two new options at once, and one picked while they are being made ----
  const saving = await hold(`**/api/collections/${tasks.id}`, 'PUT');
  await cell('Bare', 'tags').getByRole('button').click();
  await dialog('Tags').getByRole('combobox').fill('Radio');
  await page.keyboard.press('Enter');
  await dialog('Tags').getByRole('combobox').fill('Fair');
  await page.keyboard.press('Enter');
  await dialog('Tags').getByRole('combobox').fill('');
  await dialog('Tags').getByRole('option', { name: 'Print', exact: true }).click();
  await becomes('Bare', 'tags', ['print']);
  await saving.waiting();
  await saving.go();
  await becomes('Bare', 'tags', ['print', 'radio', 'fair']);
  await saving.stop();
  const options = (await api('GET', `/api/collections/${tasks.id}`)).schema.find((p) => p.id === 'tags').options;
  assert.deepEqual(options.map((o) => o.name), ['Website', 'App', 'Print', 'Radio', 'Fair'], 'one new option took the other away');
  await page.keyboard.press('Escape');

  // ---- An upload that ends after its cell left the screen ----
  const [a, b] = await Promise.all(
    ['a.txt', 'b.txt'].map(async (name) => {
      const r = await context.request.post(`${base}/api/upload`, { multipart: { file: { name, mimeType: 'text/plain', buffer: Buffer.from(name) } } });
      return { url: (await r.json()).url, name };
    }),
  );
  await api('PATCH', `/api/pages/${rows.Bare.id}`, { propsPatch: { files: [a, b] } });
  await cell('Bare', 'files').getByText('b.txt').first().waitFor();
  const sending = await hold('**/api/upload', 'POST');
  await cell('Bare', 'files').getByRole('button', { name: 'Edit Papers' }).click();
  const chooser = page.waitForEvent('filechooser');
  await dialog('Papers').getByRole('button', { name: 'Add files' }).click();
  await (await chooser).setFiles([{ name: 'big.txt', mimeType: 'text/plain', buffer: Buffer.from('1') }]);
  await sending.waiting();
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: 'By hours' }).click();
  await api('PATCH', `/api/pages/${rows.Bare.id}`, { propsPatch: { files: [b] } });
  await sending.go();
  await eventually(async () => (await value('Bare', 'files')).some((f) => f.name === 'big.txt'));
  assert.deepEqual((await value('Bare', 'files')).map((f) => f.name), ['b.txt', 'big.txt'], 'a file removed meanwhile came back');
  await sending.stop();
  await page.getByRole('tab', { name: 'All', exact: true }).click();

  // ---- A save that fails after going to another page and back ----
  const patching = await hold(`**/api/pages/${rows.Launch.id}`, 'PATCH', (r) => r.abort());
  await cell('Launch', 'hours').getByRole('button').click();
  await cell('Launch', 'hours').getByLabel('Hours', { exact: true }).fill('21');
  await page.keyboard.press('Enter');
  await patching.waiting();
  // Not confirmed yet: the browser asks before it closes the tab.
  const asks = () => page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })));
  assert.equal(await asks(), true, 'a value still being sent could be closed away');
  await page.getByRole('treeitem', { name: 'Goals' }).click();
  await page.getByRole('heading', { name: 'Goals', level: 1 }).waitFor();
  await page.getByRole('treeitem', { name: 'Tasks' }).click();
  await cell('Launch', 'hours').getByText('21', { exact: true }).waitFor();
  await patching.go();
  await page.getByText('Not saved.').waitFor();
  await patching.stop();
  // Sent again by itself, without anything else happening.
  await becomes('Launch', 'hours', 21);
  await page.getByText('Not saved.').waitFor({ state: 'detached' });
  assert.equal(await asks(), false);

  // ---- A new row that arrives when another view is open ----
  await page.getByRole('tab', { name: 'Web only' }).click();
  await grid.getByRole('link', { name: 'Launch' }).waitFor();
  const making = await hold('**/api/pages', 'POST');
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await making.waiting();
  await page.getByRole('tab', { name: 'Print only' }).click();
  await grid.getByRole('link', { name: 'Brochure' }).waitFor();
  // Every answer of the rows is held, so only the new row itself could show.
  const reading = await hold('**/api/collections/*/rows?*', 'GET');
  const answered = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/api/pages'));
  await making.go();
  await answered;
  await eventually(async () => (await page.getByRole('button', { name: 'New', exact: true }).getAttribute('aria-disabled')) !== 'true');
  assert.equal(await grid.getByRole('link').count(), 1, 'a row of another view was shown');
  assert.equal(await grid.getByRole('textbox').count(), 0);
  await reading.go();
  await reading.stop();
  await making.stop();

  // ---- A name read before a newer one ----
  await page.getByRole('tab', { name: 'All', exact: true }).click();
  await cell('Launch', 'goal').getByText('Grow').waitFor();
  let first = true;
  let letGo;
  const slow = new Promise((r) => (letGo = r));
  await page.route(`**/api/collections/${goals.id}/rows?*`, async (r) => {
    if (!first) return r.continue();
    first = false;
    const old = await r.fetch();
    await slow;
    await r.fulfill({ response: old });
  });
  await cell('Launch', 'goal').getByRole('button').click();
  await eventually(() => !first);
  const added = await api('POST', '/api/pages', { parentId: goals.id, title: 'Travel' });
  await dialog('Goal').getByRole('option', { name: 'Travel' }).waitFor();
  const late = page.waitForResponse((r) => r.url().includes(`/api/collections/${goals.id}/rows`));
  letGo();
  await late;
  await page.evaluate(() => new Promise((r) => setTimeout(r, 200)));
  assert.equal(await dialog('Goal').getByRole('option', { name: 'Travel' }).count(), 1, `an older answer took ${added.id} away`);
  await page.keyboard.press('Escape');

  // ---- Options as an old database may hold them ----
  await page.route(`**/api/collections/${tasks.id}`, async (r) => {
    if (r.request().method() !== 'GET') return r.fallback();
    const got = await r.fetch();
    const config = await got.json();
    config.schema.find((p) => p.id === 'kind').options = ['web', { id: 'app' }, { color: '#337ea9' }, null];
    await r.fulfill({ response: got, json: config });
  });
  await page.reload();
  await cell('Launch', 'kind').getByRole('button').click();
  await dialog('Kind').getByRole('option', { name: 'app' }).waitFor();
  assert.deepEqual(await dialog('Kind').getByRole('option').allTextContents(), ['web', 'app']);
  await page.keyboard.press('Escape');
  await page.unroute(`**/api/collections/${tasks.id}`);

  // ---- A change while a long database is being read ----
  for (let n = 0; n < 750; n += 25) await Promise.all(Array.from({ length: 25 }, (_, i) => api('POST', '/api/pages', { parentId: goals.id, title: `Goal ${n + i}` })));
  // A table alone: the board a new database opens on would ask for rows too.
  await api('PUT', `/api/collections/${goals.id}`, { views: [{ id: 'table', name: 'Table', type: 'table' }] });
  let release;
  const second = new Promise((r) => (release = r));
  let batches = 0;
  await page.route(`**/api/collections/${goals.id}/rows?*`, async (r) => {
    // The third request is the load's last batch. One begun again would come
    // after it, and is held with little to show.
    batches++;
    if (batches === 3 || batches > 4) await second;
    await r.continue();
  });
  await page.goto(`${base}/p/${goals.id}`);
  await page.getByRole('tab', { name: 'Table', exact: true }).click();
  const count = async () => Number((await grid.getAttribute('aria-rowcount')) ?? 0);
  await eventually(async () => (await count()) > 500);
  const before = await count();
  await api('PATCH', `/api/pages/${added.id}`, { title: 'Travel far' });
  let least = before;
  for (let i = 0; i < 12; i++) {
    least = Math.min(least, await count());
    await page.evaluate(() => new Promise((r) => setTimeout(r, 100)));
  }
  assert.equal(least, before, 'rows left the screen while they were read again');
  release();
  await grid.locator('tfoot').waitFor();
  await grid.getByText('754 rows').waitFor();
  await eventually(async () => (await grid.getByRole('link', { name: 'Travel far', exact: true }).count()) === 1);
  await page.unroute(`**/api/collections/${goals.id}/rows?*`);

  // ---- "Open in new tab" on a phone, which draws no tabs ----
  const phoneContext = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'en-US' });
  await (await signIn(phoneContext, base, owner)).close();
  const phone = await phoneContext.newPage();
  await phone.goto(`${base}/p/${tasks.id}`);
  await phone.getByRole('button', { name: 'Row actions: Launch' }).tap();
  await phone.getByRole('menuitem', { name: 'Open in', exact: true }).tap();
  const opened = phoneContext.waitForEvent('page');
  await phone.getByRole('menuitem', { name: 'New tab' }).tap();
  await (await opened).waitForURL(`**/p/${rows.Launch.id}`);
  assert(phone.url().endsWith(tasks.id), 'the database left the screen');

  assert.deepEqual(errors, []);
});
console.log('ok — two options at once, a late upload, a late refusal, a late row, an older answer, old options, a long read and a new tab on a phone');
