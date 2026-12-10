import assert from 'node:assert/strict';
import { eventually, withFixture } from './fixture.mjs';

// The last edit of a long page reaches the stored body when you move to
// another page within the autosave delay (#1359). The editor's unmount sent
// it with keepalive, and browsers refuse a keepalive body over 64 KiB: the
// refusal was swallowed, so search, export and an agent's get_page read the
// page without that edit until it was edited again. Now the unmount sends a
// plain request (a move inside the app does not cancel it), and keepalive is
// left to the tab closing.

await withFixture(async ({ page, api, base, workspace }) => {
  page.setDefaultTimeout(20000);
  const line = 'A line of a long page, written to pass the browser limit on a keepalive body. ';
  const blocks = Array.from({ length: 900 }, (_, i) => ({
    id: `l${i}`, type: 'paragraph', props: {},
    content: [{ type: 'text', text: `${i} ${line}`, styles: {} }], children: [],
  }));
  assert(JSON.stringify(blocks).length > 64 * 1024, 'the page is not long enough to test the limit');
  const long = await api('POST', '/api/pages', { title: 'Long page', workspaceId: workspace.id });
  await api('PATCH', `/api/pages/${long.id}`, { content: blocks });
  await api('POST', '/api/pages', { title: 'Elsewhere', workspaceId: workspace.id });

  await page.goto(`${base}/p/${long.id}`);
  const first = page.locator('.bn-block-outer[data-id="l0"] .bn-inline-content');
  await first.waitFor();
  await first.click();
  await page.keyboard.press('End');
  await page.keyboard.type(' TYPEDMARK');

  // Away inside the app, well within the 1.5 s debounce.
  await page.locator('.tree-item:not(.sb-flat)', { hasText: 'Elsewhere' }).click();
  await page.waitForURL((u) => !u.pathname.endsWith(long.id));

  await eventually(async () => JSON.stringify((await api('GET', `/api/pages/${long.id}`)).content).includes('TYPEDMARK'));
  console.log('The last edit of a long page was stored after a move within the autosave delay.');
});
