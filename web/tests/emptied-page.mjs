import assert from 'node:assert/strict';
import { eventually, withFixture } from './fixture.mjs';

// A page a person empties is stored empty (#1384). The autosave refused every
// empty document over a page that had content, a guard against a failed seed
// wiping the page, and it could not tell that from a person deleting every
// block: the page kept its old blocks in the store, where search, export and
// an agent's get_page read them, and a reload brought them back. Now an empty
// document is stored once the editor has shown the page's content.

await withFixture(async ({ page, api, base, workspace }) => {
  page.setDefaultTimeout(20000);
  const para = (id, text) => ({ id, type: 'paragraph', props: {}, content: [{ type: 'text', text, styles: {} }], children: [] });
  const doc = await api('POST', '/api/pages', { title: 'To empty', workspaceId: workspace.id });
  await api('PATCH', `/api/pages/${doc.id}`, { content: [para('e1', 'FIRSTMARK'), para('e2', 'SECONDMARK')] });

  // Opened once before, so the second open starts from the stored shared
  // document with no seed: the usual case, and the one the first version of
  // this fix missed (found by its review).
  await page.goto(`${base}/p/${doc.id}`);
  const first = page.locator('.bn-block-outer[data-id="e1"] .bn-inline-content');
  await first.waitFor();
  await page.goto(`${base}/`);
  await page.waitForTimeout(500);
  await page.goto(`${base}/p/${doc.id}`);
  await first.waitFor();
  await first.click();
  // Select the whole document and delete it.
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('Backspace');
  await eventually(async () => (await page.locator('.bn-editor').innerText()).trim() === '');

  await eventually(async () => {
    const stored = JSON.stringify((await api('GET', `/api/pages/${doc.id}`)).content);
    return !stored.includes('FIRSTMARK') && !stored.includes('SECONDMARK');
  });

  await page.reload();
  await page.locator('.bn-editor').waitFor();
  await page.waitForTimeout(500);
  const text = (await page.locator('.bn-editor').innerText()).trim();
  assert.equal(text, '', `the emptied page came back after a reload: ${JSON.stringify(text)}`);
  console.log('A page opened before and emptied in the editor was stored empty and stayed empty after a reload.');
});
