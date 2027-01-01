// A page's top bar and its ⋯ in the new frontend (spec 037, slice 3; T009 to
// T014), and the sidebar menu's way to another workspace.
//
//   - the menu of a document, a database and a row holds what belongs there,
//     by keyboard, and each item does it, there after a reload;
//   - favourite and private in the bar, on a phone in the menu;
//   - private: said on the page, gone for a colleague, and taken back with the
//     server's reason when it is refused;
//   - full width: the text takes the window, a database offers none;
//   - a reader gets nothing that changes the page;
//   - beside a table: the same menu, and the trash closes the side;
//   - to another workspace: asked first, nothing sent on Cancel, and only to
//     where this person may write;
//   - a menu that does not load says so, and the next press tries again.
//
//   node next-page-menu.mjs   (needs web-next/dist: cd web-next && npm run build)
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
  const bar = (p) => p.getByRole('button', { name: 'More actions', exact: true });
  const menu = (p) => p.getByRole('menu').or(p.getByRole('dialog')).last();
  const names = (p) => p.locator('[role=menuitem], [role=menuitemcheckbox]').evaluateAll((els) => els.map((el) => el.textContent.trim()));
  const offers = async (p, want, why) => {
    await menu(p).waitFor();
    await eventually(async () => assert.deepEqual(await names(p), want, why));
  };
  const closed = (p) => eventually(async () => assert.equal(await p.locator('[role=menuitem]').count(), 0, 'the menu is closed'));
  const pick = (p, name) => p.getByRole('menuitem', { name, exact: true }).or(p.getByRole('menuitemcheckbox', { name, exact: true })).click();
  const focused = (what, why) => eventually(async () => assert(await what.evaluate((el) => el === document.activeElement), `the focus: ${why}`));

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
  const saved = (id, read, want, why) => eventually(async () => assert.deepEqual(read(await stored(id)), want, why));
  const doc = async (title, extra = {}) => {
    const p = await make({ title, ...extra });
    await patch(p.id, { content: { format: 'plate', blocks: [para('b1', `The text of ${title}.`)] } });
    return p;
  };

  const plan = await doc('Plan');
  const spare = await doc('Spare');
  const db = await make({ title: 'Projects', type: 'collection' });
  const row = await doc('Apollo', { parentId: db.id });
  const rowTwo = await doc('Gemini', { parentId: db.id });
  const moving = await doc('Moving');
  const inside = await doc('Inside', { parentId: moving.id });
  const under = await doc('Under', { parentId: plan.id });
  const stays = await doc('Stays private');
  await patch(stays.id, { visibility: 'private' });
  const phoned = await doc('Phoned');
  const LONG = 'A title somebody wrote as a whole sentence, which takes more than one line';
  const long = await doc(LONG);
  const twice = await doc('Twice');
  const other = await make({ title: 'Other table', type: 'collection' });
  await ok(await api.put(`${base}/api/collections/${other.id}`, { data: { schema: [], views: [{ id: 'v', name: 'All', type: 'table', openIn: 'side_peek' }] } }), 'a view that opens rows beside it');
  const first = await doc('First', { parentId: other.id });
  const second = await doc('Second', { parentId: other.id });
  const lab = await ok(await api.post(`${base}/api/workspaces`, { data: { name: 'Lab' } }), 'a second workspace');
  const rea = { name: 'Rea Der', email: 'rea@example.test', password: 'next-editor-test-2' };
  const cole = { name: 'Cole League', email: 'cole@example.test', password: 'next-editor-test-3' };
  await ok(await api.post(`${base}/api/users`, { data: { ...rea, workspaces: [{ id: ws.id, role: 'viewer' }] } }), 'a reader');
  await ok(await api.post(`${base}/api/users`, { data: { ...cole, workspaces: [{ id: ws.id, role: 'editor' }, { id: lab.id, role: 'viewer' }] } }), 'a colleague');

  const nav = page.getByRole('navigation', { name: 'Sidebar' });
  const star = page.getByRole('button', { name: 'Favourite', exact: true });
  const lock = page.getByRole('button', { name: 'Private', exact: true });
  const title = page.getByRole('textbox', { name: 'Title', exact: true });
  const description = page.getByRole('textbox', { name: 'Description' });
  const isPrivate = page.getByText('Private: only its owner and this workspace’s admins can see it.');

  async function aDocument() {
    await go(page, plan.id, 'Plan');
    await page.getByText('The text of Plan.').waitFor();

    // ——— the menu, by keyboard ———
    await bar(page).focus();
    await page.keyboard.press('Enter');
    await offers(page, ['Add a description', 'To the comments', 'Version history', 'Full width', 'Move to trash'], 'a document');
    await shot(page, 'menu');
    await page.keyboard.press('Escape');
    await closed(page);
    await focused(bar(page), 'back on the ⋯');

    // ——— the description: its field has the focus; taken away again ———
    await bar(page).click();
    await offers(page, ['Add a description', 'To the comments', 'Version history', 'Full width', 'Move to trash'], 'a document');
    await pick(page, 'Add a description');
    await focused(description, 'the description is ready to type in');
    await page.keyboard.type('What we do.');
    await saved(plan.id, (p) => p.description, 'What we do.');
    await bar(page).click();
    await pick(page, 'Remove description');
    await description.waitFor({ state: 'detached' });
    await saved(plan.id, (p) => p.description ?? '', '');

    // ——— to the comments ———
    await bar(page).click();
    await pick(page, 'To the comments');
    await page.getByRole('complementary', { name: 'Comments' }).waitFor();
    await eventually(async () => assert(await page.evaluate(() => !!document.activeElement?.closest('aside')), 'the focus is in the comments'));
    await page.getByRole('button', { name: /^Comments/ }).first().click();

    // ——— the whole width, on this page and after a reload ———
    const text = page.getByText('The text of Plan.');
    // Beside the sidebar 1280 px leaves a page (940 px) nothing to grow into.
    await page.setViewportSize({ width: 1600, height: 800 });
    const narrow = (await title.boundingBox()).width;
    await bar(page).click();
    await pick(page, 'Full width');
    await saved(plan.id, (p) => p.props?._fullWidth, true);
    await eventually(async () => assert((await title.boundingBox()).width > narrow + 50, 'the page is wider'));
    await page.reload();
    await text.waitFor();
    assert((await title.boundingBox()).width > narrow + 50, 'and still is after a reload');
    await shot(page, 'full-width');
    await bar(page).click();
    await menu(page).waitFor();
    assert.equal(await page.getByRole('menuitemcheckbox', { name: 'Full width' }).getAttribute('aria-checked'), 'true');
    await pick(page, 'Full width');
    await saved(plan.id, (p) => p.props?._fullWidth, undefined, 'no value left behind');
    await eventually(async () => assert.equal(Math.round((await title.boundingBox()).width), Math.round(narrow)));
    // Changed by somebody else: this page follows.
    await patch(plan.id, { propsPatch: { _fullWidth: true } });
    await eventually(async () => assert((await title.boundingBox()).width > narrow + 50, 'it follows'));
    await patch(plan.id, { propsPatch: { _fullWidth: null } });
    await page.setViewportSize(desktop.viewport);

    // ——— favourite ———
    assert.equal(await star.getAttribute('aria-pressed'), 'false');
    await star.click();
    await eventually(async () => assert.equal(await star.getAttribute('aria-pressed'), 'true'));
    await nav.getByRole('tree', { name: 'Favourites' }).getByRole('treeitem', { name: 'Plan', exact: true }).waitFor();

    // ——— private: refused and taken back, then done ———
    await context.route(`**/api/pages/${plan.id}`, (route) => (route.request().method() === 'PATCH' ? route.fulfill({ status: 403, contentType: 'application/json', body: '{"error":"not for you"}' }) : route.fallback()));
    await lock.click();
    await page.getByRole('alert').getByText(/^Visibility not saved: not for you/).waitFor();
    assert.equal(await lock.getAttribute('aria-pressed'), 'false', 'refused: as it was');
    assert.equal(await isPrivate.count(), 0);
    await shot(page, 'refused');
    await context.unroute(`**/api/pages/${plan.id}`);
    await lock.click();
    await isPrivate.waitFor();
    assert.equal(await page.getByText(/Visibility not saved/).count(), 0, 'what went wrong is over');
    await saved(plan.id, (p) => p.visibility, 'private');
    await shot(page, 'private');
    await page.reload();
    await isPrivate.waitFor();
    assert.equal(await lock.getAttribute('aria-pressed'), 'true');
  }

  async function notForAColleague() {
    const { context: theirs, page: p } = await at(cole, desktop);
    const r = await theirs.request.get(`${base}/api/pages/${plan.id}`);
    assert(!r.ok(), 'a private page is out of a colleague’s reach');
    await go(p, spare.id, 'Spare');
    const spareRow = p.getByRole('treeitem', { name: 'Spare', exact: true });
    await spareRow.waitFor();
    // Somebody else's page is not theirs to make private (#1693): they would
    // be the first it is closed to. Their own is.
    await p.getByRole('button', { name: 'Favourite', exact: true }).waitFor();
    const lock = p.getByRole('button', { name: 'Private', exact: true });
    assert.equal(await lock.count(), 0, 'no Private on a colleague’s page');
    await p.setViewportSize(phone.viewport);
    await bar(p).click();
    await menu(p).waitFor();
    await eventually(async () => assert((await names(p)).some((n) => /favourite/i.test(n)), 'the bar’s buttons are in the menu'));
    assert.deepEqual((await names(p)).filter((n) => /private/i.test(n)), [], 'nor in the menu on a phone');
    await p.keyboard.press('Escape');
    await closed(p);
    await p.setViewportSize(desktop.viewport);
    const refused = await theirs.request.patch(`${base}/api/pages/${spare.id}`, { data: { visibility: 'private' } });
    assert.equal(refused.status(), 403, 'and the server refuses it');
    const own = await ok(await theirs.request.post(`${base}/api/pages`, { data: { workspaceId: ws.id, title: 'Cole’s own' } }), 'a page of their own');
    await go(p, own.id, 'Cole’s own');
    await lock.click();
    await eventually(async () => assert.equal((await (await theirs.request.get(`${base}/api/pages/${own.id}`)).json()).visibility, 'private', 'their own page'));
    // An admin has it on a member's page too, and the page stays open to them.
    await go(page, own.id, 'Cole’s own');
    await page.getByRole('button', { name: 'Private', exact: true, pressed: true }).waitFor();
    await go(p, spare.id, 'Spare');
    await spareRow.waitFor();
    assert.equal(await p.getByRole('treeitem', { name: 'Plan', exact: true }).count(), 0);
    // Who only reads in the other workspace is not offered it.
    await spareRow.click({ button: 'right' });
    await menu(p).waitFor();
    const theirsToo = (await (await theirs.request.get(`${base}/api/workspaces`)).json()).filter((w) => w.id !== ws.id);
    const canGo = theirsToo.filter((w) => w.role !== 'viewer').map((w) => w.name);
    assert(theirsToo.some((w) => w.name === 'Lab' && w.role === 'viewer') && canGo.length > 0, `their own workspace, and one to read: ${JSON.stringify(theirsToo.map((w) => [w.name, w.role]))}`);
    await p.getByRole('menuitem', { name: 'Move to workspace' }).click();
    await p.getByRole('menuitem', { name: canGo[0], exact: true }).waitFor();
    assert.deepEqual(await p.getByRole('menu').last().locator('[role=menuitem]').allTextContents().then((all) => all.filter((n) => /Lab/.test(n))), [], 'not to where they only read');
    await theirs.close();
  }

  async function inTheTrash() {
    await go(page, spare.id, 'Spare');
    await bar(page).click();
    await pick(page, 'Move to trash');
    await page.waitForURL(`${base}/`);
    await saved(spare.id, (p) => p.trashed, true);
  }

  async function aDatabase() {
    await go(page, db.id, 'Projects');
    await bar(page).click();
    await offers(page, ['Add a description', 'Move to trash'], 'a database: no comments, no width');
    await pick(page, 'Add a description');
    await focused(description, 'a database’s description');
    await lock.click();
    await saved(db.id, (p) => p.visibility, 'private');
    await isPrivate.waitFor();
    await shot(page, 'database');
    await lock.click();
    await saved(db.id, (p) => p.visibility, 'workspace');

    // ——— a row, beside its table: the trash closes the side ———
    await page.goto(`${base}/p/${db.id}?peek=${row.id}`);
    const side = page.getByRole('heading', { level: 2 }).getByRole('textbox', { name: 'Title', exact: true });
    await side.waitFor();
    await page.getByText('The text of Apollo.').waitFor();
    await shot(page, 'peek');
    await bar(page).last().click();
    await offers(page, ['Add a description', 'To the comments', 'Version history', 'Full width', 'Move to trash'], 'a row');
    await pick(page, 'Move to trash');
    await side.waitFor({ state: 'detached' });
    await saved(row.id, (p) => p.trashed, true);
    assert.equal(new URL(page.url()).pathname, `/p/${db.id}`, 'the table stays');

    // ——— a row on its own: back to its database ———
    await go(page, rowTwo.id, 'Gemini');
    await bar(page).click();
    await pick(page, 'Move to trash');
    await page.getByRole('heading', { level: 1, name: 'Projects' }).waitFor();
    await saved(rowTwo.id, (p) => p.trashed, true);
  }

  async function toAnotherWorkspace() {
    await go(page, moving.id, 'Moving');
    const item = nav.getByRole('treeitem', { name: 'Moving', exact: true });
    const dialog = page.getByRole('alertdialog').or(page.getByRole('dialog'));
    const ask = async (which) => {
      await which.focus();
      await page.keyboard.press('Shift+F10');
      await page.getByRole('menuitem', { name: 'Move to workspace' }).click();
      await page.getByRole('menuitem', { name: 'Lab' }).click();
      await dialog.waitFor();
    };
    let sent = 0;
    await page.route(`**/api/pages/${moving.id}`, (route) => {
      if (route.request().method() === 'PATCH') sent++;
      return route.fallback();
    });
    await ask(item);
    await dialog.getByText('Move “Moving” to “Lab”?').waitFor();
    await dialog.getByText(`Everyone in “Lab” can then see it, with the pages inside it. People who are only in “${ws.name}” no longer can.`).waitFor();
    await shot(page, 'question');
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    await focused(item, 'back on the row');
    assert.equal(sent, 0, 'asked, not moved');

    await ask(item);
    await dialog.getByRole('button', { name: 'Move', exact: true }).click();
    await page.getByText('Moved to “Lab”').waitFor();
    await saved(moving.id, (p) => [p.workspaceId, p.parentId || ''], [lab.id, ''], 'at the top of the other');
    await saved(inside.id, (p) => p.workspaceId, lab.id, 'with what is in it');
    // It was on screen: the sidebar goes along.
    await nav.getByRole('button', { name: /Lab/ }).first().waitFor();

    // From under another page: its path leaves that one behind, and its tags
    // take their colours where it is now.
    await patch(under.id, { tags: ['launch'] });
    await go(page, under.id, 'Under');
    const path = page.getByRole('navigation', { name: 'Path' });
    await path.getByRole('link', { name: 'Plan' }).waitFor();
    const row = nav.getByRole('treeitem', { name: 'Under', exact: true });
    await row.waitFor();
    const colours = page.waitForRequest((r) => r.url().includes(`/api/tag-colors?workspace=${lab.id}`));
    await ask(row);
    await dialog.getByRole('button', { name: 'Move', exact: true }).click();
    await path.getByRole('link', { name: 'Plan' }).waitFor({ state: 'detached' });
    await colours;

    // A private page is asked about in its own words.
    await go(page, stays.id, 'Stays private');
    await ask(nav.getByRole('treeitem', { name: 'Stays private', exact: true }));
    await dialog.getByText(/^It stays private: in “Lab”/).waitFor();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
  }

  async function aReader() {
    const { context: theirs, page: p } = await at(rea, desktop);
    await go(p, moving.id, 'Moving');
    await p.getByText('The text of Moving.').waitFor();
    assert.equal(await p.getByRole('button', { name: 'Private', exact: true }).count(), 0, 'a reader sets nothing');
    const own = p.getByRole('button', { name: 'Favourite', exact: true });
    await own.click();
    await eventually(async () => assert.equal(await own.getAttribute('aria-pressed'), 'true'));
    await bar(p).click();
    await offers(p, ['To the comments', 'Version history'], 'a reader’s menu');
    await shot(p, 'reader');
    await p.keyboard.press('Escape');
    await go(p, db.id, 'Projects');
    await own.waitFor();
    assert.equal(await bar(p).count(), 0, 'a reader of a database: nothing to offer, no ⋯');
    await theirs.close();
  }

  async function aPhone() {
    const { context: c, page: p } = await at(owner, { ...phone, colorScheme: 'dark' });
    // A long title gives way to the buttons, not they to it.
    await go(p, long.id, LONG);
    await p.getByText(`The text of ${LONG}.`).waitFor();
    for (const button of [p.getByRole('button', { name: 'Open sidebar' }), p.getByRole('button', { name: /^Comments/ }), bar(p)]) {
      const box = await button.boundingBox();
      assert(box.width >= 44 && box.height >= 44, `the bar can be used with a finger (${box.width}×${box.height})`);
    }
    await go(p, phoned.id, 'Phoned');
    await p.getByText('The text of Phoned.').waitFor();
    for (const name of ['Favourite', 'Private']) assert.equal(await p.getByRole('button', { name, exact: true }).count(), 0, `${name} is in the menu`);
    await bar(p).tap();
    await offers(p, ['Add a description', 'To the comments', 'Version history', 'Add to favourites', 'Make it private', 'Share to web (read-only link)', 'Full width', 'Move to trash'], 'on a phone');
    await p.getByRole('dialog').getByText('Phoned', { exact: true }).waitFor();
    await shot(p, 'phone-menu');
    await pick(p, 'Make it private');
    await p.getByText('Private: only its owner and this workspace’s admins can see it.').waitFor();
    await saved(phoned.id, (x) => x.visibility, 'private');
    await closed(p);
    await bar(p).tap();
    await pick(p, 'Make it visible to the workspace');
    await saved(phoned.id, (x) => x.visibility, 'workspace');
    await closed(p);
    await bar(p).tap();
    await pick(p, 'Add to favourites');
    await closed(p);
    await eventually(async () => {
      await bar(p).tap();
      await menu(p).waitFor();
      const is = await names(p);
      await p.keyboard.press('Escape');
      await closed(p);
      assert(is.includes('Remove from favourites'));
    });
    const wide = await p.evaluate(() => document.documentElement.scrollWidth);
    assert(wide <= 390, `nothing sticks out sideways (${wide})`);
    await shot(p, 'phone');
    await c.close();
  }

  // What the code review found, each as it went wrong.
  async function pressedTwice() {
    const { context: c, page: p } = await at(owner, desktop);
    await go(p, twice.id, 'Twice');
    await p.getByText('The text of Twice.').waitFor();
    const lockHere = p.getByRole('button', { name: 'Private', exact: true });
    const starHere = p.getByRole('button', { name: 'Favourite', exact: true });
    // Private pressed twice while nothing gets through: not private after it.
    let held = [];
    const hold = (route) => (['PATCH', 'POST', 'DELETE'].includes(route.request().method()) ? void held.push(route) : route.fallback());
    await c.route(`**/api/pages/${twice.id}`, hold);
    await lockHere.click();
    await p.getByText(/^Private:/).waitFor();
    await lockHere.click();
    await p.getByText(/^Private:/).waitFor({ state: 'detached' });
    for (let n = 0; n < 2; n++) {
      await eventually(async () => assert.equal(held.length, 1, 'one after the other'));
      const route = held.pop();
      await route.abort();
    }
    await p.getByRole('alert').getByText(/^Visibility not saved/).waitFor();
    await p.waitForTimeout(300);
    assert.equal(await lockHere.getAttribute('aria-pressed'), 'false', 'nothing was saved, so it is not private');
    assert.equal(await p.getByText(/^Private:/).count(), 0);
    await c.unroute(`**/api/pages/${twice.id}`);
    // The star: each press answers at once, and the second undoes the first.
    held = [];
    await c.route(`**/api/favorites/${twice.id}`, hold);
    await starHere.click();
    await eventually(async () => assert.equal(await starHere.getAttribute('aria-pressed'), 'true', 'before the server answered'));
    await starHere.click();
    await eventually(async () => assert.equal(await starHere.getAttribute('aria-pressed'), 'false'));
    const methods = [];
    for (let n = 0; n < 2; n++) {
      await eventually(async () => assert.equal(held.length, 1));
      const route = held.pop();
      methods.push(route.request().method());
      await route.continue();
    }
    assert.deepEqual(methods, ['POST', 'DELETE']);
    await eventually(async () => assert(!(await (await api.get(`${base}/api/favorites`)).json()).includes(twice.id)));
    // A public link outlives being private, and the page says so.
    await ok(await api.post(`${base}/api/pages/${twice.id}/share`, { data: {} }), 'a public link');
    await p.reload();
    await lockHere.click();
    await p.getByText('Private in this workspace, but shared to the web: anyone with the link can still read it.').waitFor();
    await c.close();
  }

  /** A row on its way to the trash, and another opened meanwhile. */
  async function anotherRowMeanwhile() {
    const { context: c, page: p } = await at(owner, desktop);
    await p.goto(`${base}/p/${other.id}?peek=${first.id}`);
    await p.getByText('The text of First.').waitFor();
    let held;
    await c.route(`**/api/pages/${first.id}`, (route) => (route.request().method() === 'DELETE' ? void (held = route) : route.fallback()));
    await bar(p).last().click();
    await pick(p, 'Move to trash');
    await eventually(async () => assert(held, 'on its way'));
    await p.getByRole('main').first().getByText('Second', { exact: true }).click();
    await p.getByText('The text of Second.').waitFor();
    assert.equal(new URL(p.url()).search, `?peek=${second.id}`, 'the second row stands beside the table');
    await held.continue();
    await saved(first.id, (x) => x.trashed, true);
    await p.waitForTimeout(500);
    assert.equal(await p.getByText('The text of Second.').count(), 1, 'the row opened since stays');
    await c.close();
  }

  /** Refused from a phone's drawer: the drawer makes way for the reason. */
  async function refusedOnAPhone() {
    const { context: c, page: p } = await at(owner, phone);
    await go(p, twice.id, 'Twice');
    await c.route(`**/api/pages/${phoned.id}`, (route) => (route.request().method() === 'PATCH' ? route.fulfill({ status: 400, contentType: 'application/json', body: '{"error":"this subtree stays here"}' }) : route.fallback()));
    await p.getByRole('button', { name: 'Open sidebar' }).tap();
    const row = p.getByRole('treeitem', { name: 'Phoned', exact: true }).last();
    await row.focus();
    await p.keyboard.press('Shift+F10');
    await p.getByRole('menuitem', { name: 'Move to workspace' }).tap();
    await p.getByRole('menuitem', { name: 'Lab' }).tap();
    await p.getByRole('button', { name: 'Move', exact: true }).tap();
    await p.getByRole('alert').getByText('this subtree stays here').waitFor();
    await eventually(async () => assert.equal(await p.getByRole('treeitem').count(), 0, 'the drawer is closed'));
    await c.close();
  }

  async function withoutTheMenu() {
    const { context: c, page: p } = await at(owner, desktop);
    await c.route(/\/assets\/menus-[^/]*\.js$/, (route) => route.abort());
    await go(p, phoned.id, 'Phoned');
    await bar(p).click();
    await p.getByText('The menu could not be loaded. Reload the page and try again.').waitFor();
    await c.close();
  }

  // Each on a screen and pages of its own, side by side; the one desktop
  // window goes from one to the next.
  await Promise.all([aReader(), aPhone(), withoutTheMenu(), aDocument()]);
  await Promise.all([pressedTwice(), anotherRowMeanwhile(), notForAColleague()]);
  await refusedOnAPhone();
  await inTheTrash();
  await aDatabase();
  await toAnotherWorkspace();

  assert.deepEqual(errors, [], 'nothing was thrown');
  console.log('ok — next page menu: document, database, row, reader, phone, another workspace, refused and not loaded');
});
