// A page's versions in the new frontend (spec 037, slice 4; T017 to T021).
//
//   - change a page, look at its oldest version, restore it in four steps and
//     an answer, then restore the state from before;
//   - a version is drawn as the page would be, one of the old editor too, and
//     looking at one changes nothing;
//   - an embedded database's place says that its content is not in a version;
//   - a person's and an agent's are told apart;
//   - arrow keys, newer and older, Escape, and where the focus goes;
//   - a second person with the page open has the restored text;
//   - a reader looks and is offered no restore;
//   - from a row's menu, and from a row open beside its table;
//   - on a phone two steps;
//   - none yet, one gone meanwhile, and what does not load, each say so.
//
//   node next-history.mjs     (needs web-next/dist: cd web-next && npm run build)
//   SHOTS=<folder>            keeps a picture of each screen

import assert from 'node:assert/strict';
import { AxeBuilder } from '@axe-core/playwright';
import { withNextFixture, signIn } from './fixture.mjs';

const para = (id, text) => ({ type: 'p', id, children: [{ text }] });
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
    const write = async (id, blocks, more = {}) => ok(await api.patch(`${base}/api/pages/${id}`, { data: { content: { format: 'plate', blocks }, ...more } }), 'write');
    const stored = async (id) => (await api.get(`${base}/api/pages/${id}`)).json();
    const text = async (id) => (await stored(id)).content.blocks.map((b) => (b.children ?? []).map((c) => c.text).join('')).join('|');
    const versions = async (id) => ok(await api.get(`${base}/api/pages/${id}/revisions`), 'versions');
    const back = async (id, rev) => ok(await api.post(`${base}/api/pages/${id}/revisions/${rev}/restore`), 'restore');

    /** Versions "First" and "Second", and a page that says "Third". A save
     *  keeps a version at most every two minutes; a restore keeps one at once. */
    const withThree = async (title, extra = {}, first = []) => {
      const p = await make({ title: `${title} at first`, ...extra });
      await write(p.id, [para('a', 'First'), ...first]);
      await write(p.id, [para('a', 'Second')], { title });
      await back(p.id, (await versions(p.id))[0].id);
      await write(p.id, [para('a', 'Third')]);
      assert.equal((await versions(p.id)).length, 2);
      return p;
    };

    const table = await make({ title: 'Tasks', type: 'collection' });
    const aside = await make({ title: 'Ideas', type: 'collection' });
    await ok(await api.put(`${base}/api/collections/${aside.id}`, { data: { schema: [], views: [{ id: 'v', name: 'All', type: 'table', openIn: 'side_peek' }] } }), 'a view that opens rows beside it');
    const embed = { type: 'database', id: 'db', collectionId: table.id, local: '', children: [{ text: '' }] };
    const plan = await withThree('Plan', {}, [embed]);
    const row = await withThree('Apollo', { parentId: aside.id });
    const phoned = await withThree('Phoned');
    const trouble = await withThree('Trouble');
    const empty = await make({ title: 'Empty' });
    const byAgent = await make({ title: 'By an agent' });
    const { token } = await ok(await api.post(`${base}/api/tokens`, { data: { name: 'agent', scope: 'write' } }), 'token');
    const r = await fetch(`${base}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'write_content', arguments: { page_id: byAgent.id, markdown: 'An agent wrote this' } } }),
    });
    const said = await r.json();
    assert(r.ok && !said.error && !said.result?.isError, JSON.stringify(said));
    const rea = { name: 'Rea Der', email: 'rea@example.test', password: 'next-editor-test-2' };
    await ok(await api.post(`${base}/api/users`, { data: { ...rea, workspaces: [{ id: ws.id, role: 'viewer' }] } }), 'a reader');

    const go = async (p, id, name) => {
      await p.goto(`${base}/p/${id}`);
      await p.getByRole('heading', { level: 1, name, exact: true }).waitFor();
    };
    const more = (p) => p.getByRole('button', { name: 'More actions', exact: true }).last();
    const screen = (p) => p.getByRole('dialog', { name: 'Version history' });
    const list = (p) => screen(p).getByRole('navigation', { name: 'Versions' }).getByRole('button');
    const body = (p) => screen(p).getByLabel('Text of this version');
    const says = (p, want) => eventually(async () => assert.equal((await body(p).innerText()).trim(), want));
    const marked = (p) => list(p).evaluateAll((els) => els.findIndex((el) => el.getAttribute('aria-current') === 'true'));
    const focused = (what, why) => eventually(async () => assert(await what.evaluate((el) => el === document.activeElement), `the focus: ${why}`));
    const restore = (p) => screen(p).getByRole('button', { name: 'Restore this version' });
    const open = async (p) => {
      await more(p).click();
      await p.getByRole('menuitem', { name: 'Version history', exact: true }).click();
      await screen(p).waitFor();
    };

    async function theWayBack() {
      // Somebody else has the page open all the while.
      const { context: c, page: other } = await at(rea, desktop);
      await go(other, plan.id, 'Plan');
      await other.getByText('Third').waitFor();

      await go(page, plan.id, 'Plan');
      await page.getByText('Third').waitFor();
      const before = JSON.stringify(await stored(plan.id));
      await open(page); // 1 the ⋯, 2 Version history
      assert.equal(await list(page).count(), 2);
      await focused(list(page).first(), 'on the newest version');
      await says(page, 'Second');
      await shot(page, 'history');

      // ——— through them: the arrow keys, and the two buttons ———
      const [newer, older] = ['Newer version', 'Older version'].map((name) => screen(page).getByRole('button', { name }));
      assert.equal(await newer.getAttribute('aria-disabled'), 'true', 'nothing is newer');
      await page.keyboard.press('ArrowDown');
      assert.equal(await marked(page), 1);
      await focused(list(page).last(), 'goes along');
      await body(page).getByText('First').waitFor();
      // FR-006: where a database stands, its rows of today would pass for
      // those of then.
      await body(page).getByText('A database stands here. A version does not keep what was in it.').waitFor();
      await body(page).getByText('Tasks').waitFor();
      assert.equal(await screen(page).getByRole('table').count(), 0);
      await shot(page, 'history-database');
      // The version had another title, and shows it.
      await screen(page).getByRole('heading', { level: 2, name: 'Plan at first' }).waitFor();
      assert.equal(await older.getAttribute('aria-disabled'), 'true', 'nothing is older');
      await newer.click();
      await says(page, 'Second');
      await focused(newer, 'stays on the button');
      await older.click();
      assert.equal(await marked(page), 1);

      // ——— looking changes nothing, typing neither ———
      await body(page).getByText('First').click();
      await page.keyboard.type('xyz');
      await page.keyboard.press('Escape');
      await screen(page).waitFor({ state: 'detached' });
      await focused(more(page), 'back on the ⋯');
      assert.equal(JSON.stringify(await stored(plan.id)), before, 'the page is as it was');

      // ——— restored in four steps and an answer (SC-003) ———
      await more(page).click();
      await page.getByRole('menuitem', { name: 'Version history', exact: true }).click();
      await list(page).last().click();
      await restore(page).click();
      const asked = page.getByRole('alertdialog');
      await asked.getByText(/^Restore the version from .+\?$/).waitFor();
      await asked.getByText('The text as it is now is kept as a version first. The title stays “Plan”.').waitFor();
      await shot(page, 'history-asked');
      await asked.getByRole('button', { name: 'Cancel' }).click();
      await asked.waitFor({ state: 'detached' });
      assert.equal(await text(plan.id), 'Third', 'Cancel restores nothing');
      await restore(page).click();
      await asked.getByRole('button', { name: 'Restore', exact: true }).click();
      await screen(page).waitFor({ state: 'detached' });
      await page.getByRole('status').getByText('Version restored').waitFor();
      await page.getByText('First', { exact: true }).waitFor();
      assert.match(await text(plan.id), /^First\|/);
      assert.equal((await stored(plan.id)).title, 'Plan');
      await focused(more(page), 'on the ⋯ after a restore');
      await shot(page, 'history-restored');
      await other.getByText('First', { exact: true }).waitFor();
      assert.equal(await other.getByText('Third').count(), 0, 'the second person has the restored text');

      // ——— and the state from before, which was kept ———
      await open(page);
      await says(page, 'Third');
      await restore(page).click();
      await asked.getByText('The text as it is now is kept as a version first.', { exact: true }).waitFor();
      await asked.getByRole('button', { name: 'Restore', exact: true }).click();
      await screen(page).waitFor({ state: 'detached' });
      await page.getByText('Third').waitFor();
      await other.getByText('Third').waitFor();
      assert.equal(await text(plan.id), 'Third');

      // The newest version is the page now: nothing to restore in it.
      await open(page);
      const now = list(page).filter({ hasText: 'The page now' });
      if (await now.count()) {
        await now.click();
        await says(page, 'Third');
        assert.equal(await restore(page).count(), 0, 'the page now is not restored');
      }
      await c.close();
    }

    async function aReader() {
      const { context: c, page: p } = await at(rea, desktop);
      await go(p, trouble.id, 'Trouble');
      await open(p);
      await says(p, 'Second');
      assert.equal(await restore(p).count(), 0, 'a reader restores nothing');
      await c.close();
    }

    async function ofTheOldEditor() {
      const { context: c, page: p } = await at(owner, desktop);
      await go(p, oldId, 'Old');
      await open(p);
      await body(p).getByRole('heading', { name: 'A heading of then' }).waitFor();
      await body(p).getByText('bold').waitFor();
      await c.close();
    }

    async function whoWroteIt() {
      const { context: c, page: p } = await at(owner, desktop);
      await go(p, byAgent.id, 'By an agent');
      await open(p);
      await list(p).filter({ hasText: 'Agent' }).first().click();
      await screen(p).getByText('by an agent', { exact: true }).waitFor();
      await shot(p, 'history-agent');
      await p.keyboard.press('Escape');
      await go(p, trouble.id, 'Trouble');
      await open(p);
      await list(p).filter({ hasText: owner.name }).first().waitFor();
      await screen(p).getByText(`by ${owner.name}`, { exact: true }).waitFor();
      await c.close();
    }

    async function ofARow() {
      const { context: c, page: p } = await at(owner, desktop);
      await p.goto(`${base}/p/${aside.id}`);
      const cell = p.getByRole('link', { name: 'Apollo', exact: true });
      await cell.waitFor();
      await cell.focus();
      await p.keyboard.press('Shift+F10');
      await p.getByRole('menuitem', { name: 'Version history', exact: true }).click();
      await list(p).last().click();
      await body(p).getByText('First').waitFor();
      await restore(p).click();
      await p.getByRole('alertdialog').getByRole('button', { name: 'Restore', exact: true }).click();
      await screen(p).waitFor({ state: 'detached' });
      await p.getByText('Version restored').waitFor();
      assert.equal(await text(row.id), 'First');

      // Beside its table: over both, and back to the side.
      await p.goto(`${base}/p/${aside.id}?peek=${row.id}`);
      await p.getByText('First').waitFor();
      await open(p);
      await list(p).first().waitFor();
      await p.keyboard.press('Escape');
      await screen(p).waitFor({ state: 'detached' });
      await p.getByRole('heading', { level: 2 }).getByRole('textbox', { name: 'Title', exact: true }).waitFor();
      await focused(more(p), 'on the side’s ⋯');
      await c.close();
    }

    async function onAPhone() {
      const { context: c, page: p } = await at(owner, phone);
      await go(p, phoned.id, 'Phoned');
      await p.getByText('Third').waitFor();
      await more(p).tap();
      await p.getByRole('menuitem', { name: 'Version history', exact: true }).tap();
      await list(p).first().waitFor();
      assert.equal(await body(p).count(), 0, 'first the list alone');
      assert((await list(p).first().boundingBox()).height >= 44, 'a row can be pressed with a finger');
      await shot(p, 'history-phone-list');
      await list(p).last().tap();
      await says(p, 'First');
      assert.equal(await list(p).count(), 0, 'then the version alone');
      for (const name of ['Back to the versions', 'Close', 'Newer version', 'Older version', 'Restore this version']) {
        const box = await screen(p).getByRole('button', { name, exact: true }).boundingBox();
        assert(box.width >= 44 && box.height >= 44, `${name}: ${box.width}×${box.height}`);
      }
      const wide = await p.evaluate(() => document.documentElement.scrollWidth);
      assert(wide <= 390, `nothing sticks out sideways (${wide})`);
      await shot(p, 'history-phone-version');
      await screen(p).getByRole('button', { name: 'Newer version' }).tap();
      await says(p, 'Second');
      await screen(p).getByRole('button', { name: 'Back to the versions' }).tap();
      await focused(list(p).first(), 'on the version looked at');
      await list(p).last().tap();
      await says(p, 'First');
      await p.keyboard.press('Escape');
      await list(p).last().waitFor();
      await focused(list(p).last(), 'Escape goes one step back');
      await list(p).last().tap();
      await restore(p).tap();
      await p.getByRole('alertdialog').getByRole('button', { name: 'Restore', exact: true }).tap();
      await screen(p).waitFor({ state: 'detached' });
      await p.getByText('Version restored').waitFor();
      assert.equal(await text(phoned.id), 'First');
      await c.close();
    }

    async function whatGoesWrong() {
      const { context: c, page: p } = await at(owner, desktop);
      await go(p, empty.id, 'Empty');
      await open(p);
      await screen(p).getByText('No versions yet.').waitFor();
      await shot(p, 'history-none');
      await p.keyboard.press('Escape');

      const [newest, oldest] = await versions(trouble.id);
      const one = (id) => `**/api/pages/${trouble.id}/revisions/${id}`;
      await c.route(one(newest.id), (r) => r.abort(), { times: 1 });
      await c.route(one(oldest.id), (r) => r.fulfill({ status: 404, contentType: 'application/json', body: '{"error":"revision not found"}' }));
      await c.route(`**/api/pages/${trouble.id}/revisions`, (r) => r.abort(), { times: 1 });
      await go(p, trouble.id, 'Trouble');
      await open(p);
      await screen(p).getByText('The versions could not be loaded.').waitFor();
      await screen(p).getByRole('button', { name: 'Try again' }).click();
      await screen(p).getByText('This version could not be loaded.').waitFor();
      await screen(p).getByRole('button', { name: 'Try again' }).click();
      await says(p, 'Second');
      await list(p).last().click();
      await screen(p).getByText('This version is no longer kept. Newer ones took its place.').waitFor();
      assert.equal(await restore(p).count(), 0);

      await c.route(`${one(newest.id)}/restore`, (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"disk full"}' }));
      await list(p).first().click();
      await restore(p).click();
      await p.getByRole('alertdialog').getByRole('button', { name: 'Restore', exact: true }).click();
      await screen(p).getByText(/^Restoring failed: /).waitFor();
      assert.equal(await text(trouble.id), 'Third');
      // The same, but left before the answer came: it is said on the page.
      await c.unroute(`${one(newest.id)}/restore`);
      let answer;
      await c.route(`${one(newest.id)}/restore`, async (r) => {
        await new Promise((go) => (answer = go));
        await r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"disk full"}' });
      });
      await restore(p).click();
      await p.getByRole('alertdialog').getByRole('button', { name: 'Restore', exact: true }).click();
      await eventually(async () => assert(answer));
      await p.keyboard.press('Escape');
      await screen(p).waitFor({ state: 'detached' });
      answer();
      await p.getByText(/^Restoring failed: /).waitFor();

      // A version from before it was kept who wrote it claims no person.
      await c.route(`**/api/pages/${trouble.id}/revisions`, async (r) => {
        const got = await r.fetch();
        await r.fulfill({ response: got, json: (await got.json()).map((v) => ({ ...v, by: 'unknown' })) });
      });
      await open(p);
      await screen(p).getByText(`by ${owner.name} or an agent`, { exact: true }).waitFor();
      await c.close();

      const { context: d, page: q } = await at(owner, desktop);
      await d.route(/\/assets\/History-[^/]*\.js$/, (r) => r.abort());
      await go(q, trouble.id, 'Trouble');
      await more(q).click();
      await q.getByRole('menuitem', { name: 'Version history', exact: true }).click();
      await q.getByText('The version history could not be loaded. Reload the page and try again.').waitFor();
      await d.close();
    }

    // Each on a screen and pages of its own, side by side.
    await Promise.all([theWayBack(), ofTheOldEditor(), ofARow(), onAPhone()]);
    await Promise.all([aReader(), whoWroteIt(), whatGoesWrong()]);

    assert.deepEqual(errors, [], 'nothing was thrown');
    console.log('ok — next history: look, restore and back, old editor, agent, reader, row, peek, phone, none, gone, not loaded');
  },
  async ({ context, base }) => {
    const api = context.request;
    const ws = (await (await api.get(`${base}/api/workspaces`)).json())[0];
    const page = await (await api.post(`${base}/api/pages`, { data: { workspaceId: ws.id, title: 'Old' } })).json();
    oldId = page.id;
    const words = (text, styles = {}) => ({ type: 'text', text, styles });
    const r = await api.patch(`${base}/api/pages/${oldId}`, {
      data: {
        content: [
          { id: 'h', type: 'heading', props: { level: 2 }, content: [words('A heading of then')], children: [] },
          { id: 'p', type: 'paragraph', props: {}, content: [words('and a '), words('bold', { bold: true }), words(' word')], children: [] },
        ],
      },
    });
    assert(r.ok(), `write as the old editor: HTTP ${r.status()} ${await r.text()}`);
  },
);
