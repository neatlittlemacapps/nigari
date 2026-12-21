// The document tabs of the new frontend (spec 034, US8, T039): on a wide
// screen each page opened stays as a tab above the page, as in web/; the
// tabs are kept between visits and in each history entry, in web/'s shapes,
// so switching frontends keeps them. On a phone there is no tab row.
//
// The rules themselves (which tab a page takes, which opens when one closes)
// are checked by web-next/scripts/check-tabs.mjs; this drives them through
// the shell: the tree, "Open in new tab", the × button, Ctrl+Alt+←/→, a
// reload, Back.
//
//   node next-shell-tabs.mjs   (needs web-next/dist: cd web-next && npm run build)

import assert from 'node:assert/strict';
import { withNextFixture, signIn, eventually as until } from './fixture.mjs';

/** An assertion that holds within a moment (fixture's eventually wants a
 *  true; an assertion throws). */
const eventually = (check) =>
  until(async () => {
    try {
      await check();
      return true;
    } catch {
      return false;
    }
  }).catch(async () => check());

const desktop = { viewport: { width: 1280, height: 800 } };
const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

await withNextFixture(async ({ browser, base, owner }) => {
  const context = await browser.newContext(desktop);
  const page = await signIn(context, base, owner);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const api = context.request;
  const ws = (await (await api.get(`${base}/api/workspaces`)).json())[0];
  const make = async (title) => (await (await api.post(`${base}/api/pages`, { data: { workspaceId: ws.id, title } })).json()).id;
  const one = await make('Tab one');
  const two = await make('Tab two');
  const three = await make('Tab three');
  await page.reload();

  const nav = page.getByRole('navigation', { name: 'Sidebar' });
  const row = page.getByRole('list', { name: 'Open pages' });
  const heading = (name) => page.getByRole('heading', { name, level: 1 });
  const titles = async () => (await row.count()) ? row.getByRole('listitem').allInnerTexts().then((l) => l.map((x) => x.trim())) : [];
  const onScreen = () => row.locator('[aria-current="page"]').innerText();
  const treeOpen = async (title) => {
    await nav.getByRole('treeitem', { name: title, exact: true }).click();
    await heading(title).waitFor();
  };
  const newTab = async (title) => {
    await nav.getByRole('treeitem', { name: title, exact: true }).click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Open in new tab' }).click();
    await heading(title).waitFor();
  };

  // A first page: one tab, no row (one tab is no choice, as in web/).
  await treeOpen('Tab one');
  assert.equal(await row.count(), 0, 'no tab row for a single page');

  // Two more beside it; the tree in place takes the tab on screen, so these
  // come through Open in new tab.
  await newTab('Tab two');
  await newTab('Tab three');
  await eventually(async () => assert.deepEqual(await titles(), ['Tab one', 'Tab two', 'Tab three']));
  assert.equal(await onScreen(), 'Tab three');

  // Back restores the tabs as they were at that step, not the set of now;
  // Forward brings the later set again.
  await page.goBack();
  await heading('Tab two').waitFor();
  await eventually(async () => assert.deepEqual(await titles(), ['Tab one', 'Tab two']));
  await page.goForward();
  await heading('Tab three').waitFor();
  await eventually(async () => assert.deepEqual(await titles(), ['Tab one', 'Tab two', 'Tab three']));

  // A page opened from the tree takes the place of the tab on screen.
  await treeOpen('Tab one');
  assert.deepEqual(await titles(), ['Tab one', 'Tab two', 'Tab three'], 'a page with a tab: its tab, no new one');
  assert.equal(await onScreen(), 'Tab one');

  // Back: the earlier entry, Tab three on screen, the same tabs.
  await page.goBack();
  await heading('Tab three').waitFor();
  await eventually(async () => assert.equal(await onScreen(), 'Tab three'));

  // Close the middle one by its ×, from the keyboard: the page on screen
  // stays, focus goes to the tab in its place.
  await row.getByRole('button', { name: 'Close tab Tab two' }).focus();
  await page.keyboard.press('Enter');
  await eventually(async () => assert.deepEqual(await titles(), ['Tab one', 'Tab three']));
  assert.equal(await onScreen(), 'Tab three', 'closing another tab leaves the page on screen');

  // Ctrl+Alt+→ goes round to the first; ← back.
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('Control+Alt+ArrowRight');
  await heading('Tab one').waitFor();
  await page.keyboard.press('Control+Alt+ArrowLeft');
  await heading('Tab three').waitFor();

  // Kept as web/ keeps them: the ids in nigari-tabs, and the entry's state.
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('nigari-tabs'))), [one, three]);
  assert.deepEqual(await page.evaluate(() => history.state), { tabs: [one, three], active: three });

  // A reload keeps the two and the one on screen.
  await page.reload();
  await heading('Tab three').waitFor();
  await eventually(async () => assert.deepEqual(await titles(), ['Tab one', 'Tab three']));
  assert.equal(await onScreen(), 'Tab three');

  // Back past the close: the entry before it, with the tabs it had then.
  // (The entries before the reload are still the history's; a closed tab
  // replaced its entry, as in web/, so it is no step of its own.)
  await page.goBack(); // Tab one, from Ctrl+Alt+→
  await heading('Tab one').waitFor();
  await page.goBack(); // Tab three, where Tab two was closed
  await heading('Tab three').waitFor();
  await eventually(async () => assert.deepEqual(await titles(), ['Tab one', 'Tab three']));
  await page.goBack(); // Tab two opened in a new tab: two tabs then
  await heading('Tab two').waitFor();
  await eventually(async () => assert.deepEqual(await titles(), ['Tab one', 'Tab two']));
  assert.equal(await onScreen(), 'Tab two');

  // Closing the tab on screen opens its neighbour (here the one before).
  await row.getByRole('button', { name: 'Close tab Tab two' }).click();
  await heading('Tab one').waitFor();
  assert.equal(await row.count(), 0, 'one left: no row');
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('nigari-tabs'))), [one]);
  await page.goto(`${base}/p/${two}`);
  await heading('Tab two').waitFor();
  // An address typed in: its page joins the tabs kept.
  await eventually(async () => assert.deepEqual(await titles(), ['Tab one', 'Tab two']));

  // A page sent to the trash loses its tab.
  await newTab('Tab three');
  await eventually(async () => assert.deepEqual(await titles(), ['Tab one', 'Tab two', 'Tab three']));
  const trashed = await api.delete(`${base}/api/pages/${three}`);
  assert(trashed.ok(), `trash: HTTP ${trashed.status()}`);
  await page.reload();
  await eventually(async () => assert.deepEqual(await titles(), ['Tab one', 'Tab two']));
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('nigari-tabs'))), [one, two]);

  assert.deepEqual(errors, [], 'no page errors');
  await context.close();

  // A phone: the same tabs kept, no row.
  const small = await browser.newContext(phone);
  const mobile = await signIn(small, base, owner);
  await mobile.evaluate(([a, b]) => localStorage.setItem('nigari-tabs', JSON.stringify([a, b])), [one, two]);
  await mobile.goto(`${base}/p/${two}`);
  await mobile.getByRole('heading', { name: 'Tab two', level: 1 }).waitFor();
  assert.equal(await mobile.getByRole('list', { name: 'Open pages' }).count(), 0, 'no tab row on a phone');
  assert.deepEqual(await mobile.evaluate(() => JSON.parse(localStorage.getItem('nigari-tabs'))), [one, two], 'the tabs kept on a phone');
  await small.close();
  console.log('next-shell-tabs: ok');
});
