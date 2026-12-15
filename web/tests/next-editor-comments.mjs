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

// Spec 033 T072, comments in the new editor (US4; mockup C1–C5, approved
// 2026-12-15): Comment in the block menu opens the panel at the block's
// group with the box focused; the comment is stored on the block and its
// mark shows beside it; Turn into keeps the comment on the block (the id
// stays); resolving hides it behind "Show 1 resolved"; the top bar's button
// opens the page's own box; on a phone the panel is a sheet.
//
// The fixture is next-editor.mjs's: set up, stopped, converted with
// `nigari convert-blocks`, started again with the setting. Needs
// web-next/dist built (make build).

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const temp = await mkdtemp(join(tmpdir(), 'nigari-next-comments-'));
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
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-US' });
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
  const stored = async () => (await api('GET', `/api/pages/${doc.id}/comments`)).map((c) => `${c.blockId}:${c.body}${c.resolvedAt ? ' (resolved)' : ''}`);
  const panel = () => page.getByRole('complementary', { name: 'Comments' });
  const blockOf = (pg, text) => editorOf(pg).locator('[data-comment-block]', { hasText: text });

  await page.goto(`${base}/p/${doc.id}`);
  await editorOf(page).waitFor();
  assert.equal(await panel().count(), 0, 'the panel starts closed');

  // ---- Comment from the block menu (C4): the panel opens at the block's
  // group, the box has focus, and the block is tinted with its group.
  await editorOf(page).getByText('Second line').hover();
  await blockOf(page, 'Second line').getByRole('button', { name: 'Block menu' }).click();
  await page.getByRole('menu', { name: 'Block menu' }).getByRole('menuitem', { name: 'Comment' }).click();
  await panel().waitFor();
  const box = panel().getByRole('textbox', { name: 'Comment on this block' });
  await eventually(() => box.evaluate((el) => el === document.activeElement));
  assert.equal(await blockOf(page, 'Second line').getAttribute('data-selected'), 'true', 'the block shares its group\'s tint');
  // The page makes room for the panel: the text stays clear of it.
  const aside = await panel().boundingBox();
  const text = await editorOf(page).boundingBox();
  assert(text.x + text.width <= aside.x, `the page (to ${text.x + text.width}px) stays left of the panel (from ${aside.x}px)`);
  await page.keyboard.type('Check this');
  await page.keyboard.press('Control+Enter');
  await eventually(async () => JSON.stringify(await stored()) === JSON.stringify(['two:Check this']));
  await panel().getByText('Check this').waitFor();
  assert.equal(await box.inputValue(), '', 'the box empties once sent');

  // ---- The mark (C3) and the top bar's count.
  const mark = blockOf(page, 'Second line').getByRole('button', { name: '1 comment' });
  await mark.waitFor();
  await page.getByRole('button', { name: 'Comments, 1 open' }).waitFor();
  // The mark does not get in the way of the block's text: End and
  // Shift+Home select it, and ⌘B bolds it.
  await editorOf(page).getByText('Second line').click();
  // Slate has the caret once the line's handle shows (the caret's block
  // keeps one), as in next-editor-block-menu.mjs.
  await page.mouse.move(0, 0);
  await blockOf(page, 'Second line').getByRole('button', { name: 'Block menu' }).waitFor();
  await page.keyboard.press('End');
  await page.keyboard.press('Shift+Home');
  // Slate takes the selection from the page a moment later; its toolbar
  // shows once it has.
  await page.getByRole('toolbar', { name: 'Text' }).waitFor();
  await page.keyboard.press('Control+b');
  await editorOf(page).locator('strong', { hasText: 'Second line' }).waitFor();
  await page.keyboard.press('Control+b');
  await eventually(async () => (await editorOf(page).locator('strong').count()) === 0);

  // ---- Turn into keeps the comment on the block: the block's id stays.
  await page.getByRole('button', { name: 'Close comments' }).click();
  await eventually(async () => (await panel().count()) === 0);
  await editorOf(page).getByText('Second line').hover();
  await blockOf(page, 'Second line').getByRole('button', { name: 'Block menu' }).click();
  await page.getByRole('menu', { name: 'Block menu' }).getByRole('menuitem', { name: 'Turn into' }).click();
  await page.getByRole('menuitem', { name: 'Heading 2' }).click();
  await editorOf(page).locator('h2', { hasText: 'Second line' }).waitFor();
  await eventually(async () => (await api('GET', `/api/pages/${doc.id}`)).content.blocks[1].type === 'h2');
  assert.equal((await api('GET', `/api/pages/${doc.id}`)).content.blocks[1].id, 'two', 'the heading keeps the block\'s id');
  await blockOf(page, 'Second line').getByRole('button', { name: '1 comment' }).waitFor();

  // ---- The mark opens the panel at its group; the group's head names the block.
  await blockOf(page, 'Second line').getByRole('button', { name: '1 comment' }).click();
  await panel().waitFor();
  const group = panel().getByRole('region', { name: '“Second line”' });
  await group.waitFor();

  // ---- Resolve (C3): the comment hides, the mark goes, "Show 1 resolved"
  // brings it back.
  await group.getByRole('button', { name: 'Resolve' }).click();
  await eventually(async () => JSON.stringify(await stored()) === JSON.stringify(['two:Check this (resolved)']));
  await eventually(async () => (await panel().getByText('Check this').count()) === 0);
  await eventually(async () => (await blockOf(page, 'Second line').getByRole('button', { name: /comment/ }).count()) === 0);
  await page.getByRole('button', { name: 'Comments', exact: true }).waitFor();
  await panel().getByRole('button', { name: 'Show 1 resolved' }).click();
  await panel().getByText('Check this').waitFor();
  await panel().getByRole('button', { name: 'Reopen' }).click();
  await eventually(async () => JSON.stringify(await stored()) === JSON.stringify(['two:Check this']));

  // ---- A reaction, from the picker, read out by name.
  await panel().getByRole('button', { name: 'React' }).click();
  await page.getByRole('menuitem', { name: 'Heart' }).click();
  await panel().getByRole('button', { name: 'Heart: 1' }).waitFor();
  await eventually(async () => (await api('GET', `/api/pages/${doc.id}/comments`))[0].reactions.some((r) => r.reaction === 'heart' && r.mine));

  // ---- The top bar's button opens the page's own box (C1), first in order.
  await page.getByRole('button', { name: 'Close comments' }).click();
  await eventually(async () => (await panel().count()) === 0);
  await page.getByRole('button', { name: 'Comments, 1 open' }).click();
  const pageBox = panel().getByRole('textbox', { name: 'Comment on the page' });
  await eventually(() => pageBox.evaluate((el) => el === document.activeElement));
  await page.keyboard.type('About the whole page');
  await panel().getByRole('button', { name: 'Send' }).click();
  await eventually(async () => JSON.stringify(await stored()) === JSON.stringify(['two:Check this', ':About the whole page']));
  // The page's comments come first, then by block (C2).
  const heads = () => panel().locator('section').evaluateAll((s) => s.map((x) => x.getAttribute('aria-label')).join(' / '));
  await eventually(async () => (await heads()) === 'On the page / “Second line”');

  // ---- A comment being written stays when focus moves on (code review):
  // the block's box keeps its text while the page's box is used.
  await editorOf(page).getByText('Third line').hover();
  await blockOf(page, 'Third line').getByRole('button', { name: 'Block menu' }).click();
  await page.getByRole('menu', { name: 'Block menu' }).getByRole('menuitem', { name: 'Comment' }).click();
  const thirdBox = panel().getByRole('region', { name: '“Third line”' }).getByRole('textbox', { name: 'Comment on this block' });
  await eventually(() => thirdBox.evaluate((el) => el === document.activeElement));
  await page.keyboard.type('Half a thought');
  await panel().getByRole('textbox', { name: 'Comment on the page' }).click();
  assert.equal(await thirdBox.inputValue(), 'Half a thought', 'the draft stays in its box');
  await thirdBox.fill('');
  await eventually(async () => (await panel().getByRole('region', { name: '“Third line”' }).count()) === 0);

  // ---- Edit and delete are the author's; the edit leaves "edited".
  await panel().getByRole('button', { name: 'Edit' }).first().click();
  const editBox = panel().getByRole('textbox', { name: 'Edit the comment' });
  await editBox.fill('About this page');
  await panel().getByRole('button', { name: 'Save' }).click();
  await panel().getByText('About this page').waitFor();
  await panel().getByRole('button', { name: 'edited' }).click();
  await panel().getByRole('list', { name: 'Earlier texts' }).getByText(/About the whole page/).waitFor();
  await panel().getByRole('region', { name: 'On the page' }).getByRole('button', { name: 'Delete' }).click();
  await eventually(async () => JSON.stringify(await stored()) === JSON.stringify(['two:Check this']));

  // ---- A comment on a block that is gone goes to the last group (C2).
  await api('POST', `/api/pages/${doc.id}/comments`, { body: 'On something gone', blockId: 'nowhere' });
  await page.reload();
  await editorOf(page).waitFor();
  await page.getByRole('button', { name: 'Comments, 2 open' }).click();
  await panel().getByRole('region', { name: 'On a removed block' }).getByText('On something gone').waitFor();

  // ---- A phone: the panel is a sheet.
  const phone = await browser.newContext({ ...devices['iPhone 13'], locale: 'en-US' });
  const mobile = await signIn(phone, base, owner);
  await mobile.goto(`${base}/p/${doc.id}`);
  await editorOf(mobile).waitFor();
  await mobile.getByRole('button', { name: 'Comments, 2 open' }).click();
  const sheet = mobile.getByRole('dialog', { name: 'Comments' });
  await sheet.waitFor();
  await sheet.getByText('Check this').waitFor();
  await mobile.keyboard.press('Escape');
  await eventually(async () => (await sheet.count()) === 0);
  // The mark is there on a phone too, and opens the sheet at its group.
  await blockOf(mobile, 'Second line').getByRole('button', { name: '1 comment' }).click();
  await sheet.getByRole('region', { name: '“Second line”' }).waitFor();
  await mobile.keyboard.press('Escape');
  await eventually(async () => (await sheet.count()) === 0);
  // Bold from the phone's bar on the commented block (the same selection).
  await editorOf(mobile).getByText('Second line').click();
  await mobile.getByRole('toolbar', { name: 'Text' }).waitFor();
  await mobile.keyboard.press('End');
  await mobile.keyboard.press('Shift+Home');
  // Slate takes the selection from the page a moment later, and the bar
  // shows no sign of it (the desktop's floating toolbar does).
  await mobile.waitForTimeout(300);
  await mobile.getByRole('toolbar', { name: 'Text' }).getByRole('button', { name: 'Bold' }).click();
  await editorOf(mobile).locator('strong', { hasText: 'Second line' }).waitFor();
  await phone.close();

  console.log('next-editor-comments: ok');
} finally {
  await browser?.close();
  await stop(server);
  await rm(temp, { recursive: true, force: true });
}
