// The new frontend's page actions and trash (spec 034, slice 3: T027, T030).
// What a person does to a page from the sidebar: make one and a page inside
// it, rename, drag to the top level, favourite, duplicate, trash the copy,
// each checked in the tree and after a reload. A reader gets no action that
// changes a page; a refused action shows the server's message and changes
// nothing; a drop into a page under the dragged one is refused before it is
// sent. The trash: find a page by search, restore it to its old place (the
// top level when its parent is gone), and Delete forever, cancelled and then
// confirmed.
import assert from 'node:assert/strict';
import { withNextFixture, eventually, signIn } from './fixture.mjs';

const reader = { name: 'Rae Reader', email: 'rae@example.test', password: 'next-shell-actions-2' };

await withNextFixture(async ({ browser, base, owner }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await signIn(context, base, owner);
  const api = context.request;
  const ws = (await (await api.get(`${base}/api/workspaces`)).json())[0];
  const make = async (title, extra = {}) => {
    const res = await api.post(`${base}/api/pages`, { data: { workspaceId: ws.id, title, ...extra } });
    assert(res.ok(), `create ${title}: HTTP ${res.status()}`);
    return res.json();
  };
  const server = async () => (await (await api.get(`${base}/api/pages`)).json()).filter((p) => p.workspaceId === ws.id);
  const byTitle = async (title) => (await server()).filter((p) => p.title === title);

  const alpha = await make('Alpha');
  await make('Beta');
  await make('Inner db', { parentId: alpha.id, type: 'collection' });

  const nav = page.getByRole('navigation', { name: 'Sidebar' });
  const tree = (name) => nav.getByRole('tree', { name, exact: true });
  const item = (name, scope = nav) => scope.getByRole('treeitem', { name, exact: true });
  const row = (name, scope) => item(name, scope).locator('> div');
  const alert = page.getByRole('alert');
  await item('Beta').waitFor();

  // --- New page left as it is: Enter keeps it untitled, not titled with the
  // word the row shows for it (code review: "Untitled" became its title).
  await nav.getByRole('button', { name: 'New page' }).click();
  const field = nav.getByRole('textbox', { name: 'Title' });
  await field.waitFor();
  assert.equal(await field.inputValue(), '', 'an untitled page’s field starts empty');
  assert.equal(await field.getAttribute('placeholder'), 'Untitled');
  const untitled = page.url().split('/p/')[1];
  await page.keyboard.press('Enter');
  await field.waitFor({ state: 'hidden' });
  await page.waitForTimeout(300);
  assert.equal((await server()).find((p) => p.id === untitled).title, '', 'it is still untitled');
  await api.delete(`${base}/api/pages/${untitled}`);

  // --- New page: made, opened, and its title ready to type in its row (T024).
  await nav.getByRole('button', { name: 'New page' }).click();
  const title = nav.getByRole('textbox', { name: 'Title' });
  await title.waitFor();
  assert(await title.evaluate((el) => el === document.activeElement), 'the new page’s title field has the caret');
  await page.keyboard.type('Gamma');
  await page.keyboard.press('Enter');
  await item('Gamma').waitFor();
  await eventually(async () => (await byTitle('Gamma')).length === 1);
  assert.match(page.url(), new RegExp(`/p/${(await byTitle('Gamma'))[0].id}$`), 'the new page is open');
  assert(await item('Gamma').evaluate((el) => el === document.activeElement), 'focus is back on the row');

  // --- The row's +: a page inside, its branch opened.
  await row('Alpha', tree('Documents')).hover();
  await nav.getByRole('button', { name: 'Add a page inside “Alpha”' }).click();
  await title.waitFor();
  await page.keyboard.type('Child');
  await page.keyboard.press('Enter');
  await item('Child').waitFor();
  assert.equal(await item('Alpha', tree('Documents')).getAttribute('aria-expanded'), 'true');
  const child = (await byTitle('Child'))[0];
  assert.equal(child.parentId, alpha.id, 'Child is inside Alpha');

  // --- Rename from the menu, by keyboard: Shift+F10 on the row.
  await item('Child').focus();
  await page.keyboard.press('Shift+F10');
  await page.getByRole('menuitem', { name: 'Rename' }).click();
  await title.waitFor();
  await page.keyboard.type('Kid');
  await page.keyboard.press('Enter');
  await item('Kid').waitFor();
  await eventually(async () => (await byTitle('Kid')).length === 1);
  // Escape keeps the old title.
  await item('Kid').focus();
  await page.keyboard.press('Shift+F10');
  await page.getByRole('menuitem', { name: 'Rename' }).click();
  await title.waitFor();
  await page.keyboard.type('Not this');
  await page.keyboard.press('Escape');
  await item('Kid').waitFor();
  assert.equal((await byTitle('Not this')).length, 0, 'Escape renamed nothing');

  // --- Drag Kid out to the top level, after Beta.
  const beta = row('Beta', tree('Documents'));
  const box = await beta.boundingBox();
  await row('Kid', tree('Documents')).dragTo(beta, { targetPosition: { x: box.width / 2, y: box.height - 2 } });
  await eventually(async () => !(await byTitle('Kid'))[0].parentId);
  const roots = (await server()).filter((p) => !p.parentId && !p.trashed).sort((a, b) => a.position - b.position).map((p) => p.title);
  assert.equal(roots[roots.indexOf('Beta') + 1], 'Kid', `Kid sits after Beta: ${roots}`);

  // --- A drop into a page under the dragged one is refused before it is sent:
  // Alpha onto its own database, which the Collections section shows apart.
  let sent = 0;
  await page.route('**/api/pages/*', (route) => {
    if (route.request().method() === 'PATCH') sent++;
    return route.continue();
  });
  const inner = row('Inner db', tree('Collections'));
  const innerBox = await inner.boundingBox();
  await row('Alpha', tree('Documents')).dragTo(inner, { targetPosition: { x: innerBox.width / 2, y: innerBox.height - 2 } });
  await alert.getByText('A page cannot go inside a page that is under it.').waitFor();
  assert.equal(sent, 0, 'nothing was sent for the refused drop');
  await page.unroute('**/api/pages/*');

  // --- Favourite Beta, from a right-click.
  await row('Beta', tree('Documents')).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Add to favourites' }).click();
  await item('Beta', tree('Favourites')).waitFor();

  // --- Rename from a favourite's menu: the field is in Favourites.
  await item('Beta', tree('Favourites')).focus();
  await page.keyboard.press('Shift+F10');
  await page.getByRole('menuitem', { name: 'Rename' }).click();
  await tree('Favourites').getByRole('textbox', { name: 'Title' }).waitFor();
  assert.equal(await tree('Documents').getByRole('textbox').count(), 0, 'one field, in the tree the menu was opened from');
  await page.keyboard.press('Escape');
  await tree('Favourites').getByRole('textbox').waitFor({ state: 'hidden' });

  // --- Duplicate Beta, then trash the copy.
  await row('Beta', tree('Documents')).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Duplicate' }).click();
  // The server names a duplicate "Copy of …" (server/lifecycle.go).
  await item('Copy of Beta', tree('Documents')).waitFor();
  assert.equal((await byTitle('Copy of Beta')).length, 1, 'Beta was duplicated');
  await row('Copy of Beta', tree('Documents')).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Move to trash' }).click();
  await item('Copy of Beta').waitFor({ state: 'hidden' });
  assert((await byTitle('Copy of Beta'))[0].trashed, 'the copy is in the trash');

  // --- All of it holds after a reload.
  await page.reload();
  await item('Kid').waitFor();
  assert.equal(await item('Beta', tree('Documents')).count(), 1);
  assert.equal(await item('Copy of Beta').count(), 0);
  assert.equal(await item('Beta', tree('Favourites')).count(), 1);
  await item('Gamma').waitFor();

  // --- A refused action says the server's words and changes nothing.
  await page.route('**/api/pages/*', (route) =>
    route.request().method() === 'PATCH' ? route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: 'You may not change this page.' }) }) : route.continue(),
  );
  await item('Gamma').focus();
  await page.keyboard.press('Shift+F10');
  await page.getByRole('menuitem', { name: 'Rename' }).click();
  await title.waitFor();
  await page.keyboard.type('Refused');
  await page.keyboard.press('Enter');
  await alert.getByText('You may not change this page.').waitFor();
  await item('Gamma').waitFor();
  assert.equal((await byTitle('Refused')).length, 0, 'the refused rename changed nothing');
  await page.unroute('**/api/pages/*');

  // --- The trash (T030): trash Kid, find it by search, restore it in place.
  await item('Kid').focus();
  await page.keyboard.press('Shift+F10');
  await page.getByRole('menuitem', { name: 'Move to trash' }).click();
  await eventually(async () => (await item('Kid').count()) === 0);
  await nav.getByRole('button', { name: 'Trash' }).click();
  const trash = page.getByRole('dialog', { name: 'Trash' });
  await trash.waitFor();
  await page.keyboard.type('ki');
  await trash.getByText('Kid', { exact: true }).waitFor();
  assert.match(await trash.innerText(), /Deleted by Ann Writer/, 'who deleted it is said');
  await trash.getByRole('button', { name: 'Restore “Kid”' }).click();
  // The trash stays open for the next; the page behind it is hidden from
  // the accessibility tree while it is (a modal dialog).
  await trash.getByText('Kid', { exact: true }).waitFor({ state: 'hidden' });
  await page.keyboard.press('Escape');
  await item('Kid').waitFor();
  assert(!(await byTitle('Kid'))[0].parentId, 'Kid came back to the top level, where it was');

  // A page whose parent is still in the trash is refused, in the reader's
  // words with the parent's title; once the parent is back, it returns
  // inside it. (A parent gone for good takes its pages with it, ON DELETE
  // CASCADE, so restoreTree's top-level case is the server's to test.)
  const folder = await make('Folder');
  await make('Leaf', { parentId: folder.id });
  await item('Folder').waitFor();
  await item('Folder').press('ArrowRight');
  await item('Leaf').focus();
  await page.keyboard.press('Shift+F10');
  await page.getByRole('menuitem', { name: 'Move to trash' }).click();
  await item('Leaf').waitFor({ state: 'hidden' });
  await item('Folder').focus();
  await page.keyboard.press('Shift+F10');
  await page.getByRole('menuitem', { name: 'Move to trash' }).click();
  await item('Folder').waitFor({ state: 'hidden' });
  await nav.getByRole('button', { name: 'Trash' }).click();
  await trash.getByRole('button', { name: 'Restore “Leaf”' }).click();
  await alert.getByText('Restore “Folder” first: this page belongs inside it, and it is still in the trash.').waitFor();
  await trash.waitFor({ state: 'hidden' });
  await nav.getByRole('button', { name: 'Trash' }).click();
  await trash.getByRole('button', { name: 'Restore “Folder”' }).click();
  await trash.getByRole('button', { name: 'Restore “Leaf”' }).click();
  await trash.getByText('Leaf', { exact: true }).waitFor({ state: 'hidden' });
  await page.keyboard.press('Escape');
  await item('Leaf').waitFor();
  assert.equal((await byTitle('Leaf'))[0].parentId, folder.id, 'Leaf is back inside Folder');

  // Delete forever: Cancel keeps it, confirming deletes it.
  await item('Leaf').focus();
  await page.keyboard.press('Shift+F10');
  await page.getByRole('menuitem', { name: 'Move to trash' }).click();
  await eventually(async () => (await item('Leaf').count()) === 0);
  await nav.getByRole('button', { name: 'Trash' }).click();
  await trash.getByRole('button', { name: 'Delete “Leaf” forever' }).click();
  const ask = page.getByRole('alertdialog', { name: 'Delete “Leaf” forever?' });
  await ask.waitFor();
  assert(await ask.getByRole('button', { name: 'Cancel' }).evaluate((el) => el === document.activeElement), 'Cancel has the focus');
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await ask.waitFor({ state: 'hidden' });
  assert.equal((await byTitle('Leaf')).length, 1, 'Cancel kept it');
  await trash.getByRole('button', { name: 'Delete “Leaf” forever' }).click();
  await ask.getByRole('button', { name: 'Delete forever' }).click();
  await eventually(async () => (await byTitle('Leaf')).length === 0);
  await trash.getByText('Leaf', { exact: true }).waitFor({ state: 'hidden' });
  await page.keyboard.press('Escape');

  // --- A reader: no +, no drag, and only what changes nothing in the menu.
  const made = await api.post(`${base}/api/users`, { data: { ...reader, workspaces: [{ id: ws.id, role: 'viewer' }] } });
  assert(made.ok(), `reader: HTTP ${made.status()}`);
  const ctxR = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const pageR = await signIn(ctxR, base, reader);
  const navR = pageR.getByRole('navigation', { name: 'Sidebar' });
  // The reader starts in a workspace of their own: Alpha's page brings the
  // sidebar to the shared one.
  await pageR.goto(`${base}/p/${alpha.id}`);
  await item('Alpha', navR).waitFor();
  await item('Alpha', navR).locator('> div').hover();
  assert.equal(await navR.getByRole('button', { name: 'Add a page inside “Alpha”' }).count(), 0, 'a reader has no +');
  assert.equal(await item('Alpha', navR).locator('> div').getAttribute('draggable'), 'false', 'a reader cannot drag');
  await item('Alpha', navR).focus();
  await pageR.keyboard.press('Shift+F10');
  const items = await pageR.getByRole('menuitem').allInnerTexts();
  assert.deepEqual(items.map((s) => s.trim()), ['Add to favourites', 'Open in new tab'], `a reader's menu: ${items}`);
  await pageR.keyboard.press('Escape');
  // The trash: the reader sees what is there and cannot restore or delete it.
  await make('Gone');
  const gone = (await byTitle('Gone'))[0];
  await api.delete(`${base}/api/pages/${gone.id}`);
  await navR.getByRole('button', { name: 'Trash' }).click();
  const trashR = pageR.getByRole('dialog', { name: 'Trash' });
  await trashR.getByText('Gone', { exact: true }).waitFor();
  assert.equal(await trashR.getByRole('button', { name: /^(Restore “|Delete “)/ }).count(), 0, 'a reader has no Restore or Delete forever');
  await ctxR.close();

  // --- On a phone, a finger's 44 px (#1380's rule): the trash's buttons beside
  // a long title (the UX audit measured 35) and the rename field (24).
  const ctxP = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const pageP = await signIn(ctxP, base, owner);
  const long = await make('A page with a title long enough to crowd its row in the trash');
  await api.delete(`${base}/api/pages/${long.id}`);
  await pageP.goto(`${base}/p/${alpha.id}`);
  await pageP.getByRole('button', { name: 'Open sidebar' }).click();
  const navP = pageP.getByRole('navigation', { name: 'Sidebar' });
  await navP.getByRole('button', { name: 'Actions for “Alpha”' }).click();
  await pageP.getByRole('menuitem', { name: 'Rename' }).click();
  const fieldP = navP.getByRole('textbox', { name: 'Title' });
  await fieldP.waitFor();
  assert((await fieldP.boundingBox()).height >= 44, `the rename field is ${(await fieldP.boundingBox()).height} px high`);
  await pageP.keyboard.press('Escape');
  await navP.getByRole('button', { name: 'Trash' }).click();
  const trashP = pageP.getByRole('dialog', { name: 'Trash' });
  for (const name of [/^Restore “A page with/, /^Delete “A page with/]) {
    const b = await trashP.getByRole('button', { name }).boundingBox();
    assert(b.width >= 44 && b.height >= 44, `${name}: ${b.width}×${b.height}`);
  }
  await ctxP.close();
  await context.close();
});

console.log('next-shell-actions: ok');
