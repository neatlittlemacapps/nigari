import assert from 'node:assert/strict';
import { nextOwner, withFixture, withNextFixture } from './fixture.mjs';

// A reader opens a page before anybody who may write in it (#1698), in both
// frontends. The reader used to get the role of filling the live document, and
// what a reader sends is dropped: the writer saw an empty page, and what they
// typed was saved over the text. And a reader whose connection was away while
// the writer filled the page must not get the text a second time beside their
// own copy.

const STORED = 'A long text that was here';
const reader = { name: 'Rea Der', email: 'rea@example.test', password: 'reader-first-test-1' };

async function check({ browser, base, login, content, editor, what }) {
  const errors = [];
  const at = async (who) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'en-US' });
    context.setDefaultTimeout(10_000);
    await who(context);
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    return { context, page };
  };
  const ok = async (r) => {
    assert(r.ok(), `HTTP ${r.status()} ${await r.text()}`);
    return r.json();
  };
  const signIn = (who) => async (context) => ok(await context.request.post(`${base}/api/login`, { data: who }));

  const owner = await at(login);
  const api = owner.context.request;
  const ws = (await ok(await api.get(`${base}/api/workspaces`)))[0];
  const plan = await ok(await api.post(`${base}/api/pages`, { data: { workspaceId: ws.id, title: 'Plan' } }));
  await ok(await api.patch(`${base}/api/pages/${plan.id}`, { data: { content } }));
  await ok(await api.post(`${base}/api/users`, { data: { ...reader, workspaces: [{ id: ws.id, role: 'viewer' }] } }));

  const rea = await at(signIn({ email: reader.email, password: reader.password }));
  let away = false;
  const sockets = new Set();
  await rea.page.routeWebSocket(/\/collab\//, (socket) => {
    if (away) return void socket.close({ code: 1001 });
    sockets.add(socket);
    socket.connectToServer();
  });
  await rea.page.goto(`${base}/p/${plan.id}`);
  await rea.page.getByText(STORED).waitFor();

  // The reader's connection goes, as on a train, and the writer comes.
  away = true;
  for (const socket of sockets) await socket.close({ code: 1001 });
  await owner.page.goto(`${base}/p/${plan.id}`);
  const line = owner.page.getByText(STORED);
  await line.waitFor();
  await line.click();
  await owner.page.keyboard.press('End');
  await owner.page.keyboard.type(', and more');
  await owner.page.getByText(`${STORED}, and more`).waitFor();

  away = false;
  await rea.page.getByText(`${STORED}, and more`).waitFor({ timeout: 30_000 });
  const seen = await rea.page.locator(editor).first().innerText();
  assert.equal(seen.split(STORED).length - 1, 1, `${what}: the reader sees the text once, not: ${seen}`);
  // The writer's autosave keeps the text that was there.
  for (let left = 50; ; left--) {
    const body = JSON.stringify((await ok(await api.get(`${base}/api/pages/${plan.id}`))).content);
    if (body.includes(`${STORED}, and more`)) break;
    assert(left > 0, `${what}: stored as ${body}`);
    await new Promise((r) => setTimeout(r, 200));
  }
  assert.deepEqual(errors, [], `${what}: nothing was thrown`);
  await Promise.all([owner.context.close(), rea.context.close()]);
}

await Promise.all([
  withNextFixture(({ browser, base }) =>
    check({
      browser,
      base,
      what: 'the new frontend',
      editor: '[data-slate-editor]',
      content: { format: 'plate', blocks: [{ type: 'p', id: 'a', children: [{ text: STORED }] }] },
      login: (context) => context.request.post(`${base}/api/login`, { data: { email: nextOwner.email, password: nextOwner.password } }),
    }),
  ),
  withFixture(async ({ context, base }) =>
    check({
      browser: context.browser(),
      base,
      what: 'the current frontend',
      editor: '.bn-editor',
      content: [{ id: 'a', type: 'paragraph', props: {}, content: [{ type: 'text', text: STORED, styles: {} }], children: [] }],
      login: async (own) => own.addCookies(await context.cookies()),
    }),
  ),
]);
console.log('ok — reader first: the writer finds the text, the reader gets it once, in both frontends');
