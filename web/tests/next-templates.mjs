// The workspace's templates in the new frontend (spec 037, slice 6; T027 to
// T030).
//
//   - Save as template in a page's sidebar menu, for a document and a
//     database: a copy is the template, the page itself stays as it was;
//   - a section in the sidebar, whose rows make a page from the template and
//     open it; its menu edits the template, makes it a page again, trashes it;
//   - trashed, from the menu or its own page: said, with Undo; also in the
//     trash, from where it comes back;
//   - the gallery, from the + and with T: found by name, description and tag,
//     by keyboard, with what is in it; nothing is made from a template that
//     somebody else trashed meanwhile, and that is said;
//   - a database of more rows than are shown asks for no more than those;
//   - a reader opens a template to read it and is offered nothing else;
//   - on a phone, in two steps, each target 44 px; a gallery that does not
//     load says so.
//
//   node next-templates.mjs   (needs web-next/dist: cd web-next && npm run build)
//   SHOTS=<folder>            keeps a picture of each screen

import assert from 'node:assert/strict';
import { AxeBuilder } from '@axe-core/playwright';
import { withNextFixture, signIn } from './fixture.mjs';

const para = (id, text) => ({ type: 'p', id, children: [{ text }] });
const desktop = { viewport: { width: 1280, height: 800 } };
const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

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
  /** Somebody at a screen of their own. */
  const at = async (who, screen) => {
    const context = await browser.newContext(screen);
    context.setDefaultTimeout(10_000);
    const page = await signIn(context, base, who);
    page.on('pageerror', (e) => errors.push(e.message));
    return { context, page };
  };
  const shot = async (page, name) => {
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
    // Base UI's focus guards catch Tab and hand it on; nobody rests on one.
    const { violations } = await new AxeBuilder({ page }).exclude('[data-base-ui-focus-guard]').analyze();
    const bad = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`);
    assert.deepEqual(bad, [], `axe on ${name}`);
  };
  const go = async (p, id, name) => {
    await p.goto(`${base}/p/${id}`);
    await p.getByRole('heading', { level: 1, name, exact: true }).waitFor();
  };
  const idOf = (p) => new URL(p.url()).pathname.split('/').pop();
  const tree = (p, name) => p.getByRole('tree', { name, exact: true });
  const item = (p, name, where = 'Templates') => tree(p, where).getByRole('treeitem', { name, exact: true });
  const menuOf = async (p, name, where) => {
    await item(p, name, where).focus();
    await p.keyboard.press('Shift+F10');
    await p.getByRole('menuitem').first().waitFor();
  };
  const pick = (p, name) => p.getByRole('menuitem', { name, exact: true }).click();
  const names = (p) => p.getByRole('menuitem').evaluateAll((els) => els.map((el) => el.textContent.trim()));
  const focused = (what, why) => eventually(async () => assert(await what.evaluate((el) => el === document.activeElement), `the focus: ${why}`));
  const gallery = (p) => p.getByRole('dialog', { name: 'Templates' });
  const cards = (p) => gallery(p).getByRole('list', { name: 'Templates' }).getByRole('button');
  const shows = (p, want, why) => eventually(async () => assert.deepEqual(await cards(p).evaluateAll((els) => els.map((el) => el.querySelector('.font-button').textContent)), want, why));
  const on = (p, name) => gallery(p).getByRole('heading', { level: 2, name, exact: true });

  const { context, page } = await at(owner, desktop);
  const api = context.request;
  const ok = async (r, what) => {
    assert(r.ok(), `${what}: HTTP ${r.status()} ${await r.text()}`);
    return r.json();
  };
  const ws = (await ok(await api.get(`${base}/api/workspaces`), 'workspaces'))[0];
  const make = async (data) => ok(await api.post(`${base}/api/pages`, { data: { workspaceId: ws.id, ...data } }), `make ${data.title}`);
  const patch = async (id, data) => ok(await api.patch(`${base}/api/pages/${id}`, { data }), 'write');
  const stored = async (id) => (await api.get(`${base}/api/pages/${id}`)).json();
  const templates = async () => ok(await api.get(`${base}/api/templates`), 'the templates');
  const doc = async (title, extra = {}) => {
    const p = await make({ title, ...extra });
    await patch(p.id, { content: { format: 'plate', blocks: [para('b1', `The text of ${title}.`)] } });
    return p;
  };
  /** A page that is a template already. */
  const template = async (title, head = {}) => {
    const p = await doc(title);
    await patch(p.id, { isTemplate: true, ...head });
    return p;
  };

  const rea = { name: 'Rea Der', email: 'rea@example.test', password: 'next-editor-test-2' };
  await ok(await api.post(`${base}/api/users`, { data: { ...rea, workspaces: [{ id: ws.id, role: 'viewer' }] } }), 'a reader');

  /** The spec's independent test: saved, used, edited; the three stand apart. */
  async function savedAndUsed() {
    const plan = await doc('Plan');
    await go(page, plan.id, 'Plan');
    assert.equal(await tree(page, 'Templates').count(), 0, 'no section without a template');

    await menuOf(page, 'Plan', 'Documents');
    await pick(page, 'Save as template');
    await page.getByRole('status').getByText('Saved as template').waitFor();
    const [saved] = await templates();
    assert.notEqual(saved.id, plan.id, 'the copy is the template');
    assert.equal((await stored(plan.id)).isTemplate, false, 'the page stays a page');
    assert.equal(idOf(page), plan.id, 'and stays on screen');
    await item(page, saved.title).waitFor();
    await patch(saved.id, { title: 'Brief' });
    await item(page, 'Brief').waitFor();
    await shot(page, 'sidebar');

    // ——— its row makes a page from it, by keyboard ———
    assert.equal(await item(page, 'Brief').getAttribute('aria-description'), 'New page from this template');
    await item(page, 'Brief').focus();
    await page.keyboard.press('Enter');
    await page.getByRole('heading', { level: 1, name: 'Brief', exact: true }).waitFor();
    await page.getByText('The text of Plan.').waitFor();
    const made = idOf(page);
    assert(made !== saved.id && made !== plan.id, 'a page of its own');
    assert.equal((await stored(made)).isTemplate, false, 'which is no template');
    await item(page, 'Brief', 'Documents').waitFor();

    // ——— edited: the page made from it stays ———
    await menuOf(page, 'Brief');
    assert.deepEqual(await names(page), ['Edit the template itself', 'Remove template flag', 'Move to trash']);
    await shot(page, 'menu');
    await pick(page, 'Edit the template itself');
    await eventually(async () => assert.equal(idOf(page), saved.id, 'the template itself is open'));
    await page.getByText('The text of Plan.').click();
    await page.keyboard.press('End');
    await page.keyboard.type(' And more.');
    await eventually(async () => assert.match(JSON.stringify((await stored(saved.id)).content), /And more/));
    assert.doesNotMatch(JSON.stringify((await stored(made)).content), /And more/, 'the page made before is its own');
    assert.doesNotMatch(JSON.stringify((await stored(plan.id)).content), /And more/, 'and so is the first');

    // ——— trashed from its own page: away from it, and Undo is still there ———
    await page.getByRole('button', { name: 'More actions', exact: true }).click();
    await pick(page, 'Move to trash');
    await page.getByRole('status').getByText('“Brief” is in the trash.').waitFor();
    await eventually(async () => assert.notEqual(idOf(page), saved.id, 'the page gave way'));
    await eventually(async () => assert.equal(await tree(page, 'Templates').count(), 0, 'and the section is gone'));
    await shot(page, 'undo');
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await item(page, 'Brief').waitFor();
    await page.getByText('is in the trash.').waitFor({ state: 'hidden' });
    assert.equal((await stored(saved.id)).isTemplate, true, 'it is a template again');

    // ——— from its menu, and back from the trash itself ———
    await menuOf(page, 'Brief');
    await pick(page, 'Move to trash');
    await page.getByRole('status').getByText('“Brief” is in the trash.').waitFor();
    await page.getByRole('button', { name: 'Trash', exact: true }).click();
    await page.getByRole('button', { name: /^Restore/ }).first().click();
    await eventually(async () => assert.equal((await stored(saved.id)).trashed, false, 'restored'));
    await page.keyboard.press('Escape');
    await item(page, 'Brief').waitFor();

    // ——— with a page under it on the screen, which is in no list: away ———
    const under = await doc('Under the brief', { parentId: saved.id });
    await go(page, under.id, 'Under the brief');
    await menuOf(page, 'Brief');
    await pick(page, 'Move to trash');
    await eventually(async () => assert.notEqual(idOf(page), under.id, 'the page under it gave way'));
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await item(page, 'Brief').waitFor();

    // ——— an ordinary page again ———
    await menuOf(page, 'Brief');
    await pick(page, 'Remove template flag');
    await eventually(async () => assert.equal(await tree(page, 'Templates').count(), 0, 'the last one: no section'));
    await eventually(async () => assert.equal(await item(page, 'Brief', 'Documents').count(), 2, 'both are pages'));
  }

  async function theGallery() {
    const retro = await template('Retro', { description: 'What went well', tags: ['team'] });
    const gone = await template('Agenda', { tags: ['team', 'weekly'] });
    const own = await template('Budget', { description: 'Money for a quarter' });
    const base0 = await doc('Start');
    await go(page, base0.id, 'Start');
    await item(page, 'Agenda').waitFor();

    // ——— T opens it, but is a letter where something is typed ———
    await page.getByText('The text of Start.').click();
    await page.keyboard.press('End');
    await page.keyboard.type('t');
    await page.getByText('The text of Start.t').waitFor();
    assert.equal(await gallery(page).count(), 0, 'typed, not opened');
    const from = page.getByRole('button', { name: 'New page', exact: true });
    await from.focus();
    await page.keyboard.press('t');
    await gallery(page).waitFor();
    const search = gallery(page).getByRole('textbox', { name: 'Search templates…' });
    await focused(search, 'on the search');
    await shows(page, ['Agenda', 'Budget', 'Retro'], 'by name');
    await gallery(page).getByText('The text of Agenda.').waitFor();
    await gallery(page).getByText('3 templates').waitFor();
    await shot(page, 'gallery');

    // ——— found by its name, its description, a tag ———
    await page.keyboard.type('budg');
    await shows(page, ['Budget'], 'its name');
    await gallery(page).getByText('The text of Budget.').waitFor();
    await search.fill('went WELL');
    await shows(page, ['Retro'], 'its description');
    await search.fill('#week');
    await shows(page, ['Agenda'], 'a tag');
    await search.fill('nothing at all');
    await gallery(page).getByText('No template matches').waitFor();
    assert.equal(await gallery(page).getByRole('button', { name: 'Use template' }).count(), 0, 'nothing to use');
    assert.equal(await gallery(page).getByText('Save any page as a template').count(), 0, 'there are templates, so not how to make the first');
    await search.fill('');
    await gallery(page).getByRole('tab', { name: 'team', exact: true }).click();
    await shows(page, ['Agenda', 'Retro'], 'one category');

    // ——— the arrow keys show the next one; Escape goes back ———
    await cards(page).first().focus();
    await page.keyboard.press('ArrowDown');
    await on(page, 'Retro').waitFor();
    await gallery(page).getByText('The text of Retro.').waitFor();
    // T and Ctrl+K leave it be: neither opens anything over it, and it still
    // knows where it was opened from.
    await page.keyboard.press('t');
    await page.keyboard.press('Control+k');
    await page.waitForTimeout(300);
    assert.equal(await page.getByRole('dialog').count(), 1, 'nothing over it');
    await page.keyboard.press('Escape');
    await gallery(page).waitFor({ state: 'hidden' });
    await focused(from, 'where it was opened from');

    // ——— trashed by somebody else while it stands there: said by itself; and
    //     in a tab that does not hear of it, once it is used ———
    const isGone = 'The template “Agenda” is no longer there. Somebody may have moved it to the trash.';
    const { context: deafContext, page: deaf } = await at(owner, desktop);
    let asked = 0;
    const counted = (route) => (asked++, route.fallback());
    await deafContext.route('**/duplicate?fromTemplate=1', counted);
    await deafContext.route('**/api/events**', (route) => route.abort());
    await go(deaf, base0.id, 'Start');
    for (const p of [deaf, page]) {
      await p.getByRole('button', { name: 'New page from a template', exact: true }).click();
      await on(p, 'Agenda').waitFor();
    }
    await api.delete(`${base}/api/pages/${gone.id}`);
    await gallery(page).getByText(isGone).waitFor();
    await shows(page, ['Budget', 'Retro'], 'and it is out of the list');
    await shot(page, 'gone');
    await shows(deaf, ['Agenda', 'Budget', 'Retro'], 'not heard of here');
    await gallery(deaf).getByRole('button', { name: 'Use template' }).click();
    await gallery(deaf).getByText(isGone).waitFor();
    await shows(deaf, ['Budget', 'Retro'], 'now it is');
    assert.equal(asked, 0, 'nothing was copied');
    await deafContext.close();

    // ——— deleted here: the gallery stays, and so does Undo ———
    await cards(page).filter({ hasText: 'Budget' }).click();
    await on(page, 'Budget').waitFor();
    await gallery(page).getByRole('button', { name: 'Delete', exact: true }).click();
    await gallery(page).getByText('“Budget” is in the trash.').waitFor();
    await shows(page, ['Retro'], 'gone');
    assert.equal(await gallery(page).getByRole('button', { name: 'Delete', exact: true }).count(), 0, 'no other one under the same button');
    assert.equal(await gallery(page).getByText('is no longer there').count(), 0, 'not as if somebody else did');
    await gallery(page).getByRole('button', { name: 'Undo', exact: true }).click();
    await shows(page, ['Budget', 'Retro'], 'and back');
    await on(page, 'Budget').waitFor();

    // ——— a text that did not load is asked for again ———
    await api.patch(`${base}/api/pages/${retro.id}`, { data: { description: 'Another day' } });
    await gallery(page).getByText('Another day').waitFor();
    await context.route(`**/api/export/${retro.id}**`, (route) => route.abort());
    await cards(page).filter({ hasText: 'Retro' }).click();
    await gallery(page).getByText('No preview available.').waitFor();
    await context.unroute(`**/api/export/${retro.id}**`);
    await cards(page).filter({ hasText: 'Budget' }).click();
    await cards(page).filter({ hasText: 'Retro' }).click();
    await gallery(page).getByText('The text of Retro.').waitFor();

    // ——— used: a page that opens; a second press makes no second one ———
    await cards(page).filter({ hasText: 'Budget' }).click();
    await on(page, 'Budget').waitFor();
    await context.route('**/duplicate?fromTemplate=1', counted);
    await gallery(page).getByRole('button', { name: 'Use template' }).dblclick();
    await gallery(page).waitFor({ state: 'hidden' });
    await page.getByRole('heading', { level: 1, name: 'Budget', exact: true }).waitFor();
    assert.notEqual(idOf(page), own.id, 'a copy of it');
    assert.equal(asked, 1, 'one page');
    // So in the sidebar, where a row is easily pressed twice.
    await context.route('**/api/templates', async (route) => {
      await new Promise((r) => setTimeout(r, 300));
      await route.fallback();
    });
    const before = idOf(page);
    await item(page, 'Retro').dblclick();
    await page.getByRole('heading', { level: 1, name: 'Retro', exact: true }).waitFor();
    assert.notEqual(idOf(page), before);
    await page.waitForTimeout(600);
    assert.equal(asked, 2, 'one more');
    await context.unroute('**/api/templates');
    await context.unroute('**/duplicate?fromTemplate=1');

    // ——— the last ones away: what to do about it ———
    await item(page, 'Retro').waitFor();
    await page.getByRole('button', { name: 'New page from a template', exact: true }).click();
    for (const left of [['Retro'], []]) {
      await cards(page).first().click();
      await gallery(page).getByRole('button', { name: 'Remove template flag' }).click();
      if (left.length) await shows(page, left, 'one less');
    }
    await gallery(page).getByText('No templates yet.').waitFor();
    await gallery(page).getByText('Save any page as a template from its ⋯ menu. The page itself stays untouched.').waitFor();
    await page.keyboard.press('Escape');
  }

  async function aDatabase() {
    const db = await make({ title: 'Projects', type: 'collection' });
    for (let i = 0; i < 60; i++) await make({ title: `Row ${i}`, parentId: db.id });
    await go(page, db.id, 'Projects');
    await menuOf(page, 'Projects', 'Collections');
    await pick(page, 'Save as template');
    await page.getByRole('status').getByText('Saved as template').waitFor();
    const [saved] = await templates();
    assert.equal(saved.type, 'collection');
    const asked = [];
    page.on('request', (r) => r.url().includes('/api/export/') && asked.push(new URL(r.url()).search));
    await page.getByRole('button', { name: 'New page from a template', exact: true }).click();
    await gallery(page).getByText('Only the first 50 rows are shown here.').waitFor();
    const text = await gallery(page).locator('pre').textContent();
    assert.equal(text.match(/^\| Row \d+ /gm).length, 50, 'fifty rows');
    await gallery(page).getByText('Collection', { exact: true }).waitFor();
    assert.deepEqual(asked, ['?rows=51'], 'and no more were asked for than that takes');
    await shot(page, 'database');
    await gallery(page).getByRole('button', { name: 'Use template' }).click();
    await gallery(page).waitFor({ state: 'hidden' });
    await eventually(async () => assert(![db.id, saved.id].includes(idOf(page)), 'a database of its own'));
    await page.getByRole('main').getByText('Row 0', { exact: true }).first().waitFor();

    // ——— the template opened by its address: a database one can edit ———
    await menuOf(page, saved.title);
    await pick(page, 'Edit the template itself');
    await eventually(async () => assert.equal(idOf(page), saved.id));
    await page.getByRole('main').getByText('Row 0', { exact: true }).first().waitFor();
    await api.delete(`${base}/api/pages/${saved.id}`);
  }

  async function aReader() {
    const read = await template('Read me');
    const page0 = await doc('Read by all');
    const { context: c, page: p } = await at(rea, desktop);
    // A page of this workspace: a person has one of their own too.
    await go(p, page0.id, 'Read by all');
    await item(p, 'Read me').waitFor();
    await item(p, 'Read me').hover();
    assert.equal(await p.getByRole('button', { name: 'New page from a template' }).count(), 0, 'no gallery');
    assert.equal(await p.getByRole('button', { name: /“Read me”/ }).count(), 0, 'no + and no menu on its row');
    assert.equal(await item(p, 'Read me').getAttribute('aria-description'), null, 'not said to make a page');
    await item(p, 'Read me').focus();
    await p.keyboard.press('t');
    await p.keyboard.press('Enter');
    await p.getByText('The text of Read me.').waitFor();
    assert.equal(idOf(p), read.id, 'it opens to be read');
    assert.equal(await gallery(p).count(), 0, 'T opens nothing');
    await c.close();
    await api.delete(`${base}/api/pages/${read.id}`);
  }

  async function aPhone() {
    const pocket = await template('Pocket', { description: 'For on the way', tags: ['short'] });
    const start = await doc('Phone start');
    const { context: c, page: p } = await at(owner, phone);
    await go(p, start.id, 'Phone start');
    await p.getByRole('button', { name: 'Open sidebar' }).tap();
    await p.getByRole('button', { name: 'New page from a template', exact: true }).tap();
    await cards(p).first().waitFor();
    assert.equal(await p.getByRole('treeitem').count(), 0, 'the drawer is closed');
    assert(!(await gallery(p).getByRole('textbox').evaluate((el) => el === document.activeElement)), 'no keyboard over the list');
    await shot(p, 'phone-list');
    const big = async (where) => {
      for (const b of await gallery(p).locator('button:visible, [role=tab]:visible, input:visible').all()) {
        const box = await b.boundingBox();
        assert(box.height >= 44 && box.width >= 44, `${where}: ${await b.evaluate((el) => el.getAttribute('aria-label') ?? el.textContent)} is ${box.width}×${box.height}`);
      }
    };
    await big('the list');
    await cards(p).first().tap();
    await gallery(p).getByText('The text of Pocket.').waitFor();
    await shot(p, 'phone-template');
    await big('a template');
    const LONG = 'A template whose name is a whole sentence, long enough to take more than one line';
    await patch(pocket.id, { title: LONG });
    await on(p, LONG).waitFor();
    await big('a template with a long title');
    await patch(pocket.id, { title: 'Pocket' });
    await on(p, 'Pocket').waitFor();
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing sideways');
    await gallery(p).getByRole('button', { name: 'Back to the templates' }).tap();
    await cards(p).first().tap();

    // ——— deleted: back at the list, with Undo ———
    await gallery(p).getByRole('button', { name: 'Delete', exact: true }).tap();
    await gallery(p).getByText('“Pocket” is in the trash.').waitFor();
    await gallery(p).getByRole('button', { name: 'Undo', exact: true }).tap();
    await cards(p).first().tap();
    await gallery(p).getByRole('button', { name: 'Use template' }).tap();
    await p.getByRole('heading', { level: 1, name: 'Pocket', exact: true }).waitFor();
    assert.notEqual(idOf(p), pocket.id);
    await c.close();
  }

  async function withoutTheGallery() {
    const { context: c, page: p } = await at(owner, desktop);
    await c.route(/\/assets\/TemplateGallery-[^/]*\.js$/, (route) => route.abort());
    await p.goto(base);
    await p.getByRole('button', { name: 'New page from a template', exact: true }).click();
    await p.getByText('The templates could not be loaded. Reload the page and try again.').waitFor();
    await c.close();
  }

  // One after the other: each counts the workspace's templates.
  await savedAndUsed();
  await theGallery();
  await aDatabase();
  await aReader();
  await aPhone();
  await withoutTheGallery();

  assert.deepEqual(errors, [], 'nothing was thrown');
  console.log('ok — next templates: saved, used, edited, undone, the gallery, a database, a reader, a phone, not loaded');
});
