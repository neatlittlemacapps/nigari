// Sharing a page to the web in the new frontend (spec 037, slice 5; T022 to
// T026; the rules of wiki/sharing.md).
//
//   - looking at how a page is shared shares nothing (#68);
//   - a link with an expiry and a password, opened signed out on a phone, with
//     every block of the page on it, one struck in the new editor too (#1702);
//   - the page is marked in its top bar and in the sidebar;
//   - a live link is replaced only after a question, also one that somebody
//     else made while the panel was open;
//   - stopped, the link is dead and the marks are gone;
//   - a reader sees how it is shared and is offered nothing;
//   - from a row's menu, and from a row open beside its table;
//   - on a phone a sheet, every button under a finger;
//   - a browser that cannot copy, and a server that says no.
//
//   node next-share.mjs       (needs web-next/dist: cd web-next && npm run build)
//   SHOTS=<folder>            keeps a picture of each screen

import assert from 'node:assert/strict';
import { AxeBuilder } from '@axe-core/playwright';
import { withNextFixture, signIn } from './fixture.mjs';

const para = (id, text, more = {}) => ({ type: 'p', id, ...more, children: [{ text }] });
const desktop = { viewport: { width: 1280, height: 800 } };
const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

let oldId;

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

await withNextFixture(
  async ({ browser, base, owner }) => {
    const errors = [];
    const at = async (who, screen) => {
      const context = await browser.newContext(screen);
      context.setDefaultTimeout(10_000);
      const page = await signIn(context, base, who);
      page.on('pageerror', (e) => errors.push(e.message));
      return { context, page };
    };
    const shot = async (page, name) => {
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
      const { violations } = await new AxeBuilder({ page }).exclude('[data-base-ui-focus-guard]').analyze();
      const bad = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`);
      assert.deepEqual(bad, [], `axe on ${name}`);
    };

    const { context, page } = await at(owner, desktop);
    const api = context.request;
    const ok = async (r, what) => {
      assert(r.ok(), `${what}: HTTP ${r.status()} ${await r.text()}`);
      return r.json();
    };
    const ws = (await ok(await api.get(`${base}/api/workspaces`), 'workspaces'))[0];
    const make = async (data) => ok(await api.post(`${base}/api/pages`, { data: { workspaceId: ws.id, ...data } }), `make ${data.title}`);
    const write = async (id, blocks) => ok(await api.patch(`${base}/api/pages/${id}`, { data: { content: { format: 'plate', blocks } } }), 'write');
    const stored = async (id) => ok(await api.get(`${base}/api/pages/${id}`), 'page');
    const isShared = async (id) => !!(await stored(id)).shared;
    const share = async (id) => new URL((await ok(await api.post(`${base}/api/pages/${id}/share`, { data: {} }), 'share')).url, base).href;
    /** What a visitor without an account gets. */
    const opens = async (url) => (await fetch(url)).status;

    const plan = await make({ title: 'Plan' });
    await write(plan.id, [
      para('a', 'Before the columns'),
      { type: 'column_group', id: 'g', count: 2, widths: '', children: [{ type: 'column', children: [para('l1', 'Left one'), para('l2', 'Left two')] }, { type: 'column', children: [para('r1', 'Right one')] }] },
      para('n1', 'Step one', { indent: 1, listStyleType: 'decimal' }),
      para('b', 'Between the steps', { indent: 1, listStyleType: 'disc' }),
      para('n2', 'Step two', { indent: 1, listStyleType: 'decimal', listStart: 2 }),
    ]);
    const ready = await make({ title: 'Ready' });
    const phoned = await make({ title: 'Phoned' });
    const tasks = await make({ title: 'Tasks', type: 'collection' });
    await ok(await api.put(`${base}/api/collections/${tasks.id}`, { data: { schema: [], views: [{ id: 'v', name: 'All', type: 'table', openIn: 'side_peek' }] } }), 'a view');
    const row = await make({ title: 'Apollo', parentId: tasks.id });
    const rea = { name: 'Rea Der', email: 'rea@example.test', password: 'next-editor-test-2' };
    await ok(await api.post(`${base}/api/users`, { data: { ...rea, workspaces: [{ id: ws.id, role: 'viewer' }] } }), 'a reader');

    const go = async (p, id, name) => {
      await p.goto(`${base}/p/${id}`);
      await p.getByRole('heading', { level: 1, name, exact: true }).waitFor();
    };
    const SHARE = 'Share to web (read-only link)';
    const globe = (p, name = SHARE) => p.getByRole('button', { name, exact: true }).last();
    const panel = (p) => p.getByRole('dialog', { name: 'Share to web', exact: true });
    const button = (p, name) => panel(p).getByRole('button', { name, exact: true });
    const address = (p) => panel(p).getByRole('textbox', { name: 'Public link' });
    const secret = (p) => panel(p).getByLabel('Password (optional)', { exact: true });
    const expires = async (p, text) => {
      await panel(p).getByRole('button', { name: /^Expires: / }).click();
      await p.getByRole('menuitemradio', { name: text, exact: true }).or(p.getByRole('menuitem', { name: text, exact: true })).click();
      await panel(p).getByRole('button', { name: `Expires: ${text}`, exact: true }).waitFor();
    };
    const asked = (p) => p.getByRole('alertdialog', { name: 'Replace the public link?' });
    const inSidebar = (p, name) => p.getByRole('treeitem').filter({ hasText: name }).first();
    const focused = (what, why) => eventually(async () => assert(await what.evaluate((el) => el === document.activeElement), `the focus: ${why}`));

    async function sharedAndStopped() {
      await go(page, plan.id, 'Plan');
      // Struck here, in the new editor (#1702).
      await page.getByText('Before the columns').dblclick({ position: { x: 20, y: 8 } });
      await page.getByRole('button', { name: 'Strikethrough', exact: true }).click();
      await eventually(async () => assert((await stored(plan.id)).content.blocks[0].children.some((c) => c.strike), 'stored as every reader has it'));

      await globe(page).click();
      await panel(page).getByText('This page is not public. A link lets anyone who has it read the page.').waitFor();
      assert.equal(await button(page, 'Stop sharing').count(), 0);
      await page.keyboard.press('Escape');
      await panel(page).waitFor({ state: 'detached' });
      await focused(globe(page), 'back on the globe');
      assert.equal(await isShared(plan.id), false, 'looking shares nothing (#68)');

      // ——— with an expiry and a password ———
      await globe(page).click();
      await expires(page, 'In 7 days');
      await secret(page).fill('open sesame');
      await shot(page, 'share');
      const sent = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith(`/pages/${plan.id}/share`));
      await button(page, 'Create link').click();
      assert.deepEqual((await sent).postDataJSON(), { expiresInDays: 7, password: 'open sesame' });
      await address(page).waitFor();
      const first = await address(page).inputValue();
      await panel(page).getByText('Anyone with this link can view this page (read-only).').waitFor();
      await focused(button(page, 'Copy link'), 'on what follows');
      assert.equal(await button(page, 'New link').count(), 0, 'nothing to renew while it is as it was made');
      await shot(page, 'share-made');

      // ——— marked ———
      await globe(page, 'Shared').waitFor();
      await inSidebar(page, 'Plan').getByLabel('Shared').or(inSidebar(page, 'Plan').getByText('Shared')).first().waitFor();

      // ——— signed out, on a phone ———
      const c = await browser.newContext(phone);
      c.setDefaultTimeout(10_000);
      const visitor = await c.newPage();
      await visitor.goto(first);
      assert.equal(await visitor.getByText('Left one').count(), 0, 'nothing of it before the password');
      await visitor.getByLabel('Page password').fill('open sesame');
      await visitor.getByRole('button', { name: 'Open page' }).tap();
      await visitor.getByText('Left two').waitFor();
      assert.equal(await visitor.locator('s').count(), 1, 'the struck word is struck');
      assert.deepEqual(await visitor.locator('main ol').evaluateAll((els) => els.map((el) => el.start)), [1, 2], 'the steps go on counting');
      const [one, two] = await Promise.all(['Left one', 'Left two'].map((text) => visitor.getByText(text).boundingBox()));
      assert.equal(one.x, two.x, 'a column’s blocks stand under each other');
      assert((await visitor.evaluate(() => document.documentElement.scrollWidth)) <= 390, 'nothing sticks out sideways');
      if (process.env.SHOTS) await visitor.screenshot({ path: `${process.env.SHOTS}/share-visitor.png`, fullPage: true });
      // Nothing else of the workspace: no account, no list, no other page.
      const token = first.split('/').pop();
      assert.equal((await c.request.get(`${base}/api/pages`)).status(), 401);
      assert.equal((await c.request.get(`${base}/api/pages/${ready.id}`)).status(), 401);
      assert(!(await (await c.request.get(`${base}/public/${token}`)).text()).includes('Ready'), 'no other page is named');

      // ——— closed and opened: the address is still known here ———
      await page.keyboard.press('Escape');
      await panel(page).waitFor({ state: 'detached' });
      await globe(page, 'Shared').click();
      assert.equal(await address(page).inputValue(), first);

      // ——— another password takes another link, and that is asked ———
      await secret(page).fill('');
      await panel(page).getByText('A new link stops the old one from working.').waitFor();
      await button(page, 'New link').click();
      await asked(page).getByText('The old link stops working for everyone who has it.').waitFor();
      await shot(page, 'share-asked');
      await asked(page).getByRole('button', { name: 'Cancel' }).click();
      await asked(page).waitFor({ state: 'detached' });
      assert.equal(await address(page).inputValue(), first);
      assert.equal(await opens(first), 200, 'Cancel leaves the link alone');
      await button(page, 'New link').click();
      await asked(page).getByRole('button', { name: 'Make a new link' }).click();
      await eventually(async () => assert.notEqual(await address(page).inputValue(), first));
      const second = await address(page).inputValue();
      assert.equal(await opens(first), 404, 'the old one is dead');
      assert((await (await fetch(second)).text()).includes('Left one'), 'the new one has no password');

      // ——— stopped ———
      await button(page, 'Stop sharing').click();
      await panel(page).getByText('This page is not public. A link lets anyone who has it read the page.').waitFor();
      await focused(button(page, 'Create link'), 'on what follows');
      assert.equal(await opens(second), 404, 'the link is dead');
      await visitor.reload();
      assert.equal(await visitor.getByText('Left two').count(), 0, 'for who had it open too');
      await c.close();
      await page.keyboard.press('Escape');
      await globe(page).waitFor();
      await eventually(async () => assert.equal(await inSidebar(page, 'Plan').getByLabel('Shared').or(inSidebar(page, 'Plan').getByText('Shared')).count(), 0, 'no mark left'));
    }

    async function sharedElsewhere() {
      const { context: c, page: p } = await at(owner, desktop);
      // ——— while the panel is open: a first link would end theirs ———
      await go(p, ready.id, 'Ready');
      await globe(p).click();
      await button(p, 'Create link').waitFor();
      const theirs = await share(ready.id);
      await button(p, 'Create link').click();
      await asked(p).getByText('The link made earlier cannot be shown again, so a new one is made. The old one stops working for everyone who has it.').waitFor();
      await asked(p).getByRole('button', { name: 'Cancel' }).click();
      await panel(p).getByText('This page is shared publicly. Its address was only shown when the link was made.').waitFor();
      assert.equal(await opens(theirs), 200);

      // ——— shared before the page was opened ———
      await go(p, ready.id, 'Ready');
      await globe(p, 'Shared').click();
      assert.equal(await address(p).count(), 0, 'its address is not known');
      await shot(p, 'share-earlier');

      // ——— ended elsewhere: what the server says holds ———
      await p.keyboard.press('Escape');
      await ok(await api.delete(`${base}/api/pages/${ready.id}/share`), 'stop');
      await globe(p, 'Shared').click();
      await button(p, 'Create link').waitFor();
      await globe(p).waitFor();

      // ——— a browser that cannot copy: the address, selected ———
      await p.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true }));
      await button(p, 'Create link').click();
      await button(p, 'Copy link').click();
      await panel(p).getByText('Copy failed; select the link').waitFor();
      await focused(address(p), 'on the address');
      assert.equal(await address(p).evaluate((el) => el.value.slice(el.selectionStart, el.selectionEnd)), await address(p).inputValue(), 'all of it is selected');

      // ——— and one that can ———
      await p.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text) => void (window.copied = text) }, configurable: true }));
      await button(p, 'Copy link').click();
      await panel(p).getByText('Copied', { exact: true }).waitFor();
      assert.equal(await p.evaluate(() => window.copied), await address(p).inputValue());

      // ——— the server says no: said, and nothing looks done (#68) ———
      await p.route('**/share', (r) => r.abort());
      await button(p, 'Stop sharing').click();
      await panel(p).getByText(/^Could not stop sharing/).waitFor();
      await globe(p, 'Shared').waitFor();
      assert.equal(await isShared(ready.id), true);
      await shot(p, 'share-failed');
      await c.close();
    }

    async function onABadLine() {
      const slow = await make({ title: 'Slow' });
      const early = await make({ title: 'Early' });
      const { context: c, page: p } = await at(owner, desktop);
      // ——— the list that knows of the link does not come, and a title is
      // typed: no news about the link ———
      await go(p, slow.id, 'Slow');
      const list = /\/api\/pages(\?.*)?$/;
      await p.route(list, (r) => r.abort());
      await globe(p).click();
      await button(p, 'Create link').click();
      await address(p).waitFor();
      await p.keyboard.press('Escape');
      await panel(p).waitFor({ state: 'detached' });
      await p.getByRole('textbox', { name: 'Title', exact: true }).last().click();
      await p.keyboard.type('er');
      await inSidebar(p, 'er').waitFor();
      await globe(p, 'Shared').waitFor({ timeout: 1000 });
      await p.unroute(list);

      // ——— closed before the answer came, which is a question: said ———
      await go(p, early.id, 'Early');
      await globe(p).click();
      await button(p, 'Create link').waitFor();
      const theirs = await share(early.id);
      let answer;
      const held = new Promise((r) => (answer = r));
      await p.route(`**/api/pages/${early.id}`, async (r) => (await held, r.continue()));
      await button(p, 'Create link').click();
      await p.keyboard.press('Escape');
      await panel(p).waitFor({ state: 'detached' });
      answer();
      await p.getByText('This page is already shared. No new link was made.').waitFor();
      assert.equal(await opens(theirs), 200);
      await c.close();
    }

    async function struckBefore() {
      const old = await make({ title: 'Struck' });
      await write(old.id, [{ type: 'p', id: 's', children: [{ text: 'kept ' }, { text: 'gone', strikethrough: true }] }]);
      // A reader changes nothing, and sees the line all the same.
      const line = (p) => p.getByText('gone', { exact: true }).evaluate((el) => !!el.closest('s, del'));
      const { context: theirs, page: reader } = await at(rea, desktop);
      await go(reader, old.id, 'Struck');
      assert.equal(await line(reader), true, 'a reader sees it struck');
      await theirs.close();
      const { context: c, page: p } = await at(owner, desktop);
      await go(p, old.id, 'Struck');
      assert.equal(await line(p), true);
      await p.getByText('gone', { exact: true }).dblclick();
      await p.getByRole('button', { name: 'Strikethrough', exact: true }).click();
      await eventually(async () => assert.deepEqual((await stored(old.id)).content.blocks[0].children, [{ text: 'kept gone' }], 'the button takes the line away'));
      await c.close();
    }

    async function byAReader() {
      await share(phoned.id);
      const { context: c, page: p } = await at(rea, desktop);
      await go(p, phoned.id, 'Phoned');
      await globe(p, 'Shared').click();
      await panel(p).getByText('Only people who can edit this page can share it or stop sharing it.').waitFor();
      assert.equal(await panel(p).getByRole('button').count(), 0, 'and nothing to press');
      await shot(p, 'share-reader');
      await c.close();
    }

    async function ofARow() {
      const { context: c, page: p } = await at(owner, desktop);
      await p.goto(`${base}/p/${tasks.id}`);
      const cell = p.getByRole('link', { name: 'Apollo', exact: true });
      await cell.focus();
      await p.keyboard.press('Shift+F10');
      await p.getByRole('menuitem', { name: SHARE, exact: true }).click();
      await button(p, 'Create link').click();
      await address(p).waitFor();
      const link = await address(p).inputValue();
      assert((await (await fetch(link)).text()).includes('Apollo'));
      await shot(p, 'share-row');
      await p.keyboard.press('Escape');
      await panel(p).waitFor({ state: 'detached' });
      // Beside its table, where the row is in no list: marked all the same.
      await cell.click();
      await p.getByRole('heading', { level: 2 }).getByRole('textbox', { name: 'Title', exact: true }).waitFor();
      await globe(p, 'Shared').click();
      // One address for both panels; replaced elsewhere, it is not offered.
      assert.equal(await address(p).inputValue(), link);
      await p.keyboard.press('Escape');
      await panel(p).waitFor({ state: 'detached' });
      await share(row.id);
      await globe(p, 'Shared').click();
      await address(p).waitFor({ state: 'detached' });
      await panel(p).getByText('This page is shared publicly. Its address was only shown when the link was made.').waitFor();
      await button(p, 'Stop sharing').click();
      await button(p, 'Create link').waitFor();
      await p.keyboard.press('Escape');
      await panel(p).waitFor({ state: 'detached' });
      await p.getByRole('heading', { level: 2 }).getByRole('textbox', { name: 'Title', exact: true }).waitFor();
      assert.equal(await p.getByRole('button', { name: 'Shared', exact: true }).count(), 0);
      assert.equal(await opens(link), 404);

      // The database itself: its rows as a table.
      await go(p, tasks.id, 'Tasks');
      await globe(p).click();
      await button(p, 'Create link').click();
      await address(p).waitFor();
      assert((await (await fetch(await address(p).inputValue())).text()).includes('Apollo'));
      await c.close();
    }

    async function onAPhone() {
      const { context: c, page: p } = await at(owner, phone);
      await go(p, oldId, 'Old');
      const more = p.getByRole('button', { name: 'More actions', exact: true }).last();
      await more.tap();
      await p.getByRole('menuitem', { name: SHARE, exact: true }).tap();
      await button(p, 'Create link').waitFor();
      await shot(p, 'share-phone');
      await button(p, 'Create link').tap();
      await address(p).waitFor();
      await secret(p).fill('x');
      for (const what of [button(p, 'Copy link'), button(p, 'New link'), button(p, 'Stop sharing'), button(p, 'Done'), address(p), secret(p), panel(p).getByRole('button', { name: /^Expires: / })]) {
        const box = await what.boundingBox();
        assert(box.height >= 44, `${await what.evaluate((el) => el.outerHTML.slice(0, 120))}: ${box.height} high`);
      }
      const size = await address(p).evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
      assert(size >= 16, `iOS zooms to a field of ${size}px`);
      assert((await p.evaluate(() => document.documentElement.scrollWidth)) <= 390, 'nothing sticks out sideways');
      await shot(p, 'share-phone-made');
      // A page of the old editor, struck there: struck for a visitor as well.
      assert((await (await fetch(await address(p).inputValue())).text()).includes('<s>gone</s>'));
      await button(p, 'Done').tap();
      await panel(p).waitFor({ state: 'detached' });
      await focused(more, 'back on the ⋯');
      // Struck there is struck here (#1702).
      assert.equal(await p.getByText('gone', { exact: true }).evaluate((el) => !!el.closest('s, del')), true);
      await more.tap();
      await p.getByRole('menuitem', { name: 'Shared', exact: true }).waitFor();
      await c.close();
    }

    const results = await Promise.allSettled([sharedAndStopped(), sharedElsewhere(), byAReader(), ofARow(), onAPhone(), onABadLine(), struckBefore()]);
    const failed = results.filter((r) => r.status === 'rejected').map((r) => r.reason.stack);
    assert.deepEqual(failed, [], failed.join('\n\n'));
    assert.deepEqual(errors, [], 'no page error');
    console.log('ok — next share: link, password, phone visitor, marks, question, stop, elsewhere, copy, refusal, reader, row, phone');
  },
  async ({ context, base }) => {
    const ws = (await (await context.request.get(`${base}/api/workspaces`)).json())[0];
    const made = await context.request.post(`${base}/api/pages`, { data: { workspaceId: ws.id, title: 'Old' } });
    oldId = (await made.json()).id;
    const body = [{ id: 'o1', type: 'paragraph', props: {}, content: [{ type: 'text', text: 'gone', styles: { strike: true } }], children: [] }];
    assert((await context.request.patch(`${base}/api/pages/${oldId}`, { data: { content: body } })).ok());
  },
);
