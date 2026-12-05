import assert from 'node:assert/strict';
import { eventually, withFixture } from './fixture.mjs';

// An agent's edit arrives in an open editor while a person types (spec 030,
// #26). Before, every write from outside the editor closed it and reloaded the
// page: the caret, the selection and the undo history went, and a one-word
// fix interrupted everyone. Now one open editor applies the write to the live
// document, touching only the blocks it changed, and nobody reloads.

await withFixture(async ({ page, context, api, base, workspace }) => {
  page.setDefaultTimeout(15000);
  const paragraphs = ['Paragraph 1', 'Paragraph 2', 'Paragraph 3', 'Paragraph 4', 'Paragraph 5'];
  const doc = await api('POST', '/api/pages', { title: 'Shared draft', workspaceId: workspace.id });
  await api('PATCH', `/api/pages/${doc.id}`, {
    content: paragraphs.map((text, i) => ({
      id: `p${i}`, type: 'paragraph', props: {},
      content: [{ type: 'text', text, styles: {} }], children: [],
    })),
  });
  const { token } = await api('POST', '/api/tokens', { name: 'agent', scope: 'write' });
  const mcp = async (name, args) => {
    const res = await fetch(`${base}/mcp`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
    });
    const { result } = await res.json();
    assert(!result.isError, `${name} failed: ${result.content?.[0]?.text}`);
    return result;
  };

  await page.goto(`${base}/p/${doc.id}`);
  const block = (p, i) => p.locator(`.bn-block-outer[data-id="p${i}"]`);
  const first = block(page, 0).locator('.bn-inline-content');
  await first.waitFor();
  // A page that reloads, or an editor that remounts, replaces these nodes.
  await page.evaluate(() => {
    window.__firstBlock = document.querySelector('.bn-block-outer[data-id="p0"]');
  });

  await first.click();
  await page.keyboard.press('End');
  await page.keyboard.type(' typed');

  // The agent rewrites the page with one word changed, from the body it read:
  // the person's typing is not saved yet, so it is not in that body either.
  const markdown = [...paragraphs.slice(0, 4), 'Paragraph five, fixed by an agent'].join('\n\n');
  const sent = Date.now();
  await mcp('write_content', { page_id: doc.id, markdown, mode: 'replace' });
  await eventually(async () => (await block(page, 4).innerText()).includes('fixed by an agent'));
  const took = Date.now() - sent;
  assert(took < 2000, `the edit took ${took} ms to arrive, want under 2 s (SC-002)`);

  assert(await page.evaluate(() => window.__firstBlock.isConnected), 'the editor was reloaded');
  // The caret stayed where the person left it: their next keys land there.
  await page.keyboard.type(' more');
  assert.equal(await block(page, 0).innerText(), 'Paragraph 1 typed more');

  // Undo takes back the person's own typing, never the agent's edit (FR-004).
  const undo = process.platform === 'darwin' ? 'Meta+z' : 'Control+z';
  // One step: the typing since the edit arrived. Undo further back reaches
  // the page's first load, which is undo's business, not this test's.
  await page.keyboard.press(undo);
  assert.equal(await block(page, 0).innerText(), 'Paragraph 1 typed', 'undo did not take back the typing');
  assert((await block(page, 4).innerText()).includes('fixed by an agent'), "undo took back the agent's edit");
  await page.keyboard.type(' again');

  // A second editor sees the edit once (FR-005), and an append made now
  // reaches both without either reloading.
  const second = await context.newPage();
  await second.goto(`${base}/p/${doc.id}`);
  await block(second, 0).waitFor();
  await mcp('write_content', { page_id: doc.id, markdown: 'Added at the end by an agent' });
  for (const p of [page, second]) {
    await eventually(async () => (await p.locator('.bn-editor').innerText()).includes('Added at the end'));
    const text = await p.locator('.bn-editor').innerText();
    assert.equal(text.split('fixed by an agent').length - 1, 1, 'the edit shows more than once');
    assert.equal(text.split('Added at the end').length - 1, 1, 'the append shows more than once');
  }
  assert(await page.evaluate(() => window.__firstBlock.isConnected), 'the append reloaded the editor');

  // Once the editors have saved, the stored page is what they show (SC-004).
  await eventually(async () => {
    const body = JSON.stringify((await api('GET', `/api/pages/${doc.id}`)).content);
    return body.includes('Paragraph 1 typed again') && body.includes('fixed by an agent') && body.includes('Added at the end');
  });

  // Every outside write behaves the same (US2): a find-and-replace and a
  // restore over REST arrive live too, with the caret where it was.
  // The caret goes into a block neither write touches: the restore takes
  // block 1 back to its first text, and a caret in a block a write changes
  // moves with it, which is expected.
  await block(page, 1).locator('.bn-inline-content').click();
  await page.keyboard.press('End');
  await api('POST', `/api/pages/${doc.id}/edits`, { edits: [{ old: 'Paragraph 3', new: 'Paragraph three, replaced' }] });
  await eventually(async () => (await block(page, 2).innerText()).includes('Paragraph three, replaced'));
  const revisions = await api('GET', `/api/pages/${doc.id}/revisions`);
  const oldest = revisions[revisions.length - 1];
  await api('POST', `/api/pages/${doc.id}/revisions/${oldest.id}/restore`);
  await eventually(async () => !(await page.locator('.bn-editor').innerText()).includes('Paragraph three, replaced'));
  assert(await page.evaluate(() => window.__firstBlock.isConnected), 'a find-and-replace or a restore reloaded the editor');
  await page.keyboard.type('!');
  assert.equal(await block(page, 1).innerText(), 'Paragraph 2!', 'the caret moved during the restore');

  // Nobody has the page open (US3): today's path, and the next editor shows
  // the new text.
  await second.close();
  await page.goto(`${base}/`);
  await mcp('write_content', { page_id: doc.id, markdown: 'Written while the page was closed' });
  await page.goto(`${base}/p/${doc.id}`);
  await eventually(async () => (await page.locator('.bn-editor').innerText()).includes('Written while the page was closed'));

  console.log(`An agent's edit arrived live in ${took} ms; the typing, the caret and undo were kept.`);
});
