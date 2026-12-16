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

// #1357: on a phone the new editor's text toolbar sits at the bottom of the
// screen and above the on-screen keyboard (owner's C3). It was sticky under
// the text: mid-screen on a short page (its top at y 462 of 664 on an iPhone
// 13), and on iOS behind the keyboard, which shrinks only the visual
// viewport. Headless Chromium raises no keyboard, so the test stands in for
// window.visualViewport and shrinks it as a keyboard does.
//
// The fixture is next-editor.mjs's: set up, stopped, converted with
// `nigari convert-blocks`, started again with the setting. Needs
// web-next/dist built (make build).

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const temp = await mkdtemp(join(tmpdir(), 'nigari-next-phone-bar-'));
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
  const ctx = await browser.newContext({ ...devices['iPhone 13'], locale: 'en-US' });
  // A visual viewport the test can shrink, as the keyboard does on iOS: the
  // layout viewport (innerHeight) stays, the visual one gets shorter.
  await ctx.addInitScript(() => {
    const vv = new EventTarget();
    vv.height = window.innerHeight;
    vv.offsetTop = 0;
    vv.width = window.innerWidth;
    Object.defineProperty(window, 'visualViewport', { get: () => vv });
    window.__keyboard = (px) => {
      vv.height = window.innerHeight - px;
      vv.dispatchEvent(new Event('resize'));
    };
  });
  const page = await signIn(ctx, base, owner);
  const api = async (method, path, body) => {
    const res = await ctx.request.fetch(base + path, { method, data: body, headers: { Origin: base } });
    assert(res.ok(), `${method} ${path}: HTTP ${res.status()} ${await res.text()}`);
    return res.headers()['content-type']?.includes('json') ? res.json() : res.text();
  };
  const workspace = (await api('GET', '/api/workspaces'))[0];
  const doc = await api('POST', '/api/pages', { title: 'Short', workspaceId: workspace.id });
  await api('PATCH', `/api/pages/${doc.id}`, { content: { format: 'plate', blocks: [{ type: 'p', id: 'a', children: [{ text: 'One short line' }] }] } });

  await page.goto(`${base}/p/${doc.id}`);
  await editorOf(page).waitFor();
  await editorOf(page).getByText('One short line').click();
  const bar = page.getByRole('toolbar', { name: 'Text' });
  await bar.waitFor();
  const screen = await page.evaluate(() => window.innerHeight);
  const bottom = async () => {
    const box = await bar.boundingBox();
    return Math.round(box.y + box.height);
  };

  // A short page: the bar is at the bottom of the screen, not under the text.
  assert.equal(await bottom(), screen, `the bar ends at y ${await bottom()}, want the screen's bottom (${screen})`);

  // The keyboard comes up: the bar sits on it.
  await page.evaluate(() => window.__keyboard(300));
  await eventually(async () => (await bottom()) === screen - 300);
  // And goes down again.
  await page.evaluate(() => window.__keyboard(0));
  await eventually(async () => (await bottom()) === screen);

  // Every button is for a finger: 44 x 44 (#1380; they were 30 x 30), and
  // all of them fit in one row on a 360px phone as well as on this 390px one.
  for (const width of [390, 360]) {
    await page.setViewportSize({ width, height: screen });
    const boxes = await bar.getByRole('button').evaluateAll((els) => els.map((el) => {
      const r = el.getBoundingClientRect();
      return { name: el.getAttribute('aria-label'), w: r.width, h: r.height, left: r.left, right: r.right };
    }));
    assert.equal(boxes.length, 7, `${boxes.length} buttons in the bar, want 7`);
    for (const b of boxes) {
      assert.equal(b.h, 44, `${b.name} is ${b.h}px high at ${width}px, want 44`);
      assert.equal(b.w, 44, `${b.name} is ${b.w}px wide at ${width}px, want 44`);
      assert(b.left >= 0 && b.right <= width, `${b.name} runs past the screen at ${width}px: ${b.left}–${b.right}`);
    }
  }
  await page.setViewportSize({ width: 390, height: screen });

  // The bar still works: Bold on a selection. Selected in one step, as a
  // phone's handles do, not with End then Shift+Home: two keys 6 ms apart met
  // slate-react's render from the first, which put its caret back over the
  // second's selection before anything could read it (#1405).
  await editorOf(page).getByText('One short line').selectText();
  await bar.getByRole('button', { name: 'Bold' }).click();
  await editorOf(page).locator('strong', { hasText: 'One short line' }).waitFor();

  // A long page: the line being typed stays clear of the bar when the
  // keyboard comes up under it (review).
  const lines = Array.from({ length: 40 }, (_, i) => ({ type: 'p', id: 'l' + i, children: [{ text: 'Line ' + i }] }));
  const long = await api('POST', '/api/pages', { title: 'Long', workspaceId: workspace.id });
  await api('PATCH', `/api/pages/${long.id}`, { content: { format: 'plate', blocks: lines } });
  await page.goto(`${base}/p/${long.id}`);
  await editorOf(page).waitFor();
  // The last line that is whole on the screen, with the bar not up yet.
  const target = await page.evaluate(() => {
    const ps = [...document.querySelectorAll('[aria-label="Page text"] p')];
    return ps.filter((p) => p.getBoundingClientRect().bottom < window.innerHeight - 20).pop().textContent;
  });
  await editorOf(page).getByText(target, { exact: true }).click();
  await bar.waitFor();
  await page.evaluate(() => window.__keyboard(300));
  await eventually(async () => (await bottom()) === screen - 300);
  await eventually(async () => {
    const line = await editorOf(page).getByText(target, { exact: true }).boundingBox();
    const top = (await bar.boundingBox()).y;
    return line.y + line.height <= top;
  });
  await page.keyboard.press('End');
  await page.keyboard.type(' typed');
  await editorOf(page).getByText(target + ' typed').waitFor();

  console.log('On a phone the text toolbar sits at the bottom of the screen, and above the keyboard.');
} finally {
  await browser?.close();
  await stop(server);
  await rm(temp, { recursive: true, force: true });
}
