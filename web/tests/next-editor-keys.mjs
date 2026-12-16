import assert from 'node:assert/strict';
import { eventually, signIn, withNextFixture } from './fixture.mjs';

// #1406: a selection key pressed while the editor's render from the key
// before it was still to come lost its move. slate-react writes its own
// selection into the page on every render; the second key's native move was
// overwritten before the browser announced it, so nothing could take it in.
// End then Shift+Home, 40 ms apart on a machine slowed down 6 times, left the
// line unselected in 3 of 20 tries. The keys Slate leaves to the browser are
// now moved in code, as Slate moves words (web-next/src/editor/keyMove.ts).
//
// The instance is withNextFixture's (fixture.mjs): set up, stopped,
// converted with `nigari convert-blocks`, started again with the setting.
// Needs web-next/dist built (make build).

const editorOf = (page) => page.getByLabel('Page text', { exact: true });
const selected = (page) => page.evaluate(() => window.getSelection().toString());

await withNextFixture(async ({ browser, base, owner }) => {
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, locale: 'en-US' });
  const page = await signIn(ctx, base, owner);
  const api = async (method, path, body) => {
    const res = await ctx.request.fetch(base + path, { method, data: body, headers: { Origin: base } });
    assert(res.ok(), `${method} ${path}: HTTP ${res.status()} ${await res.text()}`);
    return res.headers()['content-type']?.includes('json') ? res.json() : res.text();
  };
  const workspace = (await api('GET', '/api/workspaces'))[0];
  const doc = await api('POST', '/api/pages', { title: 'Keys', workspaceId: workspace.id });
  const blocks = [
    { type: 'p', id: 'a', children: [{ text: 'One short line' }] },
    { type: 'p', id: 'b', children: [{ text: 'Second line here' }] },
    { type: 'p', id: 'c', children: [{ text: Array.from({ length: 80 }, (_, i) => 'word' + i).join(' ') }] },
  ];
  await api('PATCH', `/api/pages/${doc.id}`, { content: { format: 'plate', blocks } });
  const open = async () => {
    await page.goto(`${base}/p/${doc.id}`);
    await editorOf(page).getByText('One short line').click();
  };

  // The keys still do what the browser did with them.
  await open();
  await page.keyboard.press('Home');
  await page.keyboard.press('Shift+End');
  assert.equal(await selected(page), 'One short line', 'Shift+End from the start selects the line');
  await page.keyboard.press('Shift+ArrowLeft');
  assert.equal(await selected(page), 'One short lin', 'Shift+Left takes one character off');
  await page.keyboard.press('End');
  await page.keyboard.press('Control+Shift+ArrowLeft');
  assert.equal(await selected(page), 'line', 'Ctrl+Shift+Left selects the word before');
  await page.keyboard.press('Control+Shift+Home');
  assert.equal(await selected(page), 'One short line', 'Ctrl+Shift+Home selects back to the start');
  // End on a line that wraps stays at the end of that visual line, as the
  // browser's End does (review: a caret made in code could lose its side of
  // the wrap and show at the start of the next line).
  const caretTop = () => page.evaluate(() => Math.round(getSelection().getRangeAt(0).getClientRects()[0]?.top ?? -1));
  await editorOf(page).getByText('word0 word1', { exact: false }).click({ position: { x: 3, y: 5 } });
  await page.keyboard.press('Home');
  const lineTop = await caretTop();
  await page.keyboard.press('End');
  assert.equal(await caretTop(), lineTop, 'End on a wrapped line keeps the caret on that line');
  await page.keyboard.press('Shift+Home');
  assert((await selected(page)).startsWith('word0 ') && !(await selected(page)).includes('word79'), 'Shift+Home selects only the first visual line');
  await editorOf(page).getByText('One short line').click();

  // Across blocks, and the editor holds what the page shows: Bold makes it
  // bold (the toolbar acts on the editor's selection, not the page's).
  await page.keyboard.press('Control+End');
  await page.keyboard.press('Control+Shift+Home');
  assert((await selected(page)).replace(/\s+/g, ' ').startsWith('One short line Second line here word0'), 'Ctrl+Shift+Home selects across blocks');
  await page.keyboard.press('Control+b');
  await editorOf(page).locator('strong', { hasText: 'Second line here' }).waitFor();
  await page.keyboard.press('Control+z');
  await eventually(async () => (await editorOf(page).locator('strong').count()) === 0);

  // The race: End, then Shift+Home before End's render, on a slow machine
  // just after the page opened, when renders come late.
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  const lost = [];
  for (let i = 0; i < 20; i++) {
    await open();
    await page.keyboard.press('End');
    await page.waitForTimeout([30, 40, 50][i % 3]);
    await page.keyboard.press('Shift+Home');
    await page.waitForTimeout(400);
    const got = await selected(page);
    if (got !== 'One short line') lost.push(`try ${i + 1}: ${JSON.stringify(got)}`);
  }
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  assert.deepEqual(lost, [], 'Shift+Home right after End selected the line every time');
});
