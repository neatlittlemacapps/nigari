// A page's head in the new frontend (spec 037, slice 2; T004, T005, T007):
// icon, title, cover, description and tags, the same on a document, a
// database, a database's row and beside another page.
//
//   - each is added, changed and taken away, and is there after a reload;
//   - the path, the sidebar and the tab follow the title while it is typed;
//   - a reader sees them and can change none;
//   - unreachable: said, kept, and sent once the server is back; refused: the
//     server's reason, the words stay;
//   - a change made elsewhere shows, except in the field being typed in;
//   - the keyboard: Enter goes on to the text, the pickers give focus back;
//   - a phone at 390 px, and a head whose own part does not load.
//
//   node next-page-head.mjs   (needs web-next/dist: cd web-next && npm run build)
//   SHOTS=<folder>            keeps a picture of each screen

import assert from 'node:assert/strict';
import { AxeBuilder } from '@axe-core/playwright';
import { withNextFixture, signIn } from './fixture.mjs';

const para = (id, text) => ({ type: 'p', id, children: [{ text }] });
const desktop = { viewport: { width: 1280, height: 800 } };
const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const LONG = 'A title that somebody wrote as a whole sentence, which has to go over more than one line on any screen';

/** Until it no longer throws; what it threw last, after ten seconds. */
async function eventually(check) {
  for (let left = 100; ; left--) {
    try {
      return await check();
    } catch (e) {
      if (left === 0) throw e;
      await new Promise((r) => setTimeout(r, 100));
    }
  }
}

await withNextFixture(async ({ browser, base, owner }) => {
  const errors = [];
  const watch = (page) => page.on('pageerror', (e) => errors.push(e.message));
  /** A screen worth looking at: checked by axe, and kept as a picture if asked. */
  const shot = async (page, name) => {
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
    const { violations } = await new AxeBuilder({ page }).analyze();
    const bad = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`);
    assert.deepEqual(bad, [], `axe on ${name}`);
  };
  const context = await browser.newContext(desktop);
  context.setDefaultTimeout(10_000);
  const page = await signIn(context, base, owner);
  watch(page);
  const api = context.request;
  const ws = (await (await api.get(`${base}/api/workspaces`)).json())[0];
  const make = async (data) => {
    const r = await api.post(`${base}/api/pages`, { data: { workspaceId: ws.id, ...data } });
    assert(r.ok(), `make ${data.title}: HTTP ${r.status()}`);
    return r.json();
  };
  const patch = async (id, data) => {
    const r = await api.patch(`${base}/api/pages/${id}`, { data });
    assert(r.ok(), `write: HTTP ${r.status()}`);
  };
  const stored = async (id) => (await api.get(`${base}/api/pages/${id}`)).json();
  const saved = (id, field, want) =>
    eventually(async () => {
      const got = (await stored(id))[field];
      assert.deepEqual(typeof want === 'function' ? want(got ?? '') : got, typeof want === 'function' ? true : want, `${field} is saved: ${JSON.stringify(got)}`);
    });

  const top = await make({ title: 'Handbook' });
  const doc = await make({ title: 'Plan', parentId: top.id });
  await patch(doc.id, { content: { format: 'plate', blocks: [para('b1', 'The text of the plan.')] } });
  const other = await make({ title: 'Other' });
  await patch(other.id, { tags: ['launch', 'later'] });
  const db = await make({ title: 'Projects', type: 'collection' });
  const row = await make({ title: 'Apollo', parentId: db.id });

  const nav = page.getByRole('navigation', { name: 'Sidebar' });
  const path = page.getByRole('navigation', { name: 'Path' });
  const title = page.getByRole('textbox', { name: 'Title', exact: true });
  const go = async (p, id, name) => {
    await p.goto(`${base}/p/${id}`);
    await p.getByRole('heading', { level: 1, name, exact: true }).waitFor();
  };

  const focused = (what, why) => eventually(async () => assert(await what.evaluate((el) => el === document.activeElement), `the focus: ${why}`));

  // ——— a document: the title, and everything that follows it ———
  await go(page, doc.id, 'Plan');
  await path.getByRole('link', { name: 'Handbook' }).waitFor();
  assert.equal(await path.locator('[aria-current=page]').textContent(), 'Plan');
  let held;
  await context.route(`**/api/pages/${doc.id}`, async (route) => {
    if (route.request().method() === 'PATCH' && held) await held;
    await route.continue();
  });
  let release;
  held = new Promise((r) => (release = r));
  await title.fill('Plan for spring');
  await path.getByText('Plan for spring', { exact: true }).waitFor();
  await nav.getByRole('treeitem', { name: 'Plan for spring', exact: true }).waitFor();
  assert.equal((await stored(doc.id)).title, 'Plan', 'all of that before the server had it');
  release();
  held = null;
  await saved(doc.id, 'title', 'Plan for spring');
  await title.press('Enter');
  await page.keyboard.type('Now. ');
  await page.getByText('Now. The text of the plan.').waitFor();
  assert.equal(await title.inputValue(), 'Plan for spring', 'Enter is no line break');
  // A pasted line break is a space.
  await title.fill('Plan\nfor autumn');
  assert.equal(await title.inputValue(), 'Plan for autumn');
  await saved(doc.id, 'title', 'Plan for autumn');

  // ——— the icon ———
  await page.getByRole('button', { name: 'Emoji' }).click();
  await page.getByRole('tab', { name: 'Icons' }).click();
  await page.getByRole('button', { name: 'Material' }).click();
  await page.getByRole('searchbox', { name: 'Search' }).fill('rocket');
  await page.getByRole('button', { name: 'Rocket', exact: true }).click();
  await saved(doc.id, 'icon', (v) => v.startsWith('mdi:Rocket'));
  const icon = page.getByRole('button', { name: 'Change icon' });
  await icon.locator('svg').waitFor();
  await eventually(async () => assert(await icon.evaluate((el) => el === document.activeElement), 'the icon has the focus its adder had'));
  assert.equal(await page.getByRole('button', { name: 'Emoji' }).count(), 0, 'nothing offers what is there');
  const upload = async (button, file) => {
    const chooser = page.waitForEvent('filechooser');
    await button.click();
    await (await chooser).setFiles(file);
  };
  await icon.click();
  await page.getByRole('tab', { name: 'Upload' }).click();
  await upload(page.getByRole('button', { name: 'Upload picture' }), { name: 'icon.png', mimeType: 'image/png', buffer: PIXEL });
  await saved(doc.id, 'icon', (v) => v.startsWith('/files/'));
  await icon.locator('img').waitFor();
  await nav.getByRole('treeitem', { name: 'Plan for autumn' }).locator('img').waitFor();
  await page.keyboard.press('Escape');

  // ——— the cover ———
  await page.getByRole('button', { name: 'Cover', exact: true }).click();
  await page.getByRole('button', { name: 'Gradient 2', exact: true }).click();
  await saved(doc.id, 'cover', (v) => v.startsWith('gradient:'));
  await page.keyboard.press('Escape');
  await shot(page, 'document');
  await page.locator('[data-cover]').hover();
  // Under the pointer or with the keyboard, as in web/.
  const tools = page.getByRole('button', { name: 'Change cover' }).locator('xpath=ancestor::*[parent::*[@data-cover]]');
  const seen = (want, why) => eventually(async () => assert.equal(await tools.evaluate((el) => getComputedStyle(el).opacity === '1'), want, why));
  await title.focus();
  await page.mouse.move(5, 5);
  await seen(false, "the cover's buttons wait for the pointer");
  await page.locator('[data-cover]').hover({ position: { x: 20, y: 20 } });
  await seen(true, 'they show under the pointer');
  await page.mouse.move(5, 5);
  await seen(false, 'and go with it');
  await page.getByRole('button', { name: 'Change cover' }).focus();
  await seen(true, 'the keyboard shows them too');
  await page.getByRole('button', { name: 'Change cover' }).click();
  await upload(page.getByRole('button', { name: 'Upload image' }), { name: 'cover.png', mimeType: 'image/png', buffer: PIXEL });
  await saved(doc.id, 'cover', (v) => v.startsWith('/files/'));
  await page.locator('[data-cover] img').waitFor();
  // Too large: said, and the cover stays.
  await context.route('**/api/upload*', (route) => route.fulfill({ status: 413, contentType: 'application/json', body: '{"error":"file is too large"}' }));
  await page.locator('[data-cover]').hover();
  await page.getByRole('button', { name: 'Change cover' }).click();
  await upload(page.getByRole('button', { name: 'Upload image' }), { name: 'cover.png', mimeType: 'image/png', buffer: PIXEL });
  await page.getByRole('alert').filter({ hasText: /\S/ }).first().waitFor();
  await shot(page, 'too-large');
  await context.unroute('**/api/upload*');
  await saved(doc.id, 'cover', (v) => v.startsWith('/files/'));
  await page.locator('[data-cover]').getByRole('button', { name: 'Remove' }).click();
  await saved(doc.id, 'cover', '');
  await page.locator('[data-cover]').waitFor({ state: 'detached' });
  // Its button is gone; the one that adds a cover has the focus instead (code review).
  await focused(page.getByRole('button', { name: 'Cover', exact: true }), 'after Remove');

  // ——— the description ———
  await page.getByRole('button', { name: 'Description', exact: true }).click();
  const description = page.getByRole('textbox', { name: 'Description' });
  await eventually(async () => assert(await description.evaluate((el) => el === document.activeElement), 'it is ready to type in'));
  await title.click();
  await description.waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'Description', exact: true }).click();
  await page.keyboard.type('What we do in autumn.');
  await saved(doc.id, 'description', 'What we do in autumn.');

  // ——— the tags ———
  const tag = page.getByRole('combobox', { name: 'Add a tag' });
  await tag.click();
  await page.keyboard.type('lau');
  await page.getByRole('option', { name: /launch/ }).waitFor();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await saved(doc.id, 'tags', ['launch']);
  await page.keyboard.type('#Big idea,');
  await saved(doc.id, 'tags', (v) => v.length === 2 && v[1].toLowerCase() === 'big-idea');
  await page.keyboard.type('LAUNCH,');
  // A tag typed in full is that tag, not a longer one that starts like it (code review).
  await patch(other.id, { tags: ['launch', 'later', 'project', 'project-a', 'project-a'] });
  await patch(top.id, { tags: ['project-a'] });
  await eventually(async () => {
    await tag.fill('project-');
    await page.getByRole('option', { name: /project-a/ }).waitFor({ timeout: 300 });
  });
  await tag.fill('project');
  await page.keyboard.press('Enter');
  await saved(doc.id, 'tags', (v) => v.includes('project') && !v.includes('project-a'));
  await page.getByRole('button', { name: 'Remove tag project' }).click();
  await page.locator('[data-tag=launch]').getByRole('button').first().click();
  await page.getByRole('menuitemradio', { name: 'Red' }).or(page.getByRole('menuitem', { name: 'Red' })).click();
  await eventually(async () => assert.equal((await (await api.get(`${base}/api/tag-colors?workspace=${ws.id}`)).json()).launch, 'red'));
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /Remove tag big-idea/i }).click();
  await saved(doc.id, 'tags', ['launch']);

  await page.reload();
  await page.getByRole('heading', { level: 1, name: 'Plan for autumn' }).waitFor();
  await page.getByText('#launch').waitFor();
  assert.equal(await description.inputValue(), 'What we do in autumn.');
  await icon.locator('img').waitFor();

  // ——— changed elsewhere: shown, but not over what is being typed ———
  await patch(doc.id, { description: 'Written by somebody else.' });
  await eventually(async () => assert.equal(await description.inputValue(), 'Written by somebody else.'));
  held = new Promise((r) => (release = r));
  await title.fill('My own words');
  await patch(doc.id, { title: 'Their words' });
  await page.waitForTimeout(1500);
  assert.equal(await title.inputValue(), 'My own words');
  release();
  held = null;
  await saved(doc.id, 'title', 'My own words');
  // Only looked at, not typed in: theirs shows once the field is left (code review).
  await title.focus();
  await patch(doc.id, { title: 'Renamed meanwhile' });
  await nav.getByRole('treeitem', { name: 'Renamed meanwhile', exact: true }).waitFor();
  assert.equal(await title.inputValue(), 'My own words');
  await title.blur();
  await eventually(async () => assert.equal(await title.inputValue(), 'Renamed meanwhile'));
  // The document replaced from outside: the field typed in stays (code review).
  await title.focus();
  await title.evaluate((el) => (el.dataset.same = '1'));
  await patch(doc.id, { content: { format: 'plate', blocks: [para('b1', 'Now. The text of the plan.')] } });
  await page.waitForTimeout(1200);
  assert.equal(await title.getAttribute('data-same'), '1', 'the field was drawn anew');
  await page.getByText('Now. The text of the plan.').waitFor();
  // An icon taken away by somebody else takes no focus (code review).
  await page.getByText('Now. The text of the plan.').click();
  await patch(doc.id, { icon: '' });
  await page.getByRole('button', { name: 'Emoji' }).waitFor();
  assert.equal(await page.evaluate(() => document.activeElement?.hasAttribute('data-slate-editor')), true, 'the caret left the text');

  // ——— the server cannot be reached; then it refuses ———
  await context.route(`**/api/pages/${doc.id}`, (route) => (route.request().method() === 'PATCH' ? route.abort() : route.fallback()));
  await title.fill('Written offline');
  await page.getByRole('alert').getByText('Not saved. It is sent again as soon as the server can be reached.').waitFor();
  await shot(page, 'offline');
  // Kept while another page is open.
  await nav.getByRole('treeitem', { name: 'Other', exact: true }).click();
  await page.getByRole('heading', { level: 1, name: 'Other' }).waitFor();
  await nav.getByRole('treeitem', { name: 'Written offline', exact: true }).click();
  await page.getByRole('heading', { level: 1, name: 'Written offline' }).waitFor();
  await context.unroute(`**/api/pages/${doc.id}`);
  await saved(doc.id, 'title', 'Written offline');
  await page.getByRole('alert').getByText(/Not saved/).waitFor({ state: 'detached' });

  await context.route(`**/api/pages/${doc.id}`, (route) => {
    const sent = route.request().method() === 'PATCH' ? route.request().postDataJSON() : {};
    return sent.title === undefined ? route.fallback() : route.fulfill({ status: 400, contentType: 'application/json', body: '{"error":"this title is refused"}' });
  });
  await title.fill('Refused title');
  await description.fill('Sent together with it.');
  await page.getByRole('alert').getByText(/this title is refused/).waitFor();
  await saved(doc.id, 'description', 'Sent together with it.');
  assert.equal(await title.inputValue(), 'Refused title', 'the words stay');
  await context.unroute(`**/api/pages/${doc.id}`);
  await title.fill('Taken title');
  await saved(doc.id, 'title', 'Taken title');
  await page.getByRole('alert').getByText(/Not saved/).waitFor({ state: 'detached' });

  // ——— a database ———
  await go(page, db.id, 'Projects');
  await path.getByText('Projects', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Cover', exact: true }).click();
  await page.getByRole('button', { name: 'Gradient 4', exact: true }).click();
  await saved(db.id, 'cover', (v) => v.startsWith('gradient:'));
  await page.keyboard.press('Escape');
  await title.fill('Projects 2027');
  await nav.getByRole('treeitem', { name: 'Projects 2027' }).waitFor();
  await saved(db.id, 'title', 'Projects 2027');
  await title.press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('role')), 'tab', 'Enter goes on to the views');
  await shot(page, 'database');

  // ——— a row: beside its table, then on its own ———
  // A database inside another, renamed while the server is away: said, and
  // sent again (code review: it was handed to a table nobody had open).
  const inner = await make({ title: 'Inner', type: 'collection', parentId: db.id });
  await go(page, inner.id, 'Inner');
  await context.route(`**/api/pages/${inner.id}`, (route) => (route.request().method() === 'PATCH' ? route.abort() : route.fallback()));
  await title.fill('Inner two');
  await page.getByRole('alert').getByText(/It is sent again/).waitFor();
  await context.unroute(`**/api/pages/${inner.id}`);
  await saved(inner.id, 'title', 'Inner two');
  await page.goto(`${base}/p/${db.id}?peek=${row.id}`);
  const beside = page.getByRole('heading', { level: 2 }).getByRole('textbox', { name: 'Title', exact: true });
  await beside.fill('Apollo 11');
  await page.getByRole('main').first().getByText('Apollo 11', { exact: true }).waitFor();
  await saved(row.id, 'title', 'Apollo 11');
  await shot(page, 'peek');
  await go(page, row.id, 'Apollo 11');
  await path.getByRole('link', { name: 'Projects 2027' }).waitFor();
  await title.fill('Apollo 12');
  await saved(row.id, 'title', 'Apollo 12');
  await path.getByText('Apollo 12', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Emoji' }).click();
  await page.getByRole('searchbox', { name: 'Search' }).fill('rocket');
  await page.getByRole('button', { name: 'rocket', exact: true }).click();
  await saved(row.id, 'icon', '🚀');

  // ——— a reader ———
  await patch(doc.id, { title: LONG, cover: (await stored(db.id)).cover, icon: '🚀' });
  const rea = { name: 'Rea Der', email: 'rea@example.test', password: 'next-editor-test-2' };
  const made = await api.post(`${base}/api/users`, { data: { ...rea, workspaces: [{ id: ws.id, role: 'viewer' }] } });
  assert(made.ok(), `a reader: HTTP ${made.status()}`);
  const theirs = await browser.newContext(desktop);
  const reader = await signIn(theirs, base, rea);
  watch(reader);
  await go(reader, doc.id, LONG);
  await reader.getByText('#launch').waitFor();
  await reader.getByText('Sent together with it.').waitFor();
  for (const name of ['Emoji', 'Cover', 'Change cover', 'Change icon', 'Remove']) assert.equal(await reader.getByRole('button', { name, exact: true }).count(), 0, `a reader has no ${name}`);
  assert.equal(await reader.getByRole('textbox', { name: 'Title', exact: true }).count(), 0);
  assert.equal(await reader.getByRole('combobox', { name: 'Add a tag' }).count(), 0);
  await shot(reader, 'reader');
  await theirs.close();

  // ——— a phone ———
  for (const [name, id, is] of [['phone', doc.id, LONG], ['phone-database', db.id, 'Projects 2027']]) {
    const c = await browser.newContext({ ...phone, colorScheme: 'dark' });
    const p = await signIn(c, base, owner);
    watch(p);
    await go(p, id, is);
    await p.getByRole('button', { name: 'Change cover' }).waitFor();
    const wide = await p.evaluate(() => document.documentElement.scrollWidth);
    assert(wide <= 390, `${name}: nothing sticks out sideways (${wide})`);
    for (const b of ['Change cover', 'Description']) {
      const box = p.getByRole('button', { name: b, exact: true });
      if (await box.count()) assert((await box.boundingBox()).height >= 44, `${b} can be hit with a finger`);
    }
    await shot(p, name);
    await c.close();
  }

  // ——— a phone in German: the hint of the tag field is longer (#1706) ———
  {
    const c = await browser.newContext({ ...phone, locale: 'de-DE' });
    assert((await c.request.post(`${base}/api/login`, { data: { email: owner.email, password: owner.password } })).ok());
    const p = await c.newPage();
    watch(p);
    const ws = (await (await c.request.get(`${base}/api/workspaces`)).json())[0];
    const made = await (await c.request.post(`${base}/api/pages`, { data: { workspaceId: ws.id, title: 'Neu' } })).json();
    await p.goto(`${base}/p/${made.id}`);
    const field = p.getByPlaceholder('+ Tag hinzufügen');
    await field.waitFor();
    // A placeholder that is cut off does not show in scrollWidth.
    const [room, needs] = await field.evaluate((el) => {
      const css = getComputedStyle(el);
      const pen = document.createElement('canvas').getContext('2d');
      pen.font = css.font;
      // The box less its padding and border (clientWidth has no padding here).
      const around = [css.paddingLeft, css.paddingRight, css.borderLeftWidth, css.borderRightWidth].reduce((sum, v) => sum + parseFloat(v), 0);
      return [el.getBoundingClientRect().width - around, pen.measureText(el.placeholder).width];
    });
    assert(room >= needs - 0.5, `the hint fits: ${room} px for ${needs}`);
    await shot(p, 'phone-german');
    await field.fill('ein sehr langer Name für einen Tag, der nirgends in eine Zeile passt');
    assert((await p.evaluate(() => document.documentElement.scrollWidth)) <= 390, 'a long tag stays on the page');
    await c.close();
  }

  // ——— its own part does not arrive: read and written all the same ———
  const without = await browser.newContext(desktop);
  await without.route(/\/assets\/HeadParts-[^/]*\.js$/, (route) => route.abort());
  const bare = await signIn(without, base, owner);
  watch(bare);
  await go(bare, doc.id, LONG);
  await bare.getByText('#launch').waitFor();
  await bare.getByRole('textbox', { name: 'Title', exact: true }).fill('Still written');
  await saved(doc.id, 'title', 'Still written');
  await without.close();

  assert.deepEqual(errors, [], 'nothing was thrown');
  console.log('ok — next page head: document, database, row, reader, phone, offline and refused');
});
