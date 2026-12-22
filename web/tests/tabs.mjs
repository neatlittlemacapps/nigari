import assert from 'node:assert/strict';
import { eventually, withFixture } from './fixture.mjs';

// Opening a page in a second tab from a collection view. A board card is a
// database ROW, and /api/pages deliberately leaves rows out — so the tab used to
// be kept only while it was active and vanished the moment you looked away.
// ⌘-click has to add it, title it with the row, and let it outlive the switch
// back to the collection's own tab.
await withFixture(async ({ page, api, base, workspace }) => {
  page.setDefaultTimeout(15000);

  const tabs = page.locator('.tab-bar .tab');
  const firstRow = page.locator('.board-card', { hasText: 'First row' });
  const boardTab = page.locator('.view-tab', { hasText: 'Board' });

  await boardTab.click();
  await firstRow.waitFor();
  // One page needs no strip.
  assert.equal(await tabs.count(), 0);

  // ⌘-click a card: a second tab, titled with the row.
  await firstRow.click({ modifiers: ['Meta'] });
  await eventually(async () => (await tabs.count()) === 2);
  await eventually(async () => (await tabs.filter({ hasText: 'First row' }).count()) === 1);

  // Back to the collection: the row's tab stays. Dropping it here is the bug —
  // the row is not in the page list, and the tab strip must keep it anyway.
  // (The collection remounts on its first view, so the board has to be picked
  // again; that is beside the point of the assertion.)
  await tabs.filter({ hasText: 'Option editing test' }).click();
  await boardTab.waitFor();
  assert.equal(await tabs.count(), 2);
  assert.equal(await tabs.filter({ hasText: 'First row' }).count(), 1);

  // The card's ⋯ menu carries the visible entry, under Open in › with the
  // peeks (spec 022, research R6: the card's menu is the row's menu).
  await boardTab.click();
  await firstRow.waitFor();
  await firstRow.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Open in', exact: true }).click();
  await page.getByRole('menuitem', { name: 'New tab', exact: true }).waitFor();
  await page.keyboard.press('Escape');

  // An ordinary click still navigates the active tab instead of adding one.
  // Escape first: an open ui/Menu takes the next click outside it to close.
  await page.keyboard.press('Escape');
  await page.locator('.board-card', { hasText: 'Second row' }).click();
  await eventually(async () => (await tabs.filter({ hasText: 'Second row' }).count()) === 1);
  assert.equal(await tabs.count(), 2);

  // #1472: with no tab on screen (the home screen an empty workspace shows),
  // Ctrl+Alt+← opens the last tab and → the first. ← counted back from -1 and
  // opened the tab before the last. Three tabs, so first, last and the one
  // before the last are three different pages.
  const ids = [];
  for (const title of ['Tab one', 'Tab two', 'Tab three']) {
    ids.push((await api('POST', '/api/pages', { title, workspaceId: workspace.id })).id);
  }
  const empty = await api('POST', '/api/workspaces', { name: 'Empty workspace' });
  for (const [key, title] of [['ArrowLeft', 'Tab three'], ['ArrowRight', 'Tab one']]) {
    await page.evaluate(([ws, open]) => {
      localStorage.setItem('nigari-ws', ws);
      localStorage.setItem('nigari-tabs', open);
      history.replaceState(null, '', '/');
    }, [empty.id, JSON.stringify(ids)]);
    await page.goto(base);
    await page.getByRole('heading', { name: 'No pages yet', exact: true }).waitFor();
    // The starting point: no page on screen, three tabs kept (the strip itself
    // is only drawn beside a page).
    assert.equal(new URL(page.url()).pathname, '/');
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('nigari-tabs'))), ids);
    await page.keyboard.press(`Control+Alt+${key}`);
    const active = page.locator('.tab-bar .tab.active');
    await active.waitFor();
    assert.equal(await active.locator('.tab-title').textContent(), title, `Ctrl+Alt+${key} from home`);
  }
});
