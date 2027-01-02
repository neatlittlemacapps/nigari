// A numbered list that starts at another number than 1, in the new frontend
// (#1704). The current editor keeps the number as `start` on the list's first
// item, which the new editor did not know: the list began at 1. Checked here,
// for somebody who edits, for a reader, and for a version of the page:
//
//   - the numbers are the ones the page had;
//   - a list after a bullet begins at its own number, a start in the middle of
//     a list does nothing (as in the current editor);
//   - an item added at the end counts on, and what is stored says so;
//   - the exports carry the number.
//
//     cd web && npx vite build && cd ../web-next && npx vite build && cd ../web/tests && node next-list-start.mjs
import assert from 'node:assert/strict';
import { withNextFixture, signIn } from './fixture.mjs';

const item = (id, text, more = {}) => ({ type: 'p', id, indent: 1, listStyleType: 'decimal', ...more, children: [{ text }] });
const para = (id, text) => ({ type: 'p', id, children: [{ text }] });

async function eventually(check) {
  for (let left = 60; ; left--) {
    try {
      return await check();
    } catch (e) {
      if (left === 0) throw e;
      await new Promise((r) => setTimeout(r, 100));
    }
  }
}

await withNextFixture(async ({ browser, base, owner }) => {
  const at = async (who) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    context.setDefaultTimeout(10_000);
    return { context, page: await signIn(context, base, who) };
  };
  const { context, page } = await at(owner);
  const api = context.request;
  const ok = async (r, what) => {
    assert(r.ok(), `${what}: HTTP ${r.status()} ${await r.text()}`);
    return r.json();
  };
  const ws = (await ok(await api.get(`${base}/api/workspaces`), 'workspaces'))[0];
  const rea = { name: 'Rea Der', email: 'rea@example.test', password: 'next-editor-test-2' };
  await ok(await api.post(`${base}/api/users`, { data: { ...rea, workspaces: [{ id: ws.id, role: 'viewer' }] } }), 'a reader');
  const made = await ok(await api.post(`${base}/api/pages`, { data: { workspaceId: ws.id, title: 'Steps' } }), 'a page');
  const write = async (blocks) => ok(await api.patch(`${base}/api/pages/${made.id}`, { data: { content: { format: 'plate', blocks } } }), 'write');
  const stored = async () => (await ok(await api.get(`${base}/api/pages/${made.id}`), 'page')).content.blocks;

  // As `convert-blocks` leaves it: `start` where the current editor had it.
  await write([
    item('a', 'Third', { start: 3 }),
    item('b', 'Fourth'),
    item('c', 'Fifth', { start: 9 }),
    { ...item('d', 'A bullet'), listStyleType: 'disc' },
    item('e', 'Seventh', { start: 7 }),
    item('f', 'Under it', { indent: 2, start: 2 }),
    item('g', 'Eighth'),
    para('h', 'Between'),
    item('i', 'First'),
    item('j', 'Second'),
  ]);
  const numbers = (p) => p.locator('[data-slate-editor] ol > li').evaluateAll((all) => all.map((li) => `${li.value || 1} ${li.textContent}`));
  const expected = ['3 Third', '4 Fourth', '5 Fifth', '7 Seventh', '2 Under it', '8 Eighth', '1 First', '2 Second'];
  const go = async (p) => {
    await p.goto(`${base}/p/${made.id}`);
    await p.getByText('Between', { exact: true }).waitFor();
  };

  // A reader first: nobody has repaired anything yet.
  const { context: theirs, page: reader } = await at(rea);
  await go(reader);
  await eventually(async () => assert.deepEqual(await numbers(reader), expected, 'a reader'));
  await theirs.close();

  await go(page);
  await eventually(async () => assert.deepEqual(await numbers(page), expected, 'somebody who edits'));

  // ——— counting on ———
  await page.getByText('Eighth', { exact: true }).click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Ninth');
  const more = [...expected.slice(0, 6), '9 Ninth', ...expected.slice(6)];
  await eventually(async () => assert.deepEqual(await numbers(page), more, 'an item more'));
  await eventually(async () => assert((await stored()).some((b) => b.children[0].text === 'Ninth' && b.listStart === 9), 'stored with its number'));
  await page.reload();
  await page.getByText('Ninth', { exact: true }).waitFor();
  await eventually(async () => assert.deepEqual(await numbers(page), more, 'after a reload'));

  // ——— the version from before all that ———
  await page.getByRole('button', { name: 'More actions', exact: true }).last().click();
  await page.getByRole('menuitem', { name: 'Version history', exact: true }).click();
  await page.getByRole('dialog').getByText('Between', { exact: true }).waitFor();
  await eventually(async () => assert.deepEqual((await numbers(page.getByRole('dialog'))).slice(0, 6), expected.slice(0, 6), 'a version'));

  // ——— what leaves nigari ———
  const markdown = await (await api.get(`${base}/api/export/${made.id}`)).text();
  for (const line of ['3. Third', '4. Fourth', '5. Fifth', '7. Seventh', '2. Under it', '8. Eighth', '9. Ninth', '1. First', '2. Second']) assert(markdown.includes(line), `"${line}" in\n${markdown}`);

  // ——— what stood between two lists goes: the second counts on, as it does in
  // the current editor, and the exports say the same ———
  const joined = await ok(await api.post(`${base}/api/pages`, { data: { workspaceId: ws.id, title: 'Joined' } }), 'a page');
  const blocks = [item('a', 'One'), para('b', 'Gone soon'), item('c', 'Seven', { start: 7 })];
  await ok(await api.patch(`${base}/api/pages/${joined.id}`, { data: { content: { format: 'plate', blocks } } }), 'write');
  await page.goto(`${base}/p/${joined.id}`);
  await page.getByText('Gone soon', { exact: true }).waitFor();
  await eventually(async () => assert.deepEqual(await numbers(page), ['1 One', '7 Seven']));
  await page.getByText('Gone soon', { exact: true }).click();
  await page.keyboard.press('End');
  await page.keyboard.press('Shift+Home');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await eventually(async () => assert.deepEqual(await numbers(page), ['1 One', '2 Seven'], 'one list now'));
  await eventually(async () => assert.match(await (await api.get(`${base}/api/export/${joined.id}`)).text(), /1\. One\n2\. Seven/));
  await context.close();
});
console.log('next-list-start: ok');
