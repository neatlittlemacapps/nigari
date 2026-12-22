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

  // A jump of two steps to an entry of the page already on screen, with
  // other tabs (code review: the page did not change, so its tabs did not).
  await row.getByRole('button', { name: 'Tab one', exact: true }).click(); // one [one, two]
  await heading('Tab one').waitFor();
  await newTab('Tab three'); // three [one, three, two]
  await row.getByRole('button', { name: 'Tab one', exact: true }).click(); // one [one, three, two]
  await heading('Tab one').waitFor();
  await row.getByRole('button', { name: 'Close tab Tab two' }).click(); // the same entry: one [one, three]
  await eventually(async () => assert.deepEqual(await titles(), ['Tab one', 'Tab three']));
  await page.evaluate(() => history.go(-2));
  await eventually(async () => assert.deepEqual(await titles(), ['Tab one', 'Tab two']));
  assert.equal(await onScreen(), 'Tab one');
  await row.getByRole('button', { name: 'Tab two', exact: true }).click();
  await heading('Tab two').waitFor();

  // Closing the tab on screen opens its neighbour (here the one before).
  await row.getByRole('button', { name: 'Close tab Tab two' }).click();
  await heading('Tab one').waitFor();
  assert.equal(await row.count(), 0, 'one left: no row');
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('nigari-tabs'))), [one]);
  await page.goto(`${base}/p/${two}`);
  await heading('Tab two').waitFor();
  // An address typed in: its page joins the tabs kept.
  await eventually(async () => assert.deepEqual(await titles(), ['Tab one', 'Tab two']));

  // A page sent to the trash loses its tab, once it is not the page on
  // screen: as in web/, that one keeps its tab while it is shown.
  await newTab('Tab three');
  await eventually(async () => assert.deepEqual(await titles(), ['Tab one', 'Tab two', 'Tab three']));
  const trashed = await api.delete(`${base}/api/pages/${three}`);
  assert(trashed.ok(), `trash: HTTP ${trashed.status()}`);
  await page.reload();
  await page.waitForTimeout(500);
  assert.deepEqual(await titles(), ['Tab one', 'Tab two', 'Tab three'], 'the page on screen keeps its tab');
  await row.getByRole('button', { name: 'Tab two', exact: true }).click();
  await heading('Tab two').waitFor();
  await eventually(async () => assert.deepEqual(await titles(), ['Tab one', 'Tab two']));
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('nigari-tabs'))), [one, two]);

  // Deleted for good from the trash: its tab goes too, not left "Untitled".
  const purged = await api.delete(`${base}/api/pages/${one}?permanent=1`);
  assert(purged.ok(), `delete for good (trash first): HTTP ${purged.status()}`);
  await page.goto(`${base}/p/${two}`);
  await heading('Tab two').waitFor();
  await eventually(async () => assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('nigari-tabs'))), [two]));
  assert.equal(await row.count(), 0);

  // A database's row, which the page list leaves out: its tab stays, with
  // its title, once another page is on screen (code review: dropped as gone).
  const books = (await (await api.post(`${base}/api/pages`, { data: { workspaceId: ws.id, title: 'Books', type: 'collection' } })).json()).id;
  const dune = (await (await api.post(`${base}/api/pages`, { data: { workspaceId: ws.id, title: 'Dune', parentId: books } })).json()).id;
  assert(!(await (await api.get(`${base}/api/pages`)).json()).some((p) => p.id === dune), 'the list leaves the row out');
  await page.goto(`${base}/p/${dune}`);
  await heading('Dune').waitFor();
  await newTab('Tab two'); // open already: its tab is picked
  await eventually(async () => assert.deepEqual(await titles(), ['Tab two', 'Dune']));
  await page.reload();
  await heading('Tab two').waitFor();
  await eventually(async () => assert.deepEqual(await titles(), ['Tab two', 'Dune']));
  // Two row tabs: each page asked for once, both answers kept (code
  // review: each answer cancelled the others, which were asked again).
  const emma = (await (await api.post(`${base}/api/pages`, { data: { workspaceId: ws.id, title: 'Emma', parentId: books } })).json()).id;
  await page.evaluate(([a, b, c]) => history.replaceState({ tabs: [a, b, c], active: a }, '', location.href), [two, dune, emma]);
  const asked = [];
  const count = (r) => {
    const m = /\/api\/pages\/([0-9a-f]+)$/.exec(new URL(r.url()).pathname);
    if (r.method() === 'GET' && m && (m[1] === dune || m[1] === emma)) asked.push(m[1]);
  };
  page.on('request', count);
  // Answers apart, as from a slow server: one arrives while the other is
  // still on its way.
  const slow = new RegExp(`/api/pages/${emma}$`);
  await page.route(slow, async (route) => {
    await new Promise((r) => setTimeout(r, 600));
    await route.continue();
  });
  await page.reload();
  await heading('Tab two').waitFor();
  await eventually(async () => assert.deepEqual(await titles(), ['Tab two', 'Dune', 'Emma']));
  await page.waitForTimeout(1500);
  page.off('request', count);
  await page.unroute(slow);
  assert.deepEqual(asked.sort(), [dune, emma].sort(), `each row asked for once: ${asked.length} requests`);
  await row.getByRole('button', { name: 'Close tab Emma' }).click();
  await eventually(async () => assert.deepEqual(await titles(), ['Tab two', 'Dune']));

  // A row renamed while on screen: once left, its tab is asked for again
  // and shows the new title (code review: the first answer was kept).
  await row.getByRole('button', { name: 'Dune', exact: true }).click();
  await heading('Dune').waitFor();
  assert((await api.patch(`${base}/api/pages/${dune}`, { data: { title: 'Dune Messiah' } })).ok());
  await row.getByRole('button', { name: 'Tab two', exact: true }).click();
  await heading('Tab two').waitFor();
  await eventually(async () => assert.deepEqual(await titles(), ['Tab two', 'Dune Messiah']));

  // The row sent to the trash: its tab goes (code review: it stayed).
  assert((await api.delete(`${base}/api/pages/${dune}`)).ok());
  await page.reload();
  await heading('Tab two').waitFor();
  await eventually(async () => assert.equal(await row.count(), 0));

  // A window too narrow for the row (the drawer's form): Open in new tab
  // is the browser's again, and Ctrl+Alt+→ moves nowhere unseen.
  const five = await make('Tab five');
  await page.evaluate(([a, b]) => localStorage.setItem('nigari-tabs', JSON.stringify([a, b])), [two, five]);
  await page.setViewportSize({ width: 800, height: 800 });
  // An entry without tabs, as an address typed in: a reload, or the same
  // address again, keeps the entry's own tabs, not these.
  await page.evaluate(() => history.replaceState(null, '', location.href));
  await page.reload();
  await heading('Tab two').waitFor();
  assert.deepEqual(await page.evaluate(() => history.state), { tabs: [two, five], active: two });
  await heading('Tab two').waitFor();
  await page.keyboard.press('Control+Alt+ArrowRight');
  await page.waitForTimeout(300);
  assert.equal(new URL(page.url()).pathname, `/p/${two}`, 'no tab change without the row');
  await page.getByRole('button', { name: 'Open sidebar' }).click();
  const drawerNav = page.getByRole('dialog', { name: 'Sidebar' });
  await drawerNav.getByRole('treeitem', { name: 'Tab two', exact: true }).click({ button: 'right' });
  const [popup] = await Promise.all([context.waitForEvent('page'), page.getByRole('menuitem', { name: 'Open in new tab' }).click()]);
  assert.equal(new URL(popup.url()).pathname, `/p/${two}`, 'a browser tab');
  await popup.close();
  assert.equal(new URL(page.url()).pathname, `/p/${two}`, 'the page stays');
  await page.setViewportSize(desktop.viewport);

  assert.deepEqual(errors, [], 'no page errors');
  await context.close();

  // A phone: the same tabs kept, no row.
  const small = await browser.newContext(phone);
  const mobile = await signIn(small, base, owner);
  const four = (await (await small.request.post(`${base}/api/pages`, { data: { workspaceId: ws.id, title: 'Tab four' } })).json()).id;
  await mobile.evaluate(([a, b]) => localStorage.setItem('nigari-tabs', JSON.stringify([a, b])), [four, two]);
  await mobile.goto(`${base}/p/${two}`);
  await mobile.getByRole('heading', { name: 'Tab two', level: 1 }).waitFor();
  assert.equal(await mobile.getByRole('list', { name: 'Open pages' }).count(), 0, 'no tab row on a phone');
  assert.deepEqual(await mobile.evaluate(() => JSON.parse(localStorage.getItem('nigari-tabs'))), [four, two], 'the tabs kept on a phone');
  await small.close();

  // --- Notes mode (US9, T042) ---
  const para = (text) => ({ format: 'plate', blocks: [{ type: 'p', id: 'b1', children: [{ text }] }] });
  const wide = await browser.newContext(desktop);
  const p2 = await signIn(wide, base, owner);
  const note = async (title, tags, text) => {
    const id = (await (await wide.request.post(`${base}/api/pages`, { data: { workspaceId: ws.id, title } })).json()).id;
    const r = await wide.request.patch(`${base}/api/pages/${id}`, { data: { tags, content: para(text) } });
    assert(r.ok(), `note ${title}: HTTP ${r.status()}`);
    return id;
  };
  const garden = await note('Garden plan', ['home'], 'Tomatoes by the fence this year.');
  await note('Pay rent', ['home', 'Money'], 'Before the first of the month.');
  await note('Book list', ['reading'], 'Three to start with.');
  await p2.reload();
  const errs = [];
  p2.on('pageerror', (e) => errs.push(e.message));
  const nav2 = p2.getByRole('navigation', { name: 'Sidebar' });
  const notes = p2.getByRole('list', { name: 'Notes' });
  const person = nav2.getByRole('button', { name: owner.name, exact: true });
  await nav2.waitFor();
  assert.equal(await notes.count(), 0, 'off by default');
  assert.equal(await nav2.getByRole('heading', { name: /^Tags/ }).count(), 0, 'no Tags while off');

  // On from the person's menu: a checkbox item, unticked before.
  await person.click();
  const item = p2.getByRole('menuitemcheckbox', { name: 'Notes mode' });
  assert.equal(await item.getAttribute('aria-checked'), 'false');
  await item.click();
  await notes.waitFor();
  assert.equal(await p2.evaluate(() => localStorage.getItem('nigari-notes-mode')), '1', "kept in web/'s key");
  // Newest first: the last written leads.
  const cards = () => notes.getByRole('link').allInnerTexts();
  assert.match((await cards())[0], /^Book list\nThree to start with\./, 'newest first, with its first line');
  // Between the sidebar and the page: its left edge is the sidebar's right.
  const [side, column] = await Promise.all([nav2.locator('xpath=ancestor::aside').boundingBox(), notes.locator('xpath=ancestor::aside').boundingBox()]);
  assert.equal(Math.round(column.x), Math.round(side.x + side.width), 'the column starts where the sidebar ends');
  assert.equal(Math.round(column.width), Math.round(side.width), 'the column is as wide as the sidebar');
  // The Documents tree goes: the list is the documents.
  assert.equal(await nav2.getByRole('tree', { name: 'Documents' }).count(), 0, 'no Documents tree beside the notes');

  // A tag picked in Tags filters the list; case aside, Money is one tag.
  const homeTag = nav2.getByRole('button', { name: /^#home/i });
  await homeTag.click();
  assert.equal(await homeTag.getAttribute('aria-pressed'), 'true');
  await eventually(async () => assert.deepEqual((await cards()).map((c) => c.split('\n')[0]), ['Pay rent', 'Garden plan']));
  // The older note respelled as Home, now the newest: the row reads #Home
  // and is still the one picked (code review: unpressed while filtering).
  assert((await wide.request.patch(`${base}/api/pages/${garden}`, { data: { tags: ['Home'] } })).ok());
  await p2.evaluate(() => window.dispatchEvent(new Event('focus')));
  await eventually(async () => assert.equal(await nav2.getByRole('button', { name: /^#Home/ }).count(), 1));
  assert.equal(await homeTag.getAttribute('aria-pressed'), 'true', 'still picked under its new spelling');
  await eventually(async () => assert.deepEqual((await cards()).map((c) => c.split('\n')[0]), ['Garden plan', 'Pay rent']));

  // Open a note from it: its page, marked in the list.
  await notes.getByRole('link', { name: /^Garden plan/ }).click();
  await p2.getByRole('heading', { name: 'Garden plan', level: 1 }).waitFor();
  assert.equal(await notes.getByRole('link', { name: /^Garden plan/ }).getAttribute('aria-current'), 'page');
  // Clear filter: all of them again.
  await p2.getByRole('button', { name: 'Clear filter' }).click();
  assert.equal(await homeTag.getAttribute('aria-pressed'), 'false');
  await eventually(async () => assert((await cards()).length >= 3));

  // A reload: still on.
  await p2.reload();
  await notes.waitFor();

  // New page in Notes mode: no title field turned on in the tree, which is
  // not drawn; none comes up when Notes mode goes off (code review).
  await nav2.getByRole('button', { name: 'New page' }).click();
  await eventually(async () => assert.equal((await cards())[0].split('\n')[0], 'Untitled'));

  // Off: the column goes, the tree comes back.
  await person.click();
  await p2.getByRole('menuitemcheckbox', { name: 'Notes mode' }).click();
  await eventually(async () => assert.equal(await notes.count(), 0));
  await nav2.getByRole('tree', { name: 'Documents' }).waitFor();
  assert.equal(await p2.evaluate(() => localStorage.getItem('nigari-notes-mode')), '0');
  assert.equal(await nav2.getByRole('textbox').count(), 0, 'no title field left on from New page');

  // Set as web/ sets it: on here too.
  await p2.evaluate(() => localStorage.setItem('nigari-notes-mode', '1'));
  await p2.reload();
  await notes.waitFor();

  // A window that holds the sidebar but not the column beside the page:
  // the notes go inside the sidebar, which stays, with the tabs (code
  // review: at 960 px the page kept 320 px; then the drawer took the tabs).
  await p2.setViewportSize({ width: 1100, height: 800 });
  await eventually(async () => assert.equal(await nav2.getByRole('list', { name: 'Notes' }).count(), 1));
  assert.equal(await p2.getByRole('button', { name: 'Open sidebar' }).count(), 0, 'no drawer');
  assert.equal(await p2.locator('aside').count(), 1, 'no column beside the sidebar');
  // Folded, the sidebar leaves room for the column.
  await nav2.getByRole('button', { name: 'Hide sidebar' }).click();
  await eventually(async () => assert.equal(await notes.count(), 1));
  const folded = await notes.locator('xpath=ancestor::aside').boundingBox();
  assert.equal(Math.round(folded.x), 0, 'the column at the left edge');
  await p2.getByRole('button', { name: 'Show sidebar' }).click();
  await p2.setViewportSize(desktop.viewport);
  await eventually(async () => assert.equal(await p2.locator('aside').count(), 2));
  assert.deepEqual(errs, [], 'no page errors');
  await wide.close();

  // A phone: the list in the drawer, where the tree was (it goes in Notes
  // mode, as on a desktop), above the Trash; a note opens and the drawer
  // closes.
  const small2 = await browser.newContext(phone);
  const m2 = await signIn(small2, base, owner);
  await m2.evaluate(() => localStorage.setItem('nigari-notes-mode', '1'));
  await m2.reload();
  await m2.getByRole('button', { name: 'Open sidebar' }).click();
  const drawer = m2.getByRole('dialog', { name: 'Sidebar' });
  const inDrawer = drawer.getByRole('list', { name: 'Notes' });
  await inDrawer.waitFor();
  const [listBox, trashBox] = await Promise.all([inDrawer.boundingBox(), drawer.getByRole('button', { name: 'Trash' }).boundingBox()]);
  assert(listBox.y < trashBox.y, 'the notes above the Trash');
  assert.equal(await drawer.getByRole('tree', { name: 'Documents' }).count(), 0, 'no Documents tree');
  await inDrawer.getByRole('link', { name: /^Pay rent/ }).click();
  await m2.getByRole('heading', { name: 'Pay rent', level: 1 }).waitFor();
  await eventually(async () => assert.equal(await drawer.count(), 0));
  await small2.close();
  console.log('next-shell-tabs: ok');
});
