import assert from 'node:assert/strict';
import { eventually, withFixture } from './fixture.mjs';

// A rules proposal that an agent submits while the app is open (#1176).
//
// The workspace list carries the pending proposal, and the app fetched that
// list only when it started. An agent's propose_workspace_rules sends no live
// event, so a window that was never reloaded kept the old list: the desktop
// app, which stays open for hours, showed the admin no proposal while a fresh
// browser tab did. Opening the rules dialog now fetches the list again, and
// the dialog takes in what arrives. This proposes over MCP after the page has
// loaded and checks the dialog shows it without a reload; then that a fetch
// never overwrites what the admin is typing.

await withFixture(async ({ page, api, base, workspace }) => {
  page.setDefaultTimeout(15000);
  await api('PUT', `/api/workspaces/${workspace.id}/rules`, { rules: 'Titles start with the date.' });
  await page.goto(`${base}/`);
  const switcher = page.locator('aside').getByRole('button', { name: new RegExp(workspace.name) }).first();
  await switcher.waitFor();

  // An agent proposes after the app has its workspace list.
  const { token } = await api('POST', '/api/tokens', { name: 'agent', scope: 'write' });
  const mcp = async (name, args) => {
    const res = await fetch(`${base}/mcp`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
    });
    return (await res.json()).result;
  };
  const proposed = await mcp('propose_workspace_rules', {
    workspace_id: workspace.id,
    rules: 'Titles start with the date.\nInvoices go into Finance.',
  });
  assert(!proposed.isError, `propose_workspace_rules failed: ${proposed.content?.[0]?.text}`);

  const dialog = page.getByRole('dialog', { name: 'Workspace rules' });
  const openRules = async () => {
    await switcher.click();
    await page.getByText('Workspace settings', { exact: true }).first().click();
    await page.locator('.ws-row', { hasText: 'Workspace rules' }).first().click();
    await dialog.waitFor();
  };

  // No reload: the dialog shows the proposal all the same.
  await openRules();
  const box = dialog.locator('.ws-rules-proposal');
  await box.waitFor();
  assert.match(await box.innerText(), /Invoices go into Finance\./);
  await box.getByRole('button', { name: 'Dismiss proposal' }).click();
  await box.waitFor({ state: 'detached' });
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await dialog.waitFor({ state: 'hidden' });

  // What the admin types is theirs: a fetch that lands while they type (the
  // rules changed elsewhere) does not replace it.
  await openRules();
  const input = dialog.locator('textarea.ws-rules-input');
  await input.fill('My own edit.');
  await api('PUT', `/api/workspaces/${workspace.id}/rules`, { rules: 'Changed elsewhere.' });
  await mcp('propose_workspace_rules', { workspace_id: workspace.id, rules: 'A second draft.' });
  // Leaving the window and coming back is the other moment the list is fetched.
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await eventually(async () => (await box.count()) > 0);
  assert.equal(await input.inputValue(), 'My own edit.', 'a fetch overwrote what the admin typed');

  // The text box draws in the page's font, the same in every engine.
  const [boxFont, bodyFont] = await page.evaluate(() => [
    getComputedStyle(document.querySelector('.ws-rules-input')).fontFamily,
    getComputedStyle(document.querySelector('.dialog')).fontFamily,
  ]);
  assert.equal(boxFont, bodyFont, 'the rules text box does not use the page font');
});
