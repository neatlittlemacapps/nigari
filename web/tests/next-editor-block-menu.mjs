import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from 'playwright';
import { eventually } from './fixture.mjs';

// Spec 033 T060/T064, the block menu (US3, acceptance 1): opened from the
// handle by pointer and with ⌘/ (Ctrl+/) from the keyboard, it holds Turn
// into, Duplicate, Copy link, Move up and down and Delete; Escape closes it
// with the caret back in the block; each action is undone in one step. On a
// phone it opens from the bar above the keyboard, as a sheet.
//
// The fixture is next-editor.mjs's: set up, stopped, converted with
// `nigari convert-blocks`, started again with the setting. Needs
// web-next/dist built (make build).

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const temp = await mkdtemp(join(tmpdir(), 'nigari-next-block-menu-'));
const data = join(temp, 'data');
const owner = { name: 'Ann Writer', email: 'ann@example.test', password: 'next-editor-test-1' };
let server;
let browser;

async function freePort() {
  const listener = createServer();
  listener.listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const port = listener.address().port;
  await new Promise((done) => listener.close(done));
  return port;
}

const cleanEnv = () => Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('NIGARI_')));

async function start(binary, port, next) {
  const proc = spawn(binary, [], {
    env: { ...cleanEnv(), NIGARI_DATA: data, NIGARI_ADDR: `127.0.0.1:${port}`, ...(next ? { NIGARI_NEXT: '1' } : {}) },
    stdio: 'ignore',
  });
  await eventually(async () => {
    if (proc.exitCode !== null) throw new Error('Test server exited before becoming ready');
    try { return (await fetch(`http://127.0.0.1:${port}/api/health`)).ok; } catch { return false; }
  });
  return proc;
}

async function stop(proc) {
  if (!proc || proc.exitCode !== null) return;
  const exited = once(proc, 'exit');
  proc.kill('SIGTERM');
  const timer = setTimeout(() => proc.kill('SIGKILL'), 2000);
  await exited;
  clearTimeout(timer);
}

async function signIn(context, base, who) {
  const page = await context.newPage();
  await page.goto(base);
  await page.getByLabel('Email').fill(who.email);
  await page.getByLabel('Password').fill(who.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('heading', { name: 'Pages' }).waitFor();
  return page;
}

const editorOf = (page) => page.getByLabel('Page text', { exact: true });

/** The caret on the last block, from the keyboard: focused, not clicked,
 *  as a click in the middle could land in a block's own field. */
async function toEnd(page) {
  await editorOf(page).focus();
  await page.keyboard.press('Control+End');
}

const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';

try {
  const binary = join(temp, process.platform === 'win32' ? 'nigari.exe' : 'nigari');
  const build = spawnSync(process.env.GO_BINARY || 'go', ['build', '-o', binary, '.'], { cwd: root, encoding: 'utf8' });
  assert.equal(build.status, 0, build.stderr || String(build.error || 'Build failed'));
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;

  server = await start(binary, port, false);
  const setup = await fetch(`${base}/api/setup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: base },
    body: JSON.stringify(owner),
  });
  assert(setup.ok, `setup: HTTP ${setup.status}`);
  await stop(server);
  const convert = spawnSync(binary, ['convert-blocks'], { env: { ...cleanEnv(), NIGARI_DATA: data }, encoding: 'utf8' });
  assert.equal(convert.status, 0, convert.stderr || convert.stdout);
  server = await start(binary, port, true);

  browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {}) });
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, locale: 'en-US', permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await signIn(ctx, base, owner);
  const api = async (method, path, body) => {
    const res = await ctx.request.fetch(base + path, { method, data: body, headers: { Origin: base } });
    assert(res.ok(), `${method} ${path}: HTTP ${res.status()} ${await res.text()}`);
    return res.headers()['content-type']?.includes('json') ? res.json() : res.text();
  };

  const workspace = (await api('GET', '/api/workspaces'))[0];
  const doc = await api('POST', '/api/pages', { title: 'Plans', workspaceId: workspace.id });
  await api('PATCH', `/api/pages/${doc.id}`, {
    content: {
      format: 'plate',
      blocks: [
        { type: 'p', id: 'one', children: [{ text: 'First line' }] },
        { type: 'p', id: 'two', children: [{ text: 'Second line' }] },
        { type: 'p', id: 'three', children: [{ text: 'Third line' }] },
      ],
    },
  });
  // The stored blocks' texts, in order, once the autosave has them.
  const stored = async () => (await api('GET', `/api/pages/${doc.id}`)).content.blocks.map((b) => b.children.map((c) => c.text ?? '').join(''));
  const shown = async () => (await editorOf(page).locator(':scope > *').allInnerTexts()).map((s) => s.trim()).filter(Boolean);
  const menu = () => page.getByRole('menu', { name: 'Block menu' });
  const undo = () => page.keyboard.press(`${MOD}+z`);
  // Focus returns to the text a frame after the menu closes; a key pressed
  // before that would reach nothing.
  const gripOf = (pg, text) => editorOf(pg).locator('div.relative', { hasText: text }).last().getByRole('button', { name: 'Block menu' });
  const backInText = () => eventually(() => page.evaluate(() => document.activeElement?.getAttribute('aria-label') === 'Page text'));

  await page.goto(`${base}/p/${doc.id}`);
  await editorOf(page).waitFor();

  // ---- By pointer: hover the second line, its grip opens the menu.
  const second = editorOf(page).getByText('Second line');
  await second.hover();
  const grip = page.getByRole('button', { name: 'Block menu' }).filter({ visible: true });
  assert.equal(await grip.count(), 1, 'one grip shows, beside the hovered block');
  await grip.click();
  await menu().waitFor();
  for (const name of ['Turn into', 'Duplicate', 'Copy link', 'Move up', 'Move down', 'Delete']) {
    assert.equal(await menu().getByRole('menuitem', { name }).count(), 1, `the menu has ${name}`);
  }
  // Move up: one step, and one undo takes it back.
  await menu().getByRole('menuitem', { name: 'Move up' }).click();
  await eventually(async () => JSON.stringify(await shown()) === JSON.stringify(['Second line', 'First line', 'Third line']));
  await undo();
  await eventually(async () => JSON.stringify(await shown()) === JSON.stringify(['First line', 'Second line', 'Third line']));

  // Turn into a heading from the submenu. The pointer leaves and comes back:
  // the undo drew the block again under a pointer that had not moved.
  await page.mouse.move(0, 0);
  await second.hover();
  // The caret's block keeps its handle too (mockup C1): take the grip
  // beside the hovered block.
  await editorOf(page).locator('div.relative', { hasText: 'Second line' }).getByRole('button', { name: 'Block menu' }).click();
  await menu().getByRole('menuitem', { name: 'Turn into' }).click();
  await page.getByRole('menuitem', { name: 'Heading 2' }).click();
  await editorOf(page).locator('h2', { hasText: 'Second line' }).waitFor();
  await undo();
  await editorOf(page).locator('p', { hasText: 'Second line' }).waitFor();

  // A press outside the menu closes it and leaves focus where it went: the
  // caret is not pulled back into the text (T060's review).
  await editorOf(page).getByText('Second line', { exact: true }).click();
  await page.keyboard.press(`${MOD}+/`);
  await menu().waitFor();
  await page.mouse.click(600, 18);
  await eventually(async () => (await menu().count()) === 0);
  await page.waitForTimeout(100);
  assert.notEqual(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Page text', 'a press outside keeps focus out of the text');

  // ---- By keyboard: ⌘/ on the caret's block, Escape back to the text.
  await editorOf(page).getByText('Third line').click();
  await page.keyboard.press('End');
  // Slate has the caret once the line's handle shows (the caret's block
  // keeps one): a click reaches Slate's selection up to 100 ms later.
  await page.mouse.move(0, 0);
  await gripOf(page, 'Third line').waitFor();
  await page.keyboard.press(`${MOD}+/`);
  await menu().waitFor();
  await eventually(() => menu().evaluate((m) => m.contains(document.activeElement)));
  await page.keyboard.press('Escape');
  await eventually(async () => (await menu().count()) === 0);
  await backInText();
  await page.keyboard.type('!');
  // Typed into the block the menu was opened on: the caret came back there.
  await eventually(async () => /^Third.*!.*line$|^Third line!$/.test((await shown())[2] ?? ''));
  await page.keyboard.press('Backspace');
  await eventually(async () => (await shown())[2] === 'Third line');

  // Duplicate from the keyboard, inside the menu: arrows to it, Enter.
  await page.keyboard.press(`${MOD}+/`);
  await menu().waitFor();
  await menu().getByRole('menuitem', { name: 'Duplicate' }).focus();
  await page.keyboard.press('Enter');
  await eventually(async () => JSON.stringify(await shown()) === JSON.stringify(['First line', 'Second line', 'Third line', 'Third line']));
  await backInText();
  await undo();
  await eventually(async () => (await shown()).length === 3);

  // Copy link: the page's address with the block's id.
  await page.keyboard.press(`${MOD}+/`);
  await menu().getByRole('menuitem', { name: 'Copy link' }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  assert.equal(copied, `${base}/p/${doc.id}#three`, 'the link names the block');
  await backInText();

  // Delete, then undo, and the store agrees.
  await page.keyboard.press(`${MOD}+/`);
  await menu().getByRole('menuitem', { name: 'Delete' }).click();
  await eventually(async () => JSON.stringify(await stored()) === JSON.stringify(['First line', 'Second line']));
  await backInText();
  await undo();
  await eventually(async () => JSON.stringify(await stored()) === JSON.stringify(['First line', 'Second line', 'Third line']));

  // ---- Several blocks (T061): a selection across blocks takes each block it
  // touches; the menu acts on all of them, each action one undo.
  const menu3 = () => page.getByRole('menu', { name: 'Menu for 3 blocks' });
  const tinted = () => editorOf(page).locator('[data-selected]').count();
  const storedKinds = async () => (await api('GET', `/api/pages/${doc.id}`)).content.blocks.map((b) => b.listStyleType ?? b.type);
  // Shift-click: from the first line's start to inside the third.
  await editorOf(page).getByText('First line').click();
  await page.keyboard.press('Home');
  await editorOf(page).getByText('Third line').click({ modifiers: ['Shift'] });
  await eventually(async () => (await tinted()) === 3);
  await page.keyboard.press(`${MOD}+/`);
  await menu3().waitFor();
  assert.equal(await menu3().locator('..').getByText('3 blocks', { exact: true }).count(), 1, 'the menu counts the blocks');
  assert.equal(await menu3().getByRole('menuitem', { name: 'Copy link' }).count(), 0, 'Copy link is for one block');
  await menu3().getByRole('menuitem', { name: 'Turn into' }).click();
  await page.getByRole('menuitem', { name: 'To-do' }).click();
  await eventually(async () => JSON.stringify(await storedKinds()) === JSON.stringify(['todo', 'todo', 'todo']));
  await backInText();
  await undo();
  await eventually(async () => JSON.stringify(await storedKinds()) === JSON.stringify(['p', 'p', 'p']));
  // ⌘D duplicates the three after the last of them, in their order.
  await eventually(async () => (await tinted()) === 3);
  await page.keyboard.press(`${MOD}+d`);
  await eventually(async () => JSON.stringify(await shown()) === JSON.stringify(['First line', 'Second line', 'Third line', 'First line', 'Second line', 'Third line']));
  await undo();
  await eventually(async () => (await shown()).length === 3);
  // Shift with the arrows: from the first line's start, two lines down ends
  // at the third line's start, which takes the first two and not the third.
  await editorOf(page).getByText('First line').click();
  await page.keyboard.press('Home');
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Shift+ArrowDown');
  await eventually(async () => (await tinted()) === 2);
  // Dragging across: from inside the first line to inside the third. (A
  // press inside a selection would drag its text, so the caret first.)
  await page.keyboard.press('ArrowLeft');
  await eventually(async () => (await tinted()) === 0);
  const a = await editorOf(page).getByText('First line').boundingBox();
  const c = await editorOf(page).getByText('Third line').boundingBox();
  await page.mouse.move(a.x + 10, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(c.x + 20, c.y + c.height / 2, { steps: 8 });
  await page.mouse.up();
  await eventually(async () => (await tinted()) === 3);
  // The grip of a selected block opens the menu for the whole selection.
  await editorOf(page).locator('div.relative', { hasText: 'Second line' }).hover();
  await editorOf(page).locator('div.relative', { hasText: 'Second line' }).getByRole('button', { name: 'Block menu' }).click();
  await menu3().waitFor();
  await menu3().getByRole('menuitem', { name: 'Delete' }).click();
  // Stored empty (#1382): the guard against a failed seed's empty copy let
  // a page a person had emptied keep its old blocks in the store.
  await eventually(async () => (await editorOf(page).getByText(/^(First|Second|Third) line$/).count()) === 0);
  await eventually(async () => (await stored()).join('') === '');
  await backInText();
  await undo();
  await eventually(async () => JSON.stringify(await shown()) === JSON.stringify(['First line', 'Second line', 'Third line']));
  await eventually(async () => JSON.stringify(await stored()) === JSON.stringify(['First line', 'Second line', 'Third line']));

  // ---- Dragging by the grip (T062): the line shows where the block lands,
  // the drop puts it there, one undo takes it back; into and out of columns.
  // Press the grip of `text`, move in steps to (x, y), and wait there.
  const dragTo = async (pg, text, x, y, rest = 0) => {
    // The pointer comes in from outside, as a person's would, not from where
    // the last drop left it.
    await pg.mouse.move(0, 0);
    await editorOf(pg).getByText(text, { exact: true }).hover();
    const g = await gripOf(pg, text).boundingBox();
    await pg.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
    await pg.mouse.down();
    await pg.mouse.move(x, y, { steps: 12 });
    if (rest) {
      await pg.waitForTimeout(rest);
      await pg.mouse.move(x, y + 1);
    }
  };
  const lineAt = (pg) => pg.locator('[data-drop-line]').evaluateAll((ls) => ls.map((l) => `${l.parentElement.innerText.trim().split('\n')[0]}:${l.dataset.dropLine}`));
  {
    const first = await editorOf(page).getByText('First line', { exact: true }).boundingBox();
    // A caret, not the three blocks the last steps left selected (a
    // selected block's grip drags the whole selection).
    await editorOf(page).getByText('Second line', { exact: true }).click();
    await dragTo(page, 'Third line', first.x + 40, first.y + 2);
    assert.deepEqual(await lineAt(page), ['First line:top'], 'the line shows above the first line');
    assert.equal(await editorOf(page).locator('[data-dragged]').count(), 1, 'the dragged block is dimmed in place');
    await page.mouse.up();
    await eventually(async () => JSON.stringify(await shown()) === JSON.stringify(['Third line', 'First line', 'Second line']));
    assert.equal(await page.locator('[data-drop-line]').count(), 0, 'the line goes with the drop');
    assert.deepEqual((await api('GET', `/api/pages/${doc.id}`)).content.blocks.map((b) => b.id).length, 3);
    await eventually(async () => JSON.stringify((await api('GET', `/api/pages/${doc.id}`)).content.blocks.map((b) => b.id)) === JSON.stringify(['three', 'one', 'two']));
    await editorOf(page).getByText('Second line', { exact: true }).click();
    await undo();
    await eventually(async () => JSON.stringify(await shown()) === JSON.stringify(['First line', 'Second line', 'Third line']));
  }

  // Columns: a page with a layout of two between two lines.
  const cols = await api('POST', '/api/pages', { title: 'Columns', workspaceId: workspace.id });
  const para = (id, text) => ({ type: 'p', id, children: [{ text }] });
  await api('PATCH', `/api/pages/${cols.id}`, {
    content: {
      format: 'plate',
      blocks: [
        para('top', 'Top line'),
        { type: 'column_group', id: 'grid', count: 2, widths: '', children: [{ type: 'column', children: [para('left', 'Left side')] }, { type: 'column', children: [para('right', 'Right side')] }] },
        para('bottom', 'Bottom line'),
      ],
    },
  });
  const layout = async () =>
    (await api('GET', `/api/pages/${cols.id}`)).content.blocks.map((b) => (b.type === 'column_group' ? `[${b.children.map((c) => c.children.map((x) => x.id).join(' ')).join('|')}]` : b.id)).join(' ');
  await page.goto(`${base}/p/${cols.id}`);
  await editorOf(page).waitFor();
  {
    // The gap between columns is the width divider's (web/'s decision of
    // 2026-11-24): a later column's handle stands clear of it, and stays
    // while the pointer crosses the divider to it.
    const right = editorOf(page).getByText('Right side', { exact: true });
    await right.hover();
    // One grip, the hovered block's: the layout draws none of its own
    // (T065's audit found one beside the first column, unreachable under
    // that column's grip).
    await eventually(async () => (await page.getByRole('button', { name: 'Block menu' }).filter({ visible: true }).count()) === 1);
    const r = await right.boundingBox();
    const at = (x) => page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('button,[role=separator]')?.getAttribute('aria-label') ?? null, { x, y: r.y + r.height / 2 });
    assert.equal(await at(r.x - 8), 'Column width', 'the gap is the divider\'s');
    const g = await gripOf(page, 'Right side').boundingBox();
    await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2, { steps: 6 });
    await gripOf(page, 'Right side').click();
    await menu().waitFor();
    await page.keyboard.press('Escape');
    await eventually(async () => (await menu().count()) === 0);
  }
  {
    // Into a column: under its line.
    const left = await editorOf(page).getByText('Left side', { exact: true }).boundingBox();
    await dragTo(page, 'Top line', left.x + 20, left.y + left.height - 2);
    assert.deepEqual(await lineAt(page), ['Left side:bottom'], 'the line shows under the column\'s line');
    await page.mouse.up();
    await eventually(async () => (await layout()) === '[left top|right] bottom');
    // Out of it again, below the layout.
    const bottom = await editorOf(page).getByText('Bottom line', { exact: true }).boundingBox();
    await dragTo(page, 'Top line', bottom.x + 40, bottom.y + bottom.height - 2);
    await page.mouse.up();
    await eventually(async () => (await layout()) === '[left|right] bottom top');
    // A new column: rest at the layout's right edge.
    const right = await editorOf(page).getByText('Right side', { exact: true }).locator('xpath=ancestor::*[@data-slate-node="element"][2]').boundingBox();
    await dragTo(page, 'Bottom line', right.x + right.width - 4, right.y + 6, 600);
    assert.deepEqual(await lineAt(page), ['Right side:right'], 'after a rest at the edge, the line stands at the column\'s side');
    await page.mouse.up();
    await eventually(async () => (await layout()) === '[left|right|bottom] top');
    // A column emptied by a drag closes; one column left unwraps.
    const topLine = await editorOf(page).getByText('Top line', { exact: true }).boundingBox();
    await dragTo(page, 'Bottom line', topLine.x + 40, topLine.y + topLine.height - 2);
    await page.mouse.up();
    await eventually(async () => (await layout()) === '[left|right] top bottom');
    await dragTo(page, 'Left side', topLine.x + 40, (await editorOf(page).getByText('Bottom line', { exact: true }).boundingBox()).y + 20);
    await page.mouse.up();
    await eventually(async () => (await layout()) === 'right top bottom left');
    await editorOf(page).getByText('Top line', { exact: true }).click();
    await undo();
    await eventually(async () => (await layout()) === '[left|right] top bottom');
  }

  // ---- A phone: no handle; the bar's grip opens the menu as a sheet.
  const phone = await browser.newContext({ ...devices['iPhone 13'], locale: 'en-US' });
  const mobile = await signIn(phone, base, owner);
  await mobile.goto(`${base}/p/${doc.id}`);
  await editorOf(mobile).getByText('First line').click();
  assert.equal(await mobile.getByRole('button', { name: 'Block menu' }).filter({ visible: true }).count(), 1, 'only the bar\'s grip shows on a phone');
  const barGrip = mobile.getByRole('toolbar', { name: 'Text' }).getByRole('button', { name: 'Block menu' });
  const touch = await barGrip.boundingBox();
  await barGrip.click();
  const sheet = mobile.getByRole('dialog', { name: 'Block menu' });
  await sheet.waitFor();
  // A sheet row has the finger height, as the bar's buttons do, not the
  // pointer menu's: 44 px since #1380 (30 px before).
  const row = await sheet.getByRole('menuitem', { name: 'Duplicate' }).boundingBox();
  assert.equal(row.height, touch.height, `a sheet row is ${row.height}px, the bar's buttons ${touch.height}px`);
  assert.equal(row.height, 44, `a sheet row is ${row.height}px, want a finger's 44`);
  await sheet.getByRole('menuitem', { name: 'Turn into' }).click();
  await sheet.getByRole('menuitem', { name: 'Back' }).waitFor();
  await sheet.getByRole('menuitem', { name: 'To-do' }).click();
  await eventually(async () => (await api('GET', `/api/pages/${doc.id}`)).content.blocks[0].listStyleType === 'todo');
  // Opened again, the sheet shows its first rows, not the Turn into list it
  // was closed from (T060's review).
  await eventually(async () => (await sheet.count()) === 0);
  await barGrip.click();
  await sheet.getByRole('menuitem', { name: 'Duplicate' }).waitFor();
  await phone.close();

  console.log('The block menu opens by pointer, by keyboard and on a phone, and each action undoes in one step.');
} finally {
  await browser?.close();
  await stop(server);
  await rm(temp, { recursive: true, force: true });
}
