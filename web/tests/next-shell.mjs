// The new frontend's shell (spec 034, slice 2: T015, T019, T021): the
// sidebar's tree in both of a workspace's tree modes, live updates, "/" and
// unknown addresses, the workspace switcher, and the phone's drawer.
//
//   node next-shell.mjs        (needs web-next/dist: cd web-next && npm run build)

import assert from 'node:assert/strict';
import AxeBuilder from '@axe-core/playwright';
import { withNextFixture, eventually } from './fixture.mjs';

const shots = process.env.NEXT_SHELL_SHOTS; // a folder: screenshots for the pull request

await withNextFixture(async ({ browser, base, owner }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByLabel('Email').fill(owner.email);
  await page.getByLabel('Password').fill(owner.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  // No page opened yet on this browser: "/" is the home screen (R7).
  await page.getByRole('heading', { name: 'Home' }).waitFor();

  const api = context.request;
  const ws = (await (await api.get(`${base}/api/workspaces`)).json())[0];
  const make = async (title, extra = {}) => {
    const res = await api.post(`${base}/api/pages`, { data: { workspaceId: ws.id, title, ...extra } });
    assert(res.ok(), `create ${title}: HTTP ${res.status()}`);
    return res.json();
  };
  const plan = await make('Project plan');
  const steps = await make('Milestones', { parentId: plan.id });
  const deep = await make('Week one', { parentId: steps.id });
  await make('Risks', { parentId: plan.id });
  // A database filed under a document, and one at the top (FR-016).
  const inner = await make('Inner tasks', { type: 'collection', parentId: plan.id });
  await make('Tasks', { type: 'collection' });

  const nav = page.getByRole('navigation', { name: 'Sidebar' });
  const item = (name, scope = nav) => scope.getByRole('treeitem', { name, exact: true });
  const tree = (name) => nav.getByRole('tree', { name, exact: true });

  // Made over REST, as an agent would: in the tree without a reload (SC-002).
  const madeAt = Date.now();
  await item('Project plan').waitFor();
  assert(Date.now() - madeAt < 2000, `pages made over REST showed in ${Date.now() - madeAt} ms`);
  await eventually(async () => (await item('Tasks').count()) === 1);

  // Split mode: the database under a document is under Collections, once.
  await item('Project plan').click();
  await page.getByRole('heading', { name: 'Project plan', level: 1 }).waitFor();
  await item('Project plan').press('ArrowRight');
  await item('Risks').waitFor();
  assert.equal(await nav.getByRole('treeitem', { name: 'Inner tasks' }).count(), 1, 'split: the inner database is in one place');
  assert.equal(await item('Inner tasks', tree('Collections')).count(), 1, 'split: it is under Collections');
  assert.match(await nav.getByRole('heading', { name: /^Documents/ }).innerText(), /DOCUMENTS · 5|Documents · 5/i);

  // The keyboard path through the tree: down into the branch, open the
  // next level, Enter opens the deepest page.
  await item('Project plan').focus();
  await page.keyboard.press('ArrowDown'); // Milestones
  await page.keyboard.press('ArrowRight'); // opens it
  await page.keyboard.press('ArrowDown'); // Week one
  await page.keyboard.press('Enter');
  await page.getByRole('heading', { name: 'Week one', level: 1 }).waitFor();
  assert.equal(await item('Week one').getAttribute('aria-current'), 'page', 'the open page is marked');

  // A reload keeps the branches open and the mark (FR-003).
  await page.reload();
  await page.getByRole('heading', { name: 'Week one', level: 1 }).waitFor();
  assert.equal(await item('Project plan').getAttribute('aria-expanded'), 'true');
  assert.equal(await item('Milestones').getAttribute('aria-expanded'), 'true');
  assert.equal(await item('Week one').getAttribute('aria-current'), 'page');
  // Week one is empty, so its hint is on screen for axe to measure (#1459).
  await page.locator('[data-slate-placeholder]').getByText('Type / for blocks').waitFor();
  await noAxeViolations(page, 'the shell, light');
  if (shots) await page.screenshot({ path: `${shots}/shell-1280-light.png` });

  // Safari skips an empty editor on Tab when the hint is not editable; the
  // hint inherits the editor's editability there, as Slate's own does, and in
  // Safari alone (#1461). No WebKit here: Chromium computes the same property,
  // so a Safari user agent shows the rule applies, and this one that it stays
  // off where it would make the hint itself editable.
  const editability = (p) => p.locator('[data-slate-placeholder]').evaluate((el) => getComputedStyle(el).webkitUserModify);
  assert.equal(await editability(page), 'read-only', 'outside Safari the hint stays out of the editable text');
  const safari = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    storageState: await context.storageState(),
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15',
  });
  const inSafari = await safari.newPage();
  await inSafari.goto(page.url());
  await inSafari.locator('[data-slate-placeholder]').getByText('Type / for blocks').waitFor();
  assert.match(await editability(inSafari), /^read-write/, 'in Safari the hint must inherit the editor\'s editability, or Tab skips an empty page');
  await safari.close();

  // A branch closed over the open page stays closed when the tree reloads
  // (the window's focus reloads it; code review: it reopened on its own).
  await item('Project plan').press('ArrowLeft'); // closes Project plan
  assert.equal(await item('Project plan').getAttribute('aria-expanded'), 'false');
  const reloaded = page.waitForResponse((r) => r.url().endsWith('/api/pages'));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await reloaded;
  await page.waitForTimeout(300);
  assert.equal(await item('Project plan').getAttribute('aria-expanded'), 'false', 'a reload of the tree reopened a branch the person closed');

  // A page opened from outside the tree (a link) opens its parents.
  await page.goto(`${base}/p/${deep.id}`);
  await eventually(async () => (await item('Week one').getAttribute('aria-current')) === 'page');

  // A database opens its "later version" screen (FR-010), not an error.
  await item('Tasks').click();
  await page.getByText('This opens in a later version of the new frontend.').waitFor();
  await page.getByRole('heading', { name: 'Tasks', level: 1 }).waitFor();

  // "/" at the start opens the last page opened (FR-012); an unknown address
  // is "/".
  await page.goto(`${base}/p/${steps.id}`);
  await page.getByRole('heading', { name: 'Milestones', level: 1 }).waitFor();
  await page.goto(base);
  await page.waitForURL(`${base}/p/${steps.id}`);
  await page.goto(`${base}/no/such/screen`);
  await page.waitForURL(`${base}/p/${steps.id}`);

  // A rename in another tab shows here without a reload (FR-004).
  const other = await context.newPage();
  await other.goto(`${base}/p/${plan.id}`);
  await other.evaluate(async (id) => {
    const res = await fetch(`/api/pages/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: 'Project plan 2' }) });
    if (!res.ok) throw new Error(`rename: HTTP ${res.status}`);
  }, plan.id);
  const renamedAt = Date.now();
  await item('Project plan 2').waitFor({ timeout: 2000 });
  assert(Date.now() - renamedAt < 2000);
  await other.close();

  // Mixed mode: one tree, the inner database under its document, once.
  assert((await api.patch(`${base}/api/workspaces/${ws.id}`, { data: { treeMode: 'mixed' } })).ok());
  await page.reload();
  await tree('Pages').waitFor();
  assert.equal(await tree('Collections').count(), 0, 'mixed: no Collections section');
  await item('Project plan 2').press('ArrowRight');
  assert.equal(await nav.getByRole('treeitem', { name: 'Inner tasks' }).count(), 1, 'mixed: the inner database is in one place');
  assert.equal(await item('Inner tasks', tree('Pages')).getAttribute('aria-level'), '2', 'mixed: under its document');
  await api.patch(`${base}/api/workspaces/${ws.id}`, { data: { treeMode: '' } });

  // A second workspace (T019): switch, a reload keeps it, a link into the
  // first switches back.
  const second = await (await api.post(`${base}/api/workspaces`, { data: { name: 'Second space' } })).json();
  await page.reload();
  const switcher = nav.getByRole('button', { name: ws.name, exact: true });
  await switcher.click();
  await page.getByRole('menuitemradio', { name: 'Second space' }).click();
  await nav.getByRole('button', { name: 'Second space', exact: true }).waitFor();
  // No page opened there yet: its home screen, never the other one's page.
  await page.getByRole('heading', { name: 'Home' }).waitFor();
  assert.equal(await item('Project plan 2').count(), 0, 'the first workspace\'s pages are gone from the tree');
  await page.reload();
  await nav.getByRole('button', { name: 'Second space', exact: true }).waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem('nigari-ws')), second.id, 'kept where web/ keeps it');
  await page.goto(`${base}/p/${plan.id}`);
  await switcher.waitFor();
  await item('Project plan 2').waitFor();

  // Signed in, the version and Sign out live in the person's menu.
  await nav.getByRole('button', { name: owner.name, exact: true }).click();
  await page.getByText(/Signed in as Ann Writer · Version \S+/).waitFor();
  await page.keyboard.press('Escape');

  // A refused New page is said on the screen and gone with the next try
  // (code review: it was said in the sidebar, hidden when that was folded
  // away or in the phone's closed drawer, and never cleared).
  await page.route('**/api/pages', (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 403, contentType: 'application/json', body: '{"error":"refused"}' }) : r.fallback()));
  await nav.getByRole('button', { name: 'New page', exact: true }).click();
  const refused = page.getByRole('alert');
  await refused.waitFor();
  await page.unroute('**/api/pages');
  await nav.getByRole('button', { name: 'New page', exact: true }).click();
  await page.waitForURL(/\/p\//);
  await refused.waitFor({ state: 'detached' });

  // A refused sign-out closes the menu and is said on the screen.
  await page.route('**/api/logout', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"down"}' }));
  await nav.getByRole('button', { name: owner.name, exact: true }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await page.getByRole('alert').waitFor();
  assert.equal(await page.getByRole('menu').count(), 0, 'the menu is closed');
  await page.unroute('**/api/logout');

  // The sidebar folds away and comes back, kept between visits; focus goes
  // to the button that undoes it (code review: it fell to the body).
  await nav.getByRole('button', { name: 'Hide sidebar' }).focus();
  await page.keyboard.press('Enter');
  await eventually(() => page.evaluate(() => document.activeElement?.getAttribute('aria-label') === 'Show sidebar'));
  await page.keyboard.press('Enter');
  await eventually(() => page.evaluate(() => document.activeElement?.getAttribute('aria-label') === 'Hide sidebar'));
  await nav.getByRole('button', { name: 'Hide sidebar' }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Show sidebar' }).click();
  await nav.waitFor();

  // A narrow window with a mouse gets the drawer, not a sidebar that leaves
  // the page a sliver (code review).
  await page.setViewportSize({ width: 600, height: 800 });
  await page.getByRole('button', { name: 'Open sidebar' }).waitFor();
  assert.equal(await nav.count(), 0, 'no sidebar beside the page at 600 px');
  await page.setViewportSize({ width: 1280, height: 800 });
  await nav.waitFor();

  if (shots) {
    await page.evaluate(() => (document.documentElement.dataset.theme = 'dark'));
    await page.screenshot({ path: `${shots}/shell-1280-dark.png` });
    await page.evaluate(() => delete document.documentElement.dataset.theme);
  }
  await context.close();

  // A phone (T021): ☰ opens the drawer; a row is a finger high; opening a
  // child closes the drawer; Escape and a tap outside close it, focus back
  // on ☰.
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const p = await phone.newPage();
  await p.goto(base);
  await p.getByLabel('Email').fill(owner.email);
  await p.getByLabel('Password').fill(owner.password);
  await p.getByRole('button', { name: 'Sign in' }).click();
  await p.getByRole('heading', { name: 'Home' }).waitFor();
  const burger = p.getByRole('button', { name: 'Open sidebar' });
  const box = await burger.boundingBox();
  assert(box.width >= 44 && box.height >= 44, `☰ is ${box.width}×${box.height}`);
  await burger.tap();
  const drawer = p.getByRole('dialog', { name: 'Sidebar' });
  const row = drawer.getByRole('treeitem', { name: 'Project plan 2', exact: true });
  await row.waitFor();
  const rowBox = await row.locator('div').first().boundingBox();
  assert(rowBox.height >= 44, `a phone row is ${rowBox.height} px high`);
  if (shots) await p.screenshot({ path: `${shots}/drawer-390-light.png` });
  // The chevron opens the branch; the row itself opens the page.
  await row.locator('span[aria-hidden="true"]').first().tap();
  await drawer.getByRole('treeitem', { name: 'Risks', exact: true }).tap();
  await p.getByRole('heading', { name: 'Risks', level: 1 }).waitFor();
  await drawer.waitFor({ state: 'detached' });
  await burger.tap();
  await drawer.waitFor();
  await p.keyboard.press('Escape');
  await drawer.waitFor({ state: 'detached' });
  await eventually(async () => (await burger.evaluate((el) => el === document.activeElement)));
  await burger.tap();
  await drawer.waitFor();
  await p.touchscreen.tap(380, 400); // the strip of page beside the drawer
  await drawer.waitFor({ state: 'detached' });
  // A long title does not squeeze ☰ (ux-ui-audit: it shrank to 20 px wide).
  const long = await (await phone.request.post(`${base}/api/pages`, { data: { workspaceId: ws.id, title: 'A page whose title is far too long to fit on one line of a phone' } })).json();
  await p.goto(`${base}/p/${long.id}`);
  await p.getByRole('heading', { name: /far too long/, level: 1 }).waitFor();
  const squeezed = await burger.boundingBox();
  assert(squeezed.width >= 44, `☰ beside a long title is ${squeezed.width} px wide`);
  if (shots) {
    await p.evaluate(() => (document.documentElement.dataset.theme = 'dark'));
    await burger.tap();
    await drawer.waitFor();
    await p.screenshot({ path: `${shots}/drawer-390-dark.png` });
  }
  await phone.close();
});

async function noAxeViolations(page, what) {
  // The editor's empty-page hint is checked too: Slate faded it under 4.5:1
  // until TextSurface drew it itself (#1459).
  const { violations } = await new AxeBuilder({ page }).analyze();
  assert.deepEqual(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`), [], `axe on ${what}`);
}

console.log('next-shell: ok');
