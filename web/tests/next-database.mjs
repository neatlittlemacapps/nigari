import assert from 'node:assert/strict';
import { AxeBuilder } from '@axe-core/playwright';
import { eventually, focusIn, signIn, withNextFixture } from './fixture.mjs';
import { seedDatabase, TABLE_VIEWS } from './database-seed.mjs';

// A database's table in the new frontend (spec 035, slice 3, T019): every type
// edited in place and stored as web/ stores it, Escape, a refusal, a lost
// connection, a change from elsewhere under an open editor, a reader, the
// keyboard alone, and a phone by touch.

const quick = (ms) => new Promise((r) => setTimeout(r, ms));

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
  const { goal, tasks, rows, schema } = await seedDatabase(api, { workspaceId: ws.id, person: me.id, views: TABLE_VIEWS });
  const propsOf = async (title) => (await api('GET', `/api/pages/${rows[title].id}`)).props;
  const stored = (title, prop, want) =>
    eventually(async () => JSON.stringify((await propsOf(title))[prop] ?? null) === JSON.stringify(want)).catch(async () => {
      assert.deepEqual((await propsOf(title))[prop] ?? null, want, `${title}: ${prop}`);
    });

  const page = await context.newPage();
  const errors = [];
  // Reading a page does not fetch the database's screen (SC-006).
  const fetched = [];
  page.on('request', (r) => fetched.push(r.url()));
  await page.goto(`${base}/p/${rows.Launch.id}`);
  await page.getByRole('textbox').first().waitFor();
  assert(!fetched.some((u) => u.includes('DatabaseScreen')), 'a page fetched the database screen');
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${base}/p/${tasks.id}`);
  const grid = page.getByRole('grid');
  await grid.waitFor();
  assert(fetched.some((u) => u.includes('DatabaseScreen')), 'the chunk has another name: the check above checks nothing');
  const row = (title) => grid.getByRole('row').filter({ has: page.getByRole('link', { name: title, exact: true }) });
  const order = ['check', '__name', ...schema.filter((p) => p.id !== 'check').map((p) => p.id)];
  const cell = (title, prop) => row(title).getByRole('gridcell').nth(order.indexOf(prop));
  const nameOf = (prop) => schema.find((p) => p.id === prop).name;
  /** The cell's editor: its one button, or the pencil beside a link. */
  const edit = async (title, prop) => {
    const c = cell(title, prop);
    const pencil = c.getByRole('button', { name: `Edit ${nameOf(prop)}`, exact: true });
    await ((await pencil.count()) ? pencil : c.getByRole('button')).first().click();
  };
  const typeIn = async (title, prop, text, key = 'Enter') => {
    await edit(title, prop);
    await cell(title, prop).getByLabel(nameOf(prop), { exact: true }).fill(text);
    await page.keyboard.press(key);
  };
  const panel = (prop) => page.getByRole('dialog', { name: nameOf(prop), exact: true });
  const option = (prop, name) => panel(prop).getByRole('option', { name, exact: true });

  // ---- What is typed in place ----
  assert.equal(await page.title(), 'Tasks');
  await typeIn('Bare', 'note', 'First words');
  await stored('Bare', 'note', 'First words');
  await typeIn('Bare', 'note', 'Never kept', 'Escape');
  await quick(300);
  await stored('Bare', 'note', 'First words');
  await typeIn('Bare', 'note', '');
  await stored('Bare', 'note', '');
  await typeIn('Bare', 'hours', '4.5');
  await stored('Bare', 'hours', 4.5);
  await typeIn('Bare', 'hours', '');
  await stored('Bare', 'hours', null);
  // By key: a calendar opened over the field would take what is typed, and
  // Enter would save today.
  await cell('Bare', 'due').focus();
  await page.keyboard.press('Enter');
  await cell('Bare', 'due').getByLabel('Due', { exact: true }).waitFor();
  await page.keyboard.type('05062031');
  await page.keyboard.press('Enter');
  await stored('Bare', 'due', '2031-05-06');
  await cell('Bare', 'due').focus();
  await page.keyboard.press('Enter');
  await cell('Bare', 'due').getByLabel('Due', { exact: true }).fill('');
  await page.keyboard.press('Enter');
  await stored('Bare', 'due', null);
  await typeIn('Bare', 'link', '  https://example.org/x  ');
  await stored('Bare', 'link', 'https://example.org/x');
  // Leaving the field saves too, and a link still opens beside its pencil.
  await edit('Launch', 'note');
  await cell('Launch', 'note').getByLabel('Note', { exact: true }).fill('By summer');
  await page.getByRole('heading', { name: 'Tasks', level: 1 }).click();
  await stored('Launch', 'note', 'By summer');
  assert.equal(await cell('Launch', 'link').getByRole('link').getAttribute('href'), 'https://example.com/a');

  await row('Bare').getByRole('checkbox').click();
  await stored('Bare', 'check', true);

  // ---- What is picked ----
  await edit('Bare', 'kind');
  await option('kind', 'App').click();
  await stored('Bare', 'kind', 'app');
  await panel('kind').waitFor({ state: 'detached' });
  // The one it holds, picked again, is taken away.
  await edit('Bare', 'kind');
  await option('kind', 'App').click();
  await stored('Bare', 'kind', '');
  // Typed and not there: made, with web/'s id and the next colour.
  await edit('Bare', 'kind');
  await page.keyboard.type('Radio');
  await page.keyboard.press('Enter');
  await stored('Bare', 'kind', 'radio');
  const kinds = async () => (await api('GET', `/api/collections/${tasks.id}`)).schema.find((p) => p.id === 'kind').options;
  assert.deepEqual((await kinds()).map((o) => o.name), ['Website', 'App', 'Print', 'Radio']);

  await edit('Bare', 'tags');
  await option('tags', 'Print').click();
  await option('tags', 'Website').click();
  await stored('Bare', 'tags', ['print', 'web']);
  await option('tags', 'Print').click();
  await stored('Bare', 'tags', ['web']);
  await page.keyboard.press('Escape');

  await edit('Bare', 'step');
  await panel('step').getByRole('group', { name: 'In progress' }).getByRole('option', { name: 'Doing' }).click();
  await stored('Bare', 'step', 'doing');

  await edit('Bare', 'who');
  await option('who', owner.name).click();
  await stored('Bare', 'who', me.id);
  await edit('Bare', 'who');
  await page.keyboard.type('Somebody Else');
  await page.keyboard.press('Enter');
  await stored('Bare', 'who', 'Somebody Else');
  await edit('Bare', 'who');
  await panel('who').getByRole('button', { name: 'Remove' }).click();
  await stored('Bare', 'who', null);

  await edit('Bare', 'goal');
  await option('goal', 'Hire').click();
  await stored('Bare', 'goal', [goal.Hire.id]);
  await page.keyboard.press('Escape');
  await cell('Bare', 'goal').getByText('Hire').waitFor();

  // ---- Lists ----
  await edit('Bare', 'list');
  await panel('list').getByRole('textbox', { name: 'Add sub-task' }).fill('One');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Two');
  await page.keyboard.press('Enter');
  await panel('list').getByRole('checkbox', { name: 'Two' }).click();
  await panel('list').getByRole('button', { name: 'Move Two up' }).click();
  await eventually(async () => JSON.stringify(((await propsOf('Bare')).list ?? []).map((i) => [i.text, i.done])) === '[["Two",true],["One",false]]');
  await panel('list').getByRole('textbox', { name: 'Sub-task', exact: true }).nth(1).fill('Uno');
  // Closing saves the line being typed.
  await page.keyboard.press('Tab');
  await page.keyboard.press('Escape');
  await eventually(async () => (await propsOf('Bare')).list?.[1]?.text === 'Uno');

  await edit('Bare', 'files');
  const chooser = page.waitForEvent('filechooser');
  await panel('files').getByRole('button', { name: 'Add files' }).click();
  await (await chooser).setFiles([
    { name: 'one.txt', mimeType: 'text/plain', buffer: Buffer.from('1') },
    { name: 'two.txt', mimeType: 'text/plain', buffer: Buffer.from('2') },
  ]);
  const fileNames = async () => ((await propsOf('Bare')).files ?? []).map((f) => f.name).join();
  await eventually(async () => (await fileNames()) === 'one.txt,two.txt');
  await panel('files').getByRole('button', { name: 'Move two.txt up' }).click();
  await eventually(async () => (await fileNames()) === 'two.txt,one.txt');
  await panel('files').getByRole('button', { name: 'Remove one.txt' }).click();
  await eventually(async () => (await fileNames()) === 'two.txt');
  await page.keyboard.press('Escape');

  // Computed values offer no editor.
  assert.equal(await cell('Launch', 'twice').getByRole('button').count(), 0);
  assert.equal(await cell('Launch', 'seen').getByRole('button').count(), 0);

  // ---- What is typed stays, whatever arrives (SC-004) ----
  await edit('Launch', 'note');
  const field = cell('Launch', 'note').getByLabel('Note', { exact: true });
  await field.fill('Half a sent');
  const since = Date.now();
  await api('PATCH', `/api/pages/${rows.Brochure.id}`, { propsPatch: { note: 'From elsewhere' } });
  await api('PATCH', `/api/pages/${rows.Launch.id}`, { propsPatch: { note: 'Also elsewhere' } });
  await cell('Brochure', 'note').getByText('From elsewhere').waitFor();
  assert(Date.now() - since < 2000, `a change elsewhere took ${Date.now() - since} ms`);
  assert.equal(await field.inputValue(), 'Half a sent');
  await field.press('End');
  await page.keyboard.type('ence');
  await page.keyboard.press('Enter');
  await stored('Launch', 'note', 'Half a sentence');

  // ---- Refused: the old value and the reason ----
  await page.route(`**/api/pages/${rows.Launch.id}`, (r) => (r.request().method() === 'PATCH' ? r.fulfill({ status: 403, json: { error: 'No permission' } }) : r.fallback()));
  await typeIn('Launch', 'hours', '99');
  await page.getByRole('alert').waitFor();
  await cell('Launch', 'hours').getByText('8', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Dismiss' }).click();
  await page.unroute(`**/api/pages/${rows.Launch.id}`);

  // ---- No connection: kept, said, and sent later ----
  await page.route('**/api/pages/*', (r) => (r.request().method() === 'PATCH' ? r.abort() : r.fallback()));
  await typeIn('Launch', 'hours', '12');
  await page.getByText('Not saved.').waitFor();
  await cell('Launch', 'hours').getByText('12', { exact: true }).waitFor();
  // Another page and back: still there, still said.
  await page.getByRole('treeitem', { name: 'Goals' }).click();
  await page.getByRole('heading', { name: 'Goals', level: 1 }).waitFor();
  await page.getByRole('treeitem', { name: 'Tasks' }).click();
  await cell('Launch', 'hours').getByText('12', { exact: true }).waitFor();
  await page.getByText('Not saved.').waitFor();
  await page.unroute('**/api/pages/*');
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await stored('Launch', 'hours', 12);
  await page.getByText('Not saved.').waitFor({ state: 'detached' });

  // ---- New rows ----
  await page.getByRole('tab', { name: 'Web only' }).click();
  await eventually(async () => (await grid.getByRole('link').allTextContents()).join().startsWith('Launch'));
  assert.equal(await grid.getByRole('link', { name: 'Brochure' }).count(), 0);
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await grid.getByRole('textbox', { name: 'Name' }).waitFor();
  await page.keyboard.type('Made here');
  await page.keyboard.press('Enter');
  const made = async (title) => (await api('GET', `/api/collections/${tasks.id}/rows?limit=100`)).rows.find((r) => r.title === title);
  await eventually(async () => (await made('Made here'))?.props.kind === 'web');
  // The view last open is the one that opens.
  await page.reload();
  await eventually(async () => (await page.getByRole('tab', { name: 'Web only' }).getAttribute('aria-selected')) === 'true');

  // One that the view cannot show is said, with the way to it.
  const views = [...TABLE_VIEWS, { id: 'later', name: 'Later', type: 'form', dateProp: 'due' }, { id: 'old', name: 'Old', type: 'table', filters: [{ property: 'due', op: 'lt', value: '2021-01-01' }] }];
  await api('PUT', `/api/collections/${tasks.id}`, { views });
  await page.getByRole('tab', { name: 'Old' }).click();
  await grid.getByRole('link', { name: 'Launch' }).waitFor();
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await page.getByText("doesn't match this view's filters").waitFor();
  await page.getByRole('button', { name: 'Open', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Dismiss' }).click();

  // A form shows no rows and offers none (next-form.mjs); what it was set to
  // as another kind is left as it was.
  await page.getByRole('tab', { name: 'Later' }).click();
  await page.getByRole('form', { name: 'Tasks' }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'New', exact: true }).count(), 0);
  assert.equal((await api('GET', `/api/collections/${tasks.id}`)).views.find((v) => v.id === 'later').dateProp, 'due');

  // ---- The keyboard alone ----
  await page.getByRole('tab', { name: 'All' }).click();
  await grid.getByRole('link', { name: 'Launch' }).waitFor();
  await cell('Brochure', '__name').focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('By keyboard');
  await page.keyboard.press('Enter');
  await stored('Brochure', 'note', 'By keyboard');
  // Back on the value, no longer in its field, and on from there.
  await eventually(() => page.evaluate(() => !!document.activeElement?.closest('[role=grid]') && !document.activeElement.matches('input, textarea')));
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await focusIn(page, '[role=combobox]');
  // Down to the option itself: Enter on a part of its name would make a new
  // one, as in web/.
  await page.keyboard.type('web');
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await stored('Brochure', 'kind', 'web');
  await cell('Brochure', '__name').focus();
  await page.keyboard.press('Shift+F10');
  await page.getByRole('menuitem', { name: 'Rename' }).waitFor();
  await focusIn(page, '[role=menu]');
  await page.keyboard.press('Home'); // Open, Open in, Rename
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await grid.getByRole('textbox', { name: 'Name' }).waitFor();
  await page.keyboard.type('Leaflet');
  await page.keyboard.press('Enter');
  await row('Leaflet').waitFor();
  await eventually(async () => (await api('GET', `/api/pages/${rows.Brochure.id}`)).title === 'Leaflet');
  await eventually(() => page.evaluate(() => document.activeElement?.getAttribute('data-cell') === '1'));

  // ⋯ shows under the pointer; the menu can open the row in a tab.
  await row('Launch').hover();
  await row('Launch').locator('button[title^="Row actions"]').click();
  await page.getByRole('menuitem', { name: 'Open in', exact: true }).click();
  await page.getByRole('menuitem', { name: 'New tab' }).click();
  await page.waitForURL(`${base}/p/${rows.Launch.id}`);
  await page.goBack();
  await grid.waitFor();

  // ---- An editor whose property is deleted elsewhere ----
  await edit('Launch', 'note');
  await cell('Launch', 'note').getByLabel('Note', { exact: true }).fill('Too late');
  const { schema: now } = await api('GET', `/api/collections/${tasks.id}`);
  await api('PUT', `/api/collections/${tasks.id}`, { schema: now.filter((p) => p.id !== 'note') });
  await page.getByText('This property is no longer there.').waitFor();
  await api('PUT', `/api/collections/${tasks.id}`, { schema: now });

  const axe = async (where, what) => {
    const { violations } = await new AxeBuilder({ page: where }).analyze();
    assert.deepEqual(violations.filter((v) => ['serious', 'critical'].includes(v.impact)).map((v) => [v.id, v.nodes[0].html]), [], what);
  };
  await page.reload();
  await grid.waitFor();
  await axe(page, 'the table');

  // ---- Someone who may only read ----
  const reader = { name: 'Rita Reader', email: 'rita@example.test', password: 'next-reader-test-1' };
  await api('POST', '/api/users', { ...reader, workspaces: [{ id: ws.id, role: 'viewer' }] });
  const theirs = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US' });
  await (await signIn(theirs, base, reader)).close();
  const reading = await theirs.newPage();
  await reading.goto(`${base}/p/${tasks.id}`);
  const seen = reading.getByRole('grid');
  await seen.getByRole('link', { name: 'Launch' }).waitFor();
  assert.equal(await reading.getByRole('button', { name: 'New', exact: true }).count(), 0);
  assert.equal(await seen.getByRole('button').count(), 0, 'a reader is offered an editor');
  assert.equal(await seen.getByRole('checkbox', { disabled: false }).count(), 0);
  await seen.getByRole('link', { name: 'Launch' }).click();
  await reading.waitForURL(`${base}/p/${rows.Launch.id}`);
  await theirs.close();

  // ---- A phone ----
  const phoneContext = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'en-US' });
  await (await signIn(phoneContext, base, owner)).close();
  const phone = await phoneContext.newPage();
  phone.on('pageerror', (e) => errors.push(e.message));
  await phone.goto(`${base}/p/${tasks.id}`);
  const item = (title) => phone.getByRole('listitem').filter({ has: phone.getByRole('link', { name: title, exact: true }) });
  await item('Launch').waitFor();
  const small = async (what) => {
    const found = await phone.evaluate(() =>
      [...document.querySelectorAll('main a[href], main button, main input, [role=dialog] button, [role=dialog] input, [role=dialog] [role=option], [role=menu] button')]
        .filter((el) => el.checkVisibility() && !el.closest('[aria-hidden=true]') && el.type !== 'file')
        .map((el) => [el.getAttribute('aria-label') || el.textContent, el.getBoundingClientRect()])
        .filter(([, b]) => b.width && Math.round(b.height) < 44)
        .map(([name, b]) => `${name}: ${b.height}`),
    );
    assert.deepEqual(found, [], `${what}: under 44 px`);
    assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth), 390, `${what}: wider than the screen`);
  };
  await small('the rows');
  await axe(phone, 'the rows on a phone');
  await item('Launch').getByRole('button', { name: /Doing/ }).tap();
  const sheet = phone.getByRole('dialog', { name: 'Step' });
  await sheet.getByRole('option', { name: 'Shipped' }).waitFor();
  await quick(300);
  await small('a sheet');
  await axe(phone, 'a sheet');
  await sheet.getByRole('option', { name: 'Shipped' }).tap();
  await stored('Launch', 'step', 'done');
  // Emptied in its open sheet, the value leaves only with the sheet.
  await item('Launch').getByRole('button', { name: /App/ }).tap();
  const tags = phone.getByRole('dialog', { name: 'Tags' });
  await tags.getByRole('option', { name: 'Website' }).tap();
  await tags.getByRole('option', { name: 'App' }).tap();
  await stored('Launch', 'tags', []);
  await tags.getByRole('option', { name: 'Print' }).tap();
  await stored('Launch', 'tags', ['print']);
  await tags.getByRole('button', { name: 'Done' }).tap();
  await tags.waitFor({ state: 'detached' });
  await item('Launch').getByRole('button', { name: /12/ }).first().tap();
  await phone.getByRole('spinbutton', { name: 'Hours' }).fill('13');
  await phone.keyboard.press('Enter');
  await stored('Launch', 'hours', 13);
  await item('Launch').getByRole('button', { name: /^Row actions/ }).tap();
  await phone.getByRole('menuitem', { name: 'Rename' }).tap();
  await phone.getByRole('textbox', { name: 'Name' }).fill('Lift-off');
  await phone.keyboard.press('Enter');
  await item('Lift-off').waitFor();
  await phone.getByRole('button', { name: 'View: All' }).tap();
  await phone.getByRole('menuitemradio', { name: 'By hours' }).tap();
  await phone.getByRole('button', { name: 'View: By hours' }).waitFor();
  await eventually(async () => (await phone.locator('main').getByRole('link').first().textContent()) === 'Lift-off');
  await phone.getByRole('button', { name: 'New', exact: true }).tap();
  await phone.getByRole('textbox', { name: 'Name' }).fill('From a phone');
  await phone.keyboard.press('Enter');
  await item('From a phone').waitFor();

  assert.deepEqual(errors, []);
  console.log('ok — every type is edited in place and stored; refusals, a lost connection, live changes, a reader, the keyboard and a phone');
});
