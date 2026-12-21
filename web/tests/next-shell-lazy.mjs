// Parts of the new frontend loaded on demand, when their chunk does not
// arrive (#1465): the person is offline, or a tab was left open over a
// release and asks for a chunk name no longer served. Each part says so,
// and the rest of the app keeps working. Before the fix, the rejected import
// reached the root and React unmounted the whole app: a white screen.
//
// Each case aborts one chunk in a fresh browser context (nothing cached),
// then checks the message and that the sidebar and the page are still there:
//   - the workspace switcher's menu, the person's menu and a page's menu
//     (one chunk, menus-*.js), each said again on the next try;
//   - the trash;
//   - the comments panel;
//   - the editor, which says so in the page's place;
//   - the phone's drawer;
//   - a language's catalogue (saved, and said so).
//
//   node next-shell-lazy.mjs   (needs web-next/dist: cd web-next && npm run build)

import assert from 'node:assert/strict';
import { withNextFixture, signIn } from './fixture.mjs';

const para = (id, text) => ({ type: 'p', id, children: [{ text }] });
const desktop = { viewport: { width: 1280, height: 800 } };
const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

await withNextFixture(async ({ browser, base, owner }) => {
  // The pages, made over the API of a first context.
  const setup = await browser.newContext(desktop);
  await signIn(setup, base, owner);
  const api = setup.request;
  const ws = (await (await api.get(`${base}/api/workspaces`)).json())[0];
  const make = async (title, text) => {
    const made = await (await api.post(`${base}/api/pages`, { data: { workspaceId: ws.id, title } })).json();
    const put = await api.patch(`${base}/api/pages/${made.id}`, { data: { content: { format: 'plate', blocks: [para('b1', text)] } } });
    assert(put.ok(), `write ${title}: HTTP ${put.status()}`);
    return made;
  };
  const alpha = await make('Alpha', 'The first page.');
  const beta = await make('Beta', 'The second page.');
  await setup.close();

  /** A signed-in page whose context never gets the chunk named. */
  const without = async (chunk, options = desktop) => {
    const context = await browser.newContext(options);
    const errors = [];
    await context.route(new RegExp(`/assets/${chunk}-[^/]*\\.js$`), (route) => route.abort());
    const page = await signIn(context, base, owner);
    page.on('pageerror', (e) => errors.push(e.message));
    return { context, page, errors, nav: page.getByRole('navigation', { name: 'Sidebar' }) };
  };
  const heading = (page, name) => page.getByRole('heading', { name, level: 1 });
  const said = (page, text) => page.getByRole('alert').getByText(text, { exact: true });
  /** Still the app: the sidebar, its rows, and the page on screen. */
  const alive = async (page, nav, title) => {
    await heading(page, title).waitFor();
    await nav.getByRole('treeitem', { name: 'Beta', exact: true }).waitFor();
    assert(await page.locator('#root').evaluate((el) => el.childElementCount > 0), 'the app is still mounted');
  };
  const open = async (page, nav, title) => {
    await nav.getByRole('treeitem', { name: title, exact: true }).click();
    await heading(page, title).waitFor();
  };

  // --- The menus: the workspace switcher's, the person's, a page's. Each
  // says so, and says so again on the next try (not a silent nothing).
  {
    const menuFailed = 'The menu could not be loaded. Reload the page and try again.';
    const { context, page, nav, errors } = await without('menus');
    await open(page, nav, 'Alpha');
    await nav.getByRole('button', { name: ws.name, exact: true }).click();
    await said(page, menuFailed).waitFor();
    assert.equal(await page.getByRole('menu').count(), 0, 'no menu is left open');
    await alive(page, nav, 'Alpha');

    // A page opened clears the message (the shell's rule); the next try says it again.
    await open(page, nav, 'Beta');
    assert.equal(await said(page, menuFailed).count(), 0, 'the message went with the page');
    await nav.getByRole('button', { name: ws.name, exact: true }).click();
    await said(page, menuFailed).waitFor();

    await open(page, nav, 'Alpha');
    await nav.getByRole('button', { name: owner.name, exact: true }).click();
    await said(page, menuFailed).waitFor();
    await alive(page, nav, 'Alpha');

    await open(page, nav, 'Beta');
    await nav.getByRole('treeitem', { name: 'Alpha', exact: true }).click({ button: 'right' });
    await said(page, menuFailed).waitFor();
    await alive(page, nav, 'Beta');
    assert.deepEqual(errors, [], 'no uncaught error');
    await context.close();
  }

  // --- The trash.
  {
    const { context, page, nav, errors } = await without('Trash');
    await open(page, nav, 'Alpha');
    await nav.getByRole('button', { name: 'Trash' }).click();
    await said(page, 'The trash could not be loaded. Reload the page and try again.').waitFor();
    assert.equal(await page.getByRole('dialog', { name: 'Trash' }).count(), 0, 'no trash is left open');
    await alive(page, nav, 'Alpha');
    assert.deepEqual(errors, [], 'no uncaught error');
    await context.close();
  }

  // --- The comments panel: the page stays, and keys still type into it.
  {
    const { context, page, nav, errors } = await without('Comments');
    await open(page, nav, 'Alpha');
    await page.getByRole('button', { name: 'Comments' }).click();
    await said(page, 'Comments could not be loaded. Reload the page and try again.').waitFor();
    await alive(page, nav, 'Alpha');
    const text = page.getByLabel('Page text', { exact: true });
    await text.getByText('The first page.').click();
    await page.keyboard.press('End');
    await page.keyboard.type(' Typed.');
    await text.getByText('The first page. Typed.').waitFor();
    assert.deepEqual(errors, [], 'no uncaught error');
    await context.close();
  }

  // --- The editor: said in the page's place, under its heading; another
  // page can still be opened from the sidebar.
  {
    const { context, page, nav, errors } = await without('Editor');
    await page.goto(`${base}/p/${alpha.id}`);
    await said(page, 'The editor could not be loaded. Reload the page and try again.').waitFor();
    await alive(page, nav, 'Alpha');
    // No "Saved" and no comments for a text that is not on screen (audit).
    assert.equal(await page.getByRole('status').count(), 0, 'no save state without an editor');
    assert.equal(await page.getByRole('button', { name: 'Comments' }).count(), 0, 'no comments without an editor');
    await open(page, nav, 'Beta');
    await said(page, 'The editor could not be loaded. Reload the page and try again.').waitFor();
    assert.deepEqual(errors, [], 'no uncaught error');
    await context.close();
  }

  // --- The phone's drawer: ☰ says so, and the page is still there.
  {
    const { context, page, errors } = await without('Drawer', phone);
    await page.goto(`${base}/p/${beta.id}`);
    await heading(page, 'Beta').waitFor();
    await page.getByRole('button', { name: 'Open sidebar' }).click();
    await said(page, 'The sidebar could not be loaded. Reload the page and try again.').waitFor();
    await heading(page, 'Beta').waitFor();
    assert.equal(await page.getByRole('dialog').count(), 0, 'no drawer is left open');
    assert.deepEqual(errors, [], 'no uncaught error');
    await context.close();
  }

  // --- A language whose catalogue does not arrive: saved, and said so; the
  // menu ticks the saved one, and the screen stays in English until a reload.
  {
    const { context, page, nav, errors } = await without('nl');
    await nav.getByRole('button', { name: owner.name, exact: true }).click();
    await page.getByRole('menuitem', { name: 'Language' }).click();
    await page.getByRole('menuitemradio', { name: 'Nederlands' }).click();
    await said(page, 'The language is saved. Reload the page to see it.').waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.lang), 'en', 'still English on screen');
    assert.equal((await (await context.request.get(`${base}/api/me`)).json()).prefs.language, 'nl', 'the account keeps it');
    await nav.getByRole('button', { name: owner.name, exact: true }).click();
    await page.getByRole('menuitem', { name: 'Language' }).click();
    assert.equal(await page.getByRole('menuitemradio', { name: 'Nederlands' }).getAttribute('aria-checked'), 'true', 'the menu ticks the saved one');
    // Back to Automatic for the cases after this one.
    const prefs = (await (await context.request.get(`${base}/api/me`)).json()).prefs;
    await context.request.put(`${base}/api/me/prefs`, { data: { ...prefs, language: '' } });
    assert.deepEqual(errors, [], 'no uncaught error');
    await context.close();
  }

  console.log('next-shell-lazy: menus, trash, comments, editor, drawer and a language each say they did not load; the app stays');
});
