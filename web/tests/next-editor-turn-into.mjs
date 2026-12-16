import assert from 'node:assert/strict';
import { eventually, signIn, withNextFixture } from './fixture.mjs';

// Spec 033 T057, the Notion test (SC-001): a ticked to-do turned into a
// bullet and back is still ticked, across a reload, and after an agent edits
// a different block (write_content, mode edit). Its id and its comment stay.
// Turn into is the slash menu's for now; the block menu comes in phase 7 and
// uses the same rule (web-next/src/editor/turnInto.ts).
//
// The instance is withNextFixture's (fixture.mjs): set up, stopped,
// converted with `nigari convert-blocks`, started again with the setting.
// Needs web-next/dist built (make build).

const editorOf = (page) => page.getByLabel('Page text', { exact: true });

/** The caret on the last block, from the keyboard: focused, not clicked,
 *  as a click in the middle could land in a block's own field. */
async function toEnd(page) {
  await editorOf(page).focus();
  await page.keyboard.press('Control+End');
}

/** Turn into from the slash menu, typed at the start of the last block (a
 *  "/" right after a word is text, not the menu). */
async function slash(page, query) {
  await toEnd(page);
  await page.keyboard.press('Home');
  await page.keyboard.type('/' + query);
  await page.getByRole('listbox', { name: 'Blocks' }).waitFor();
  await page.keyboard.press('Enter');
}

await withNextFixture(async ({ browser, base, owner }) => {
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, locale: 'en-US' });
  const page = await signIn(ctx, base, owner);
  const api = async (method, path, body) => {
    const res = await ctx.request.fetch(base + path, { method, data: body, headers: { Origin: base } });
    assert(res.ok(), `${method} ${path}: HTTP ${res.status()} ${await res.text()}`);
    return res.headers()['content-type']?.includes('json') ? res.json() : res.text();
  };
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

  const workspace = (await api('GET', '/api/workspaces'))[0];
  const doc = await api('POST', '/api/pages', { title: 'Shopping', workspaceId: workspace.id });
  await api('PATCH', `/api/pages/${doc.id}`, {
    content: {
      format: 'plate',
      blocks: [
        { type: 'p', id: 'intro', children: [{ text: 'Intro line' }] },
        { type: 'p', id: 'milk', listStyleType: 'todo', indent: 1, checked: false, children: [{ text: 'Buy milk' }] },
      ],
    },
  });
  await api('POST', `/api/pages/${doc.id}/comments`, { body: 'Semi-skimmed', blockId: 'milk' });
  const milk = async () => (await api('GET', `/api/pages/${doc.id}`)).content.blocks.find((b) => b.id === 'milk');
  const box = () => page.getByRole('checkbox', { name: 'Done' });

  await page.goto(`${base}/p/${doc.id}`);
  await editorOf(page).waitFor();

  // Ticked, saved.
  await box().click();
  await eventually(async () => (await milk())?.checked === true);

  // Into a bullet: no box, the tick kept on the block.
  await slash(page, 'bullet');
  await eventually(async () => (await milk())?.listStyleType === 'disc');
  assert.equal(await box().count(), 0, 'a bullet shows no box');
  const bullet = await milk();
  assert.equal(bullet.checked, true, 'the bullet keeps the tick');
  assert.equal(bullet.children.map((c) => c.text).join(''), 'Buy milk', 'the text is unchanged');

  // Across a reload, back into a to-do: still ticked.
  await page.reload();
  await editorOf(page).waitFor();
  await slash(page, 'todo');
  await eventually(async () => (await milk())?.listStyleType === 'todo');
  await eventually(async () => await box().isChecked());
  assert.equal((await milk()).checked, true, 'the to-do is ticked again');

  // An agent edits another block: the to-do stays ticked, live and stored.
  await mcp('write_content', { page_id: doc.id, mode: 'edit', edits: [{ old: 'Intro line', new: 'Intro line, edited by an agent' }] });
  await editorOf(page).getByText('edited by an agent').waitFor();
  assert(await box().isChecked(), 'the agent\'s edit unticked the to-do');
  await page.reload();
  await editorOf(page).waitFor();
  assert(await box().isChecked(), 'after the agent\'s edit and a reload the to-do is unticked');
  const after = await milk();
  assert.equal(after?.checked, true, 'the stored to-do is unticked');

  // Its id and its comment did not move.
  const comments = await api('GET', `/api/pages/${doc.id}/comments`);
  const list = Array.isArray(comments) ? comments : comments.comments;
  assert.equal(list.find((c) => c.body === 'Semi-skimmed' || c.text === 'Semi-skimmed')?.blockId, 'milk', 'the comment left the block');

  console.log('A ticked to-do turned into a bullet and back is still ticked, across a reload and an agent\'s edit.');
});
