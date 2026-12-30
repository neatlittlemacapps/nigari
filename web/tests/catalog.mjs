import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createServer } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { AxeBuilder } from '@axe-core/playwright';
import { eventually } from './fixture.mjs';

// The component catalogue (web/catalog.html), checked the three ways spec 001
// promises (FR-013, US2):
//
//   1. Each section, in light and dark, looks as it did in the reference shots
//      (see below). A difference is reported, not failed: it may be the
//      change the pull request is for.
//   2. axe finds no serious or critical violation, in either theme, with the
//      dialogs closed and open.
//      Both again at a phone's width (390 px), where nothing may be wider
//      than the screen: the trash's rows lost when a page was deleted there
//      and only there (#1474), and a screen's audit is a late place to find it.
//   3. The keyboard does what the contract says: arrows, typeahead and Escape
//      in Select; focus trapped in a dialog and returned on close; Cancel first
//      in a destructive AlertDialog, which an outside click does not close;
//      Space on Checkbox and Switch; a disabled Button ignores a click.
//
// Before the components, 24 dialogs and the menus each re-decided focus and
// keys, and only two exposed a menu role. A check that runs on every component
// is the only way that stays fixed.
//
// The catalogue is served by Vite from web/ (it needs web/node_modules), with
// no backend: it renders on tokens.css alone.
//
// Reference shots are never committed. Shots taken on one machine never match
// another's: CI's runner draws text differently enough that every section
// differed by about a thousand pixels from shots taken elsewhere, with nothing
// changed. So the reference is drawn on the same machine, just before:
//
//   UPDATE_BASELINES=1 node catalog.mjs      # draw the reference (before a change)
//   node catalog.mjs                         # compare (after it)
//
// CI does the same with main: it draws the base branch's catalogue
// (CATALOG_WEB=<base>/web), then compares the pull request's against it.
// CATALOG_BASELINES says where the reference lives (default: a temp dir).
// CATALOG_SHOTS_ONLY=1 takes the shots and skips axe and the keyboard.
//
// The new frontend has a catalogue of its own (spec 032, research R6), drawn
// and checked by this same script: `node catalog.mjs ../../web-next`, or
// CATALOG_WEB=<path>/web-next. Its sections, shots and axe run as here; the
// dialogs, panels and keyboard steps below are web/'s components, so for
// web-next the keyboard part is its own (its Button and Field). Its reference
// shots live in a folder of their own beside web/'s.

const folder = process.argv[2] ?? process.env.CATALOG_WEB;
const web = folder ? resolve(folder) : resolve(dirname(fileURLToPath(import.meta.url)), '..');
// Told by the package the folder holds, not the folder's name (a worktree may
// be called anything) nor a file both may have (web/src/theme.css exists too,
// and once sent web/'s run down web-next's steps).
const next = JSON.parse(readFileSync(join(web, 'package.json'), 'utf8')).name === 'nigari-web-next';
const baselines = join(process.env.CATALOG_BASELINES ?? join(tmpdir(), 'nigari-catalog-baselines'), next ? 'web-next' : '');
const update = process.env.UPDATE_BASELINES === '1';
const shotsOnly = process.env.CATALOG_SHOTS_ONLY === '1';
const changes = [];
// Pixels a shot may differ by after the anti-aliasing allowance in
// changedPixels. A count, not a share: two recoloured 14px checkboxes are
// 0.3% of their section, and a share let them through.
const MAX_CHANGED = 25;
const DESKTOP = { width: 1000, height: 900 };
const PHONE = { width: 390, height: 844 };

const listener = createServer();
listener.listen(0, '127.0.0.1');
await once(listener, 'listening');
const port = listener.address().port;
await new Promise((r) => listener.close(r));

const vite = spawn(join(web, 'node_modules/.bin/vite'), ['--config', 'vite.catalog.config.ts', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], {
  cwd: web,
  env: { ...process.env, CI: '1' },
  stdio: 'ignore',
});
const base = `http://127.0.0.1:${port}/catalog.html`;
let browser;
const failures = [];

try {
  await eventually(async () => {
    if (vite.exitCode !== null) throw new Error('Vite exited before serving the catalogue');
    try {
      return (await fetch(base)).ok;
    } catch {
      return false;
    }
  });
  browser = await chromium.launch({
    headless: true,
    ...(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {}),
  });
  const context = await browser.newContext({ viewport: DESKTOP, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => failures.push(`page error: ${e.message}`));

  // Pixels of two PNGs, compared in the browser itself: no image library.
  async function changedPixels(a, b) {
    return page.evaluate(async ([a, b]) => {
      const load = (b64) =>
        new Promise((ok, fail) => {
          const img = new Image();
          img.onload = () => ok(img);
          img.onerror = fail;
          img.src = 'data:image/png;base64,' + b64;
        });
      const [x, y] = await Promise.all([load(a), load(b)]);
      if (x.width !== y.width || x.height !== y.height) return Infinity;
      const px = (img) => {
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        const g = c.getContext('2d');
        g.drawImage(img, 0, 0);
        return g.getImageData(0, 0, img.width, img.height).data;
      };
      const p = px(x);
      const q = px(y);
      const w = x.width;
      const h = x.height;
      // A pixel counts as changed only when no pixel within one of its place
      // in the other image is close to it. Anti-aliasing on another machine
      // moves edges by a fraction of a pixel; that passes. A new colour, size
      // or spacing moves whole areas; that does not.
      const near = (a, ia, b, ib) =>
        Math.abs(a[ia] - b[ib]) <= 24 && Math.abs(a[ia + 1] - b[ib + 1]) <= 24 && Math.abs(a[ia + 2] - b[ib + 2]) <= 24;
      const matched = (a, b, x0, y0) => {
        const i = (y0 * w + x0) * 4;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x0 + dx;
            const yy = y0 + dy;
            if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
            if (near(a, i, b, (yy * w + xx) * 4)) return true;
          }
        }
        return false;
      };
      let off = 0;
      for (let yy = 0; yy < h; yy++) {
        for (let xx = 0; xx < w; xx++) {
          if (!matched(p, q, xx, yy) || !matched(q, p, xx, yy)) off++;
        }
      }
      return off;
    }, [a.toString('base64'), b.toString('base64')]);
  }

  async function matches(name, shot) {
    const file = join(baselines, `${name}.png`);
    if (update) {
      writeFileSync(file, shot);
      return;
    }
    if (!existsSync(file)) return; // no reference drawn: nothing to compare
    const changed = await changedPixels(readFileSync(file), shot);
    if (changed > MAX_CHANGED) {
      // Outside the repository, so a failed run leaves nothing to commit by
      // mistake; CI uploads this directory.
      const actual = process.env.CATALOG_ACTUAL ?? join(tmpdir(), 'nigari-catalog-actual');
      mkdirSync(actual, { recursive: true });
      writeFileSync(join(actual, `${name}.png`), shot);
      const what = changed === Infinity ? 'a different size than' : `${changed} pixels changed from`;
      changes.push(`${name}: ${what} the reference (this run's shot: ${join(actual, name)}.png)`);
    }
  }

  async function axe(label) {
    const result = await new AxeBuilder({ page }).analyze();
    for (const v of result.violations) {
      if (v.impact === 'serious' || v.impact === 'critical') {
        failures.push(`axe (${label}): ${v.id}: ${v.help} — ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join('; ')}`);
      }
    }
  }

  if (update) mkdirSync(baselines, { recursive: true });

  // At a phone's width first: every section, both themes.
  await page.setViewportSize(PHONE);
  for (const theme of ['light', 'dark']) {
    await page.goto(`${base}?theme=${theme}`);
    await page.locator('[data-section]').first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    for (const section of await page.locator('[data-section]').all()) {
      const id = await section.getAttribute('data-section');
      await matches(`${id}-${theme}-390`, await section.screenshot({ animations: 'disabled' }));
      if (shotsOnly) continue;
      const over = await section.evaluate((el) => Math.round(el.getBoundingClientRect().left + el.scrollWidth - document.documentElement.clientWidth));
      if (over > 0) failures.push(`390 px (${theme}): the ${id} section is ${over} px wider than the screen`);
    }
    if (shotsOnly) continue;
    await axe(`${theme}, 390 px`);
    if (!next) continue;
    // The table's phone form (spec 035, T008): a finger's 44 px on every
    // control, a sub-item says what it is part of, and a property without a
    // value is not there at all.
    const phone = page.getByRole('group', { name: 'Tasks on a phone' });
    for (const el of await page.locator('[data-section="table-stacked"]').locator('button, a, [role=checkbox]:not([data-disabled])').all()) {
      const { height, width } = await el.boundingBox();
      if (height < 44 || width < 44) failures.push(`Table, stacked (${theme}): "${(await el.getAttribute('aria-label')) || (await el.textContent())}" is ${width}×${height} px, below 44`);
    }
    const part = phone.getByRole('listitem').filter({ hasText: 'Contact page' });
    if (!(await part.getByText('Part of Launch the website').count())) failures.push('Table, stacked: a sub-item does not say what it is part of');
    const long = phone.getByRole('listitem').filter({ hasText: 'release notes' });
    if (await long.getByText('Owner', { exact: true }).count()) failures.push('Table, stacked: a property without a value is drawn');
    // The long value stands alone, at the full width; two short ones share it.
    const wide = async (row, name) => (await row.locator('dl > div', { has: page.getByText(name, { exact: true }) }).boundingBox()).width;
    if ((await wide(long, 'Due')) < 1.8 * (await wide(part, 'Status'))) failures.push('Table, stacked: a long value does not get the full width');
    // A card's, a board's and a gallery's (spec 036, T010, T025).
    for (const id of ['card-finger', 'board-finger', 'gallery-finger', 'calendar-finger', 'timeline-finger', 'row-list-finger']) {
      for (const el of await page.locator(`[data-section="${id}"]`).locator('button, a').all()) {
        const { height, width } = await el.boundingBox();
        if (height < 44 || width < 44) failures.push(`${id} (${theme}): "${(await el.getAttribute('aria-label')) || (await el.textContent())}" is ${width}×${height} px, below 44`);
      }
    }
    // In a narrow column a calendar's arrows were pressed to 20 px (spec 036).
    for (const el of await page.locator('[data-section="calendar"]').getByRole('button', { name: /^(Previous|Next) month$/ }).all()) {
      const { height, width } = await el.boundingBox();
      if (width < height) failures.push(`Calendar, narrow (${theme}): an arrow is ${width}×${height} px`);
    }
    // A name too long for a card ends in "…" within it, a chip too (#1178).
    for (const card of await page.locator('[data-section="card"], [data-section="card-finger"]').locator('div:has(> div > a)').all()) {
      const out = await card.evaluate((el) => [...el.querySelectorAll('span')].filter((s) => s.getBoundingClientRect().right > el.getBoundingClientRect().right).length);
      if (out) failures.push(`Card (${theme}): ${out} values reach past its edge`);
    }
    // A lane's heading stays within what is seen of the board, its count too.
    const lanesBox = await page.getByRole('group', { name: 'Lanes on a phone' }).boundingBox();
    for (const count of await page.getByRole('group', { name: 'Lanes on a phone' }).locator('td[colspan]').getByRole('img').all()) {
      const { x, width } = await count.boundingBox();
      if (x + width > lanesBox.x + lanesBox.width) failures.push(`Board, on a phone (${theme}): a lane's count is out of sight`);
    }
    // The next column stands at the screen's edge, to be swiped to.
    const nextColumn = await page.getByRole('group', { name: 'Jobs on a phone' }).locator('td').nth(1).boundingBox();
    if (nextColumn.x > PHONE.width - 24) failures.push(`Board, on a phone (${theme}): the next column does not show at the edge`);
    // The phone form of the search box: a finger's 44 px on every row and
    // button, and each row's time whole beside a long title or name.
    for (const [opener, name] of [['Open search on a phone', 'Search pages on a phone'], ['Open the trash on a phone', 'Trash on a phone']]) {
      await page.getByRole('button', { name: opener }).click();
      const box = page.getByRole('dialog', { name });
      await box.waitFor();
      await axe(`${theme}, 390 px, ${name}`);
      for (const el of await box.locator('button, [role=option]').all()) {
        const { height, width } = await el.boundingBox();
        if (height < 44 || width < 44) failures.push(`${name} (${theme}): "${(await el.textContent()) || (await el.getAttribute('aria-label'))}" is ${width}×${height} px, below 44`);
      }
      for (const when of name.startsWith('Trash') ? ['3 days ago', 'yesterday', '12 minutes ago'] : []) {
        const el = box.getByText(when, { exact: true });
        const inside = await el.evaluate((node) => {
          const r = node.getBoundingClientRect();
          const row = node.closest('button').getBoundingClientRect();
          return node.scrollWidth <= node.clientWidth + 1 && r.left >= row.left && r.right <= row.right + 1 && r.height < 30;
        }).catch(() => false);
        if (!inside) failures.push(`${name} (${theme}): "${when}" is cut off`);
      }
      await page.keyboard.press('Escape');
      await box.waitFor({ state: 'hidden' });
    }
  }
  await page.setViewportSize(DESKTOP);

  // 1 and 2: every section, both themes; the dialogs open.
  for (const theme of ['light', 'dark']) {
    await page.goto(`${base}?theme=${theme}`);
    await page.locator('[data-section]').first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    for (const section of await page.locator('[data-section]').all()) {
      const id = await section.getAttribute('data-section');
      await matches(`${id}-${theme}`, await section.screenshot({ animations: 'disabled' }));
    }
    if (!shotsOnly) await axe(theme);
    if (next) continue; // web-next has no dialog or panel yet

    for (const open of ['dialog', 'alert']) {
      await page.goto(`${base}?theme=${theme}&open=${open}`);
      const popup = page.getByRole(open === 'alert' ? 'alertdialog' : 'dialog');
      await popup.waitFor();
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(250);
      await matches(`${open}-open-${theme}`, await popup.screenshot({ animations: 'disabled' }));
      if (!shotsOnly) await axe(`${theme}, ${open} open`);
    }

    // The side panel (spec 007): not a dialog, so found by its own role. The
    // reference run draws the BASE branch's catalogue with this script, and a
    // base from before the component has no section to open: nothing to draw
    // there, so the pull request's shot simply has no reference yet. The run
    // on the pull request's own catalogue stays strict.
    await page.goto(`${base}?theme=${theme}&open=side-panel`);
    if (!shotsOnly || (await page.locator('[data-section="side-panel"]').count()) > 0) {
      const sidePanel = page.getByRole('complementary', { name: 'Row preview' });
      await sidePanel.waitFor();
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(250);
      await matches(`side-panel-open-${theme}`, await sidePanel.screenshot({ animations: 'disabled' }));
      if (!shotsOnly) await axe(`${theme}, side panel open`);
    }

    // The popover (spec 004, the chart settings), skipped the same way on a
    // base that predates it.
    await page.goto(`${base}?theme=${theme}&open=popover`);
    if (!shotsOnly || (await page.locator('[data-section="popover"]').count()) > 0) {
      const popover = page.getByRole('dialog', { name: 'Chart settings' });
      await popover.waitFor();
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(250);
      await matches(`popover-open-${theme}`, await popover.screenshot({ animations: 'disabled' }));
      if (!shotsOnly) await axe(`${theme}, popover open`);
    }

    // The menu (spec 010), skipped the same way on a base that predates it.
    await page.goto(`${base}?theme=${theme}&open=menu`);
    if (!shotsOnly || (await page.locator('[data-section="menu"]').count()) > 0) {
      const menu = page.getByRole('menu', { name: 'Page actions' });
      await menu.waitFor();
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(250);
      await matches(`menu-open-${theme}`, await menu.screenshot({ animations: 'disabled' }));
      if (!shotsOnly) await axe(`${theme}, menu open`);
    }

    // The centre panel (spec 007, phase 7), skipped the same way on a base
    // that predates it.
    await page.goto(`${base}?theme=${theme}&open=center-panel`);
    if (!shotsOnly || (await page.locator('[data-section="center-panel"]').count()) > 0) {
      const centerPanel = page.getByRole('dialog', { name: 'Focused preview' });
      await centerPanel.waitFor();
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(250);
      await matches(`center-panel-open-${theme}`, await centerPanel.screenshot({ animations: 'disabled' }));
      if (!shotsOnly) await axe(`${theme}, centre panel open`);
    }
  }

  // 3: the keyboard.
  if (shotsOnly) throw 'done';
  await page.goto(`${base}?theme=light`);
  const last = page.getByTestId('last');

  if (next) {
    // web-next's Button: Enter and Space press it, a disabled one ignores a
    // click and is out of the tab order. Its Field: the label is tied to the
    // input, and an error is tied to the field it concerns (spec 032, R5).
    const primary = page.getByRole('button', { name: 'primary' }).first();
    await primary.focus();
    await page.keyboard.press('Enter');
    await eventually(async () => (await last.textContent()) === 'high primary md').catch(() => {
      assert.fail('Button: Enter did not press it');
    });
    await page.getByRole('button', { name: 'destructive' }).first().focus();
    await page.keyboard.press('Space');
    await eventually(async () => (await last.textContent()) === 'high destructive md').catch(() => {
      assert.fail('Button: Space did not press it');
    });
    const disabled = page.getByRole('button', { name: 'Disabled high' });
    await disabled.click({ force: true });
    await page.waitForTimeout(100);
    assert.equal(await last.textContent(), 'high destructive md', 'Button: a disabled button took a click');
    await disabled.evaluate((el) => el.focus());
    assert(await disabled.evaluate((el) => el !== document.activeElement), 'Button: a disabled button takes focus');
    await page.getByText('With a placeholder').click();
    assert(await page.getByLabel('With a placeholder').evaluate((el) => el === document.activeElement), 'Field: its label does not focus the input');
    const wrong = page.getByLabel('With an error');
    assert.equal(await wrong.getAttribute('aria-invalid'), 'true', 'Field: an error does not mark the field invalid');
    assert.equal(await wrong.evaluate((el) => el.labels?.length), 1, 'Field: the input has no label');
    const desc = await page.getByLabel('Shares the next field\'s error').getAttribute('aria-describedby');
    assert.equal(desc && (await page.locator(`#${desc}`).textContent()), 'Wrong email or password', "Field: errorFrom does not describe the field by the other field's message");

    // Table (spec 035, T007): a grid with one Tab stop. The arrows move
    // between cells and keep their column through a group's header, Enter goes
    // into a cell and Escape back out, Shift+F10 opens the row's menu.
    const grid = page.getByRole('grid', { name: 'Tasks', exact: true });
    const focus = () => page.evaluate(() => (document.activeElement?.textContent || document.activeElement?.getAttribute('aria-label')) ?? '');
    const press = async (...keys) => {
      for (const key of keys) await page.keyboard.press(key);
    };
    const on = async (what, want) => eventually(async () => (await focus()) === want).catch(async () => assert.fail(`Table: ${what}: focus is on "${await focus()}", not "${want}"`));
    const said = async (what, want) => eventually(async () => (await last.textContent()) === want).catch(async () => assert.fail(`Table: ${what}: "${await last.textContent()}", not "${want}"`));
    assert.equal(await grid.locator('[tabindex="0"]').count(), 1, 'Table: not exactly one Tab stop');
    await grid.locator('[tabindex="0"]').focus();
    await press('ArrowDown', 'End');
    await on('End goes to the last heading, which adds a column', 'New property');
    await press('Enter');
    await said('Enter adds a column', 'add column');
    await press('Escape', 'ArrowLeft');
    await on('left goes to the last column', 'Estimate');
    await press('ArrowDown');
    await on('down goes to the cell under it', '8');
    await press('Home', 'ArrowRight');
    await on('the name is after the checkbox', 'Launch the website');
    await press('Enter');
    await said('Enter opens the row', 'table open launch');
    await press('Control+Enter');
    await said('Ctrl+Enter opens it in a tab', 'table open launch in a tab');
    await press('Shift+F10');
    await said("Shift+F10 opens the row's menu", 'table menu launch');
    await press('ArrowLeft', 'Space');
    assert(await grid.getByRole('checkbox', { name: 'Done: Launch the website' }).isChecked(), 'Table: Space on the checkbox cell does not tick it');
    // Down the Estimate column, through the foot and the next group's header.
    await press('End', 'ArrowDown', 'ArrowDown', 'ArrowDown');
    await on("a group's foot is a line too", 'average 4.3');
    await press('ArrowDown', 'ArrowDown', 'ArrowDown', 'Control+End');
    await on('Ctrl+End goes to the last cell', 'average 4.3');
    await press('Control+Home', 'Enter');
    await on("Enter steps into a group's header", 'Rows of Doing');
    await press('Tab', 'Enter');
    await said('Tab goes on to + New', 'table new Doing');
    await press('Escape');
    assert(await page.evaluate(() => document.activeElement?.hasAttribute('data-line')), 'Table: Escape does not go back to the cell');
    await press('Enter', 'Enter');
    await eventually(async () => (await grid.getByText('Contact page').count()) === 0).catch(() => assert.fail('Table: the arrow does not fold the group'));
    await press('Enter');
    await eventually(async () => (await grid.getByText('Contact page').count()) === 1).catch(() => assert.fail('Table: the arrow does not open the group again'));
    await press('Escape', 'Tab');
    assert(!(await grid.evaluate((el) => el.contains(document.activeElement))), 'Table: Tab does not leave the table in one press');
    await grid.getByText('Contact page').click({ button: 'right' });
    await said('a right click opens the menu', 'table menu contact');

    // Above 200 rows only what is near the screen is drawn, the table stays as
    // tall as all of it, and the cell in focus stays where it is.
    const many = page.getByRole('grid', { name: 'Thousand' });
    const box = page.getByRole('group', { name: 'A thousand rows' });
    await box.scrollIntoViewIfNeeded();
    const drawn = () => many.locator('[data-row]').count();
    const tall = () => box.evaluate((el) => el.scrollHeight);
    assert((await drawn()) <= 150, `Table: ${await drawn()} of 1000 rows are drawn`);
    assert.equal(await many.getAttribute('aria-rowcount'), '1001', 'Table: the number of rows is not said');
    const before = await tall();
    await many.locator('[tabindex="0"]').focus();
    await press('ArrowDown', 'ArrowDown');
    await on('down to the second row', 'Task 2');
    await box.evaluate((el) => (el.scrollTop = el.scrollHeight));
    await many.getByText('Task 1000', { exact: true }).waitFor();
    await on('scrolled away, the focus stays', 'Task 2');
    assert((await drawn()) <= 200, `Table: ${await drawn()} of 1000 rows are drawn at the end`);
    assert(Math.abs((await tall()) - before) < 60, `Table: it was ${before} px tall and is ${await tall()} once scrolled`);
    await press('Control+End');
    await on('Ctrl+End reaches a row that was not drawn', '999');
    await press('Control+Home', 'ArrowDown');
    await on('and Ctrl+Home the first', 'Task 1');

    // Rows added above the one in use, the 201st among them, neither draw it
    // anew nor move what is on the screen.
    const live = page.getByRole('grid', { name: 'Live', exact: true });
    const liveBox = page.getByRole('group', { name: 'A table that grows' });
    const mark = live.locator('[data-row=t150]');
    await mark.scrollIntoViewIfNeeded();
    await mark.getByText('Task 150').click();
    await mark.evaluate((el) => (el.dataset.mine = 'yes'));
    const add = page.getByRole('button', { name: 'Add a row on top' }).first();
    for (const n of [200, 201, 202]) {
      await add.evaluate((el) => el.click());
      await page.waitForTimeout(150);
      assert.equal(await mark.getAttribute('data-mine'), 'yes', `Table: with ${n} rows, a row further down was drawn anew`);
      await on(`with ${n} rows the focus stays`, 'Task 150');
      const [r, b] = [await mark.boundingBox(), await liveBox.boundingBox()];
      assert(r && r.y > b.y - 40 && r.y < b.y + b.height, `Table: with ${n} rows the row in use left the screen`);
    }
    assert((await live.locator('[data-row]').count()) < 202, 'Table: above 200 rows, all are still drawn');
    await page.getByRole('button', { name: 'Remove task 150' }).first().evaluate((el) => el.click());
    await on('the row in use is removed: the one in its place', 'Task 151');
    await add.evaluate((el) => el.click());
    await page.waitForTimeout(150);
    await on('and it stays there when a row arrives', 'Task 151');
    assert.equal(await live.locator('[tabindex="0"]').textContent(), 'Task 151', 'Table: the Tab stop left the cell in focus');
    // The same with the reader elsewhere: nothing scrolls under them.
    await liveBox.evaluate((el) => (el.scrollTop = 0));
    await page.waitForTimeout(150);
    await page.getByRole('button', { name: 'Remove task 151' }).first().evaluate((el) => el.click());
    await on('removed out of sight', 'Task 152');
    assert((await liveBox.evaluate((el) => el.scrollTop)) < 40, 'Table: a row removed elsewhere scrolled the table');

    // The same on a phone, with nothing in use: a reader far down keeps their
    // place when the 201st row arrives and the rows above are left out.
    const phoneBox = page.getByRole('group', { name: 'A phone table that grows' });
    const read = phoneBox.locator('[data-row=t150]');
    await read.scrollIntoViewIfNeeded();
    await read.evaluate((el) => (el.dataset.mine = 'yes'));
    const grow = page.getByRole('button', { name: 'Add a row on top' }).last();
    for (const n of [200, 201, 202]) {
      await grow.evaluate((el) => el.click());
      await page.waitForTimeout(150);
      assert.equal(await read.getAttribute('data-mine'), 'yes', `Table, stacked: with ${n} rows, a row on the screen was drawn anew`);
      const [r, b] = [await read.boundingBox({ timeout: 1000 }).catch(() => null), await phoneBox.boundingBox()];
      assert(r && r.y > b.y - 60 && r.y < b.y + b.height, `Table, stacked: with ${n} rows the reader lost their place`);
    }
    assert((await phoneBox.locator('[data-row]').count()) < 202, 'Table, stacked: above 200 rows, all are still drawn');

    // Tree (spec 034, T003): one row in the tab order, the current page; the
    // arrows move, → opens a branch and ← closes it, Enter opens the page,
    // Shift+F10 opens the row's menu.
    const tree = page.getByRole('tree', { name: 'Pages', exact: true });
    const item = (name) => tree.getByRole('treeitem', { name, exact: true });
    assert.equal(await tree.locator('[role=treeitem][tabindex="0"]').count(), 1, 'Tree: not exactly one row in the tab order');
    assert.equal(await item('Onboarding').getAttribute('tabindex'), '0', 'Tree: the current page is not the row in the tab order');
    await item('Onboarding').focus();
    await page.keyboard.press('ArrowRight');
    await eventually(async () => (await item('Onboarding').getAttribute('aria-expanded')) === 'true').catch(() => {
      assert.fail('Tree: → did not open a closed branch');
    });
    await page.keyboard.press('ArrowRight');
    assert(await item('First week').evaluate((el) => el === document.activeElement), 'Tree: → on an open branch did not step into it');
    await page.keyboard.press('ArrowLeft');
    assert(await item('Onboarding').evaluate((el) => el === document.activeElement), 'Tree: ← on a leaf did not step out to its parent');
    await page.keyboard.press('ArrowLeft');
    await eventually(async () => (await item('Onboarding').getAttribute('aria-expanded')) === 'false').catch(() => {
      assert.fail('Tree: ← did not close an open branch');
    });
    await page.keyboard.press('ArrowDown');
    assert(await item('Holidays Shared').evaluate((el) => el === document.activeElement), 'Tree: ↓ did not move to the next row shown');
    await page.keyboard.press('Enter');
    await eventually(async () => (await last.textContent()) === 'tree open holidays').catch(() => {
      assert.fail('Tree: Enter did not open the page');
    });
    await page.keyboard.press('Shift+F10');
    await eventually(async () => (await last.textContent()) === 'tree menu holidays').catch(() => {
      assert.fail("Tree: Shift+F10 did not open the row's menu");
    });

    // RemoteCaret (#1475): its name stays inside its text when the caret comes
    // to an edge without being drawn again: the window made narrower, text
    // typed before it, the box around it scrolled.
    const typing = page.locator('p', { hasText: 'Typing at the end of a line' });
    const at = () => typing.evaluate((p) => {
      const tag = p.querySelector('[aria-hidden] > span').getBoundingClientRect();
      const box = p.getBoundingClientRect();
      const caret = p.querySelector('[aria-hidden]').getBoundingClientRect().left;
      return { over: Math.round(tag.right - Math.min(box.right, document.documentElement.clientWidth)), before: Math.round(box.left - tag.left), caret: Math.round(caret) };
    });
    const inside = (what) => eventually(async () => (await at()).over <= 0 && (await at()).before <= 0).catch(() => assert.fail(`RemoteCaret: ${what} left the name outside its text`));
    await typing.evaluate((p) => Object.assign(p.style, { textAlign: 'left', whiteSpace: 'nowrap' }));
    // From the top, so the page does not scroll as it narrows: a scroll asks too.
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.setViewportSize({ width: 999, height: DESKTOP.height });
    await page.setViewportSize(DESKTOP);
    await page.waitForTimeout(100);
    assert((await at()).over < -100, 'RemoteCaret: the name does not start away from the edge');
    // Twice: the page's own margin shrinks with the window and moves the caret.
    for (let i = 0; i < 2; i++) await page.setViewportSize({ width: (await at()).caret + 20, height: DESKTOP.height });
    const room = page.viewportSize().width - (await at()).caret;
    assert(room > 0 && room <= 30, `RemoteCaret: the caret is ${room} px from the edge, not at it`);
    await inside('a narrower window');
    await page.setViewportSize(DESKTOP);
    // A column that ends well before the window, as beside the comments.
    await typing.evaluate((p) => (p.style.width = '400px'));
    await page.waitForTimeout(100);
    await typing.evaluate((p) => {
      const caret = p.querySelector('[aria-hidden]');
      while (caret.getBoundingClientRect().left < p.getBoundingClientRect().right - 20) p.firstChild.data += 'i';
    });
    await inside('typing before it');
    // A box that scrolls, as a code block: the caret at its end, then at its start.
    await typing.evaluate((p) => {
      p.style.overflowX = 'auto';
      p.append('z'.repeat(200));
    });
    for (const [x, what] of [[10, 'scrolling to its start'], [380, 'scrolling to its end']]) {
      await typing.evaluate((p, x) => (p.scrollLeft += p.querySelector('[aria-hidden]').getBoundingClientRect().left - p.getBoundingClientRect().left - x), x);
      await inside(what);
    }
    // No room for the name before the caret in its own text: it runs on, not
    // back over what stands beside the page (the sidebar).
    const first = page.locator('[data-section="remote-cursor"] p').first();
    await first.evaluate((p) => {
      p.firstChild.data = 'Ty';
      Object.assign(p.style, { marginLeft: '200px', width: '30px' });
    });
    await page.waitForTimeout(200);
    assert(await first.evaluate((p) => p.querySelector('[aria-hidden] > span').getBoundingClientRect().left >= p.getBoundingClientRect().left), 'RemoteCaret: the name runs back past the start of its text');
    // The box narrows and what it scrolls keeps its size: a panel beside a table.
    const wide = page.getByRole('group', { name: 'A wide table' });
    assert.equal(await wide.evaluate((box) => { const [c, t] = [box.querySelector('[aria-hidden]'), box.querySelector('[aria-hidden] > span')].map((el) => el.getBoundingClientRect().left); return t >= c; }), true, 'RemoteCaret: mid-cell the name does not start by running on');
    const cut = () => wide.evaluate((box) => Math.round(box.querySelector('[aria-hidden] > span').getBoundingClientRect().right - box.getBoundingClientRect().right));
    // The name grows, as when its font arrives.
    await wide.evaluate((box) => (box.style.width = `${box.querySelector('[aria-hidden] > span').getBoundingClientRect().right - box.getBoundingClientRect().left + 5}px`));
    await page.waitForTimeout(100);
    await wide.evaluate((box) => (box.querySelector('[aria-hidden] > span').style.letterSpacing = '1px'));
    await eventually(async () => (await cut()) <= 0).catch(() => assert.fail('RemoteCaret: a name grown wider was cut off'));
    await wide.evaluate((box) => (box.querySelector('[aria-hidden] > span').style.letterSpacing = ''));
    await wide.evaluate((box) => (box.style.width = '400px'));
    await page.waitForTimeout(100);
    await wide.evaluate((box) => (box.style.width = `${box.querySelector('[aria-hidden]').getBoundingClientRect().left - box.getBoundingClientRect().left + 20}px`));
    await eventually(async () => (await cut()) <= 0).catch(() => assert.fail('RemoteCaret: a narrower box around a wide table cut the name off'));
    // The cell beside it grows and pushes it to the edge.
    await wide.evaluate((box) => (box.style.width = '400px'));
    await page.waitForTimeout(100);
    assert((await cut()) < 0, 'RemoteCaret: the name does not start inside the box');
    await wide.evaluate((box) => {
      const caret = box.querySelector('[aria-hidden]');
      while (caret.getBoundingClientRect().left < box.getBoundingClientRect().right - 20) box.querySelector('td').firstChild.data += 'i';
    });
    await eventually(async () => (await cut()) <= 0).catch(() => assert.fail('RemoteCaret: a wider cell beside it cut the name off'));
    await page.goto(`${base}?theme=light`);

    // SearchBox (spec 034, T005): focus in the field, ↓ moves the active
    // row, Enter picks it, Escape closes and focus goes back.
    const opener = page.getByRole('button', { name: 'Open search', exact: true });
    await opener.click();
    const field = page.getByRole('combobox', { name: 'Search pages' });
    await eventually(async () => field.evaluate((el) => el === document.activeElement)).catch(() => {
      assert.fail('SearchBox: focus did not go to the field');
    });
    await page.keyboard.press('ArrowDown');
    const activeId = await field.getAttribute('aria-activedescendant');
    assert.equal(activeId && (await page.locator(`#${activeId}`).textContent())?.startsWith('Onboarding'), true, 'SearchBox: ↓ did not make the second row active');
    await page.keyboard.press('Enter');
    await eventually(async () => (await last.textContent()) === 'search pick onboarding').catch(() => {
      assert.fail('SearchBox: Enter did not pick the active row');
    });
    await opener.click();
    await eventually(async () => field.evaluate((el) => el === document.activeElement));
    const reopened = await field.getAttribute('aria-activedescendant');
    assert.equal(reopened && (await page.locator(`#${reopened}`).textContent())?.startsWith('Q4 launch'), true, "SearchBox: opened again, it kept last time's active row");
    await page.keyboard.press('Escape');
    await eventually(async () => opener.evaluate((el) => el === document.activeElement)).catch(() => {
      assert.fail('SearchBox: Escape did not close it and give focus back');
    });

    // FilterBar and ChipPopover (spec 035, T027): a property found by typing,
    // focus back on + Filter; a chip's panel by the keyboard, on a phone a
    // sheet; axe with each open.
    const bar = page.getByRole('group', { name: 'Filters', exact: true });
    const more = bar.getByRole('button', { name: 'Filter', exact: true });
    await more.focus();
    await page.keyboard.press('Enter');
    await page.getByRole('combobox', { name: 'Filter' }).waitFor();
    await axe('light, FilterBar: adding');
    await page.keyboard.type('own');
    await page.keyboard.press('Enter');
    await eventually(async () => (await last.textContent()) === 'filter Owner').catch(() => assert.fail('FilterBar: Enter did not add the property found'));
    await eventually(async () => more.evaluate((el) => el === document.activeElement)).catch(() => assert.fail('FilterBar: focus did not come back to + Filter'));
    for (const name of ['Filters', 'Filters, phone']) {
      const chip = page.getByRole('group', { name, exact: true }).getByRole('button', { name: 'Status is not Done' });
      await chip.focus();
      await page.keyboard.press('Enter');
      const panel = page.getByRole('dialog', { name: 'Status filter' });
      await panel.waitFor();
      await axe(`light, ChipPopover: ${name}`);
      await page.keyboard.press('Escape');
      await panel.waitFor({ state: 'detached' });
      await eventually(async () => chip.evaluate((el) => el === document.activeElement)).catch(() => assert.fail(`ChipPopover, ${name}: Escape did not give the focus back`));
    }
    // DocTabs (spec 034, T006): a tab closed by its × from the keyboard
    // hands focus to the tab that takes its place.
    await page.getByRole('button', { name: 'Close tab Onboarding' }).focus();
    await page.keyboard.press('Enter');
    await eventually(async () => page.getByRole('button', { name: 'Meeting notes', exact: true }).evaluate((el) => el === document.activeElement)).catch(() => {
      assert.fail('DocTabs: closing a tab from the keyboard dropped focus');
    });
    // Peek (spec 035, T023): focus in and back; the first Escape in a text
    // leaves the text, the second closes; over the table Tab stays inside and
    // a press on the dimmed table closes it; axe with each form open.
    for (const [opener, role] of [['Open beside', 'complementary'], ['Open over the middle', 'dialog'], ['Fill the screen', 'dialog']]) {
      const from = page.getByRole('button', { name: opener, exact: true });
      await from.focus();
      await page.keyboard.press('Enter');
      const peek = page.getByRole(role, { name: 'Page preview' });
      await peek.waitFor();
      const inside = () => peek.evaluate((p) => p.contains(document.activeElement));
      await eventually(inside);
      await axe(`light, Peek: ${opener}`);
      if (role === 'dialog') {
        for (let i = 0; i < 4; i++) {
          await page.keyboard.press('Tab');
          assert(await inside(), `Peek, ${opener}: Tab ${i + 1} left it`);
        }
      }
      await peek.getByRole('textbox').focus();
      await page.keyboard.press('Escape');
      assert(await peek.isVisible(), `Peek, ${opener}: Escape in its text closed it`);
      await page.keyboard.press('Escape');
      await peek.waitFor({ state: 'hidden' });
      assert(await from.evaluate((el) => el === document.activeElement), `Peek, ${opener}: focus did not go back`);
    }
    await page.getByRole('button', { name: 'Open over the middle' }).click();
    await page.getByRole('dialog', { name: 'Page preview' }).waitFor();
    await page.mouse.click(5, 5);
    await page.getByRole('dialog', { name: 'Page preview' }).waitFor({ state: 'hidden' });

    {
      // Calendar (spec 036, T031): one Tab stop; ← and → to the day beside, ↑
      // and ↓ through a day and over its end to the same weekday.
      const month = page.getByRole('table', { name: 'Jobs by date', exact: true });
      const active = () => page.evaluate(() => document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent || '');
      const at = async (what, want) => eventually(async () => (await active()).includes(want)).catch(async () => assert.fail(`Calendar: ${what}: focus is on "${await active()}", not "${want}"`));
      const did = async (what, want) => eventually(async () => (await last.textContent()) === want).catch(async () => assert.fail(`Calendar: ${what}: "${await last.textContent()}", not "${want}"`));
      const entry = (name) => month.locator('[data-row]').filter({ hasText: name });
      assert.equal(await month.locator('a:not([tabindex="-1"]), button:not([tabindex="-1"])').count(), 1, 'Calendar: not exactly one Tab stop');
      await entry('Contact page').locator('a').focus();
      await press('Enter');
      await did('Enter opens a row', 'day open c-pages');
      await press('ArrowDown', 'ArrowDown');
      await at('down to what counts the rest', '3 more on 24 December');
      await press('Enter');
      const list = page.getByRole('dialog', { name: 'Thursday 24 December' });
      await list.waitFor();
      assert.equal(await list.getByRole('listitem').count(), 5, 'Calendar: the list is not the whole day');
      await press('Escape');
      await list.waitFor({ state: 'detached' });
      await at('Escape gives the focus back', '3 more on 24 December');
      await press('ArrowDown');
      await at("over the day's end, a week on", 'New on 31 December');
      await press('ArrowUp', 'ArrowUp', 'ArrowUp');
      await at('and back up', 'Contact page');
      await press('ArrowUp');
      await at("up to the day's +", 'New on 24 December');
      await press('Enter');
      await did('+ says which day', 'day new 2026-12-24');
      await entry('Send the offer').locator('a').focus();
      await press('Control+Shift+ArrowRight');
      await did('Ctrl+Shift+→ is a day', 'day move c-offer 2026-12-02');
      await press('Control+Shift+ArrowDown');
      await did('Ctrl+Shift+↓ is a week', 'day move c-offer 2026-12-09');
      await at('and the focus goes with it', 'Send the offer');
      // A long name ends in "…" within its day.
      const box = await month.locator('[data-day="2026-12-08"]').boundingBox();
      const long = await entry('Print the brochure').boundingBox();
      assert(long.x >= box.x && long.x + long.width <= box.x + box.width, 'Calendar: a long name reaches past its day');
      // The pointer: the day it is over is marked, Escape calls it off.
      const carry = async (name, day) => {
        await month.evaluate((el) => el.scrollIntoView({ block: 'center' }));
        const a = await entry(name).boundingBox();
        const b = await month.locator(`[data-day="${day}"]`).boundingBox();
        await page.mouse.move(a.x + 20, a.y + a.height / 2);
        await page.mouse.down();
        await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 5 });
        await page.locator('[data-carried]').waitFor();
      };
      await carry('Without a colour', '2026-12-16');
      await press('Escape');
      await page.mouse.up();
      assert.equal(await page.locator('[data-carried]').count(), 0, 'Calendar: something of the drag stays after Escape');
      await did('Escape calls a drag off', 'day move c-offer 2026-12-09');
      await carry('Without a colour', '2026-12-16');
      await page.mouse.up();
      await did('a drop moves the row', 'day move c-plain 2026-12-16');
      const read = page.getByRole('table', { name: 'Dates to read' });
      assert.equal(await read.locator('button, a').count(), 0, 'Calendar: a reader is offered something on an empty month');

      // On a phone the chosen day's rows stand below the month.
      const small = page.locator('[data-section="calendar-finger"]');
      await small.getByRole('button', { name: '8 December, 2 rows' }).click();
      await eventually(async () => (await small.getByRole('region', { name: 'Tuesday 8 December' }).getByRole('listitem').count()) === 2);
      await small.getByRole('button', { name: 'Previous month' }).click();
      await small.getByRole('heading', { name: 'November 2026' }).waitFor();
      await small.getByRole('button', { name: 'Today' }).click();
      await small.getByRole('heading', { name: 'December 2026' }).waitFor();
    }

    {
      // ToggleGroup (spec 036, T036): the arrows pass by, Enter chooses, and
      // the one that is on stays on.
      const group = page.getByRole('group', { name: 'Scale of an example' });
      const on = () => group.locator('[aria-pressed=true]').allInnerTexts();
      const before = await last.textContent();
      await group.getByRole('button', { name: 'Week' }).focus();
      await press('ArrowRight');
      assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Month');
      assert.deepEqual([await on(), await last.textContent()], [['Week'], before], 'ToggleGroup: an arrow chooses');
      await press('Enter');
      await eventually(async () => (await last.textContent()) === 'toggle month');
      await press('Enter');
      assert.deepEqual(await on(), ['Month'], 'ToggleGroup: pressed again, none is on');
    }

    {
      // Timeline (spec 036, T036, T037): one Tab stop, on the names; the bar is
      // the pointer's.
      const plan = page.getByRole('list', { name: 'Jobs over time', exact: true });
      const line = (name) => plan.locator('[data-row]').filter({ hasText: name });
      const active = () => page.evaluate(() => document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent || '');
      const at = async (what, want) => eventually(async () => (await active()).includes(want)).catch(async () => assert.fail(`Timeline: ${what}: focus is on "${await active()}", not "${want}"`));
      const did = async (what, want) => eventually(async () => (await last.textContent()) === want).catch(async () => assert.fail(`Timeline: ${what}: "${await last.textContent()}", not "${want}"`));
      assert.equal(await plan.locator('a:not([tabindex="-1"]), button:not([tabindex="-1"])').count(), 1, 'Timeline: not exactly one Tab stop');
      await line('Send the offer').locator('a[data-stop]').focus();
      await press('Enter');
      await did('Enter opens a row', 'span open t-offer');
      await press('ArrowDown', 'ArrowDown');
      await at('down', 'One day');
      await press('End');
      await at('to the last', 'Plan the spring release');
      await press('Home');
      await at('to the first', 'Send the offer');
      await press('Control+Shift+ArrowRight');
      await did('Ctrl+Shift+→ is a day', 'span move t-offer 2026-12-02 2026-12-05');
      await at('and the focus stays', 'Send the offer');
      await press('Shift+F10');
      await did('the menu, by keyboard', 'span menu t-offer');
      await press('Escape');
      // A long name ends in "…" within its column.
      const long = await line('Print the brochure').locator('a[data-stop]').boundingBox();
      const track = await line('Print the brochure').locator('[data-bar]').evaluate((el) => el.parentElement.parentElement.getBoundingClientRect().x + el.closest('[role=list]').parentElement.parentElement.parentElement.scrollLeft);
      assert(long.x + long.width <= track, 'Timeline: a long name reaches past its column');
      // The pointer: a bar by its days, one end, and Escape calls it off.
      const day = (await line('One day').locator('[data-bar]').boundingBox()).width;
      const drag = async (name, end, by, drop = true) => {
        const bar = line(name).locator('[data-bar]');
        await bar.scrollIntoViewIfNeeded();
        // In the middle: near an edge the timeline scrolls along, by as many
        // days as the machine is slow.
        await bar.evaluate((el) => {
          const box = el.closest('[role=list]').parentElement.parentElement.parentElement;
          const [a, b] = [el, box].map((e) => e.getBoundingClientRect());
          box.scrollLeft += a.x - (b.x + b.width / 2);
        });
        await bar.hover();
        const b = await (end ? line(name).locator(`[data-end="${end}"]`) : bar).boundingBox();
        await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
        await page.mouse.down();
        await page.mouse.move(b.x + b.width / 2 + by * day, b.y + b.height / 2, { steps: 5 });
        if (!drop) await press('Escape');
        await page.mouse.up();
      };
      await drag('One day', null, 2, false);
      await did('Escape calls a drag off', 'span menu t-offer');
      await drag('One day', null, 2);
      await did('a drop moves the bar', 'span move t-day 2026-12-26 2026-12-26');
      await drag('One day', 'to', 3);
      await did('an end moves alone', 'span move t-day 2026-12-26 2026-12-29');
      const read = page.getByRole('list', { name: 'Bars to read' });
      assert.equal(await read.locator('button, a').count(), 0, 'Timeline: a reader is offered something on an empty one');
      // Its days take the keyboard, and show it.
      const days = page.getByRole('group', { name: 'Bars to read' });
      await days.focus();
      const ring = () => days.evaluate((el) => getComputedStyle(el.parentElement).outlineStyle);
      await press('Shift+Tab');
      assert.equal(await ring(), 'none');
      await press('Tab');
      assert.equal(await days.evaluate((el) => el === document.activeElement), true, 'Timeline: an empty one takes no focus');
      assert.equal(await ring(), 'solid', 'Timeline: an empty one does not show the focus');
    }

    {
      // Board (spec 036, T008, T010): one Tab stop; ↑ and ↓ through a column, ←
      // and → to the next column that has something.
      const board = page.getByRole('group', { name: 'Jobs', exact: true });
      const cardIn = (group, name) => group.getByRole('listitem').filter({ hasText: name });
      const active = () => page.evaluate(() => document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent || '');
      const at = async (what, want) => eventually(async () => (await active()).startsWith(want)).catch(async () => assert.fail(`Board: ${what}: focus is on "${await active()}", not "${want}"`));
      const did = async (what, want) => eventually(async () => (await last.textContent()) === want).catch(async () => assert.fail(`Board: ${what}: "${await last.textContent()}", not "${want}"`));
      assert.equal(await board.locator('a:not([tabindex="-1"]), button:not([tabindex="-1"])').count(), 1, 'Board: not exactly one Tab stop');
      await board.locator('[tabindex="0"]').focus();
      await at('the first card', 'Launch the website');
      await press('Enter');
      await did('Enter opens a card', 'card open launch');
      await press('Shift+F10');
      await did("Shift+F10 opens a card's menu", 'card menu launch');
      await press('ArrowDown', 'ArrowDown');
      await at("a card's second button is a stop", '+2 more');
      await press('Enter');
      await at('and it opens in place', 'Show less');
      await press('ArrowDown');
      await at('down to the next card', 'Check the backups');
      await press('ArrowRight');
      await at('right to the last card of a shorter column', 'Tidy the handbook');
      await press('ArrowRight');
      await at('an empty column offers its +', 'New in Review');
      await press('Enter');
      await did('+ says where', 'card new  Review');
      await press('ArrowLeft', 'ArrowUp');
      await at('+ to +, and no further up', 'New in Next');
      await press('ArrowDown', 'End');
      await at('End goes to the last card', 'Tidy the handbook');
      await press('Control+Home');
      await at("Ctrl+Home to the board's first", 'Launch the website');
      await press('Control+Shift+ArrowRight');
      await did('Ctrl+Shift+right moves a card', 'card move launch Doing Next');
      await at('and the focus goes with it', 'Launch the website');
      await press('Control+Shift+ArrowRight');
      await did('and further', 'card move launch Next Review');
      await press('Control+Shift+ArrowRight');
      await page.waitForTimeout(100);
      await did('a column that takes none stays without', 'card move launch Next Review');
      // A card in two columns: it is not moved to where it stands already, and
      // the focus follows the copy that was moved.
      await cardIn(board, 'Check the links').last().locator('a').focus();
      await press('Control+Shift+ArrowLeft');
      await page.waitForTimeout(100);
      await did('not into its own other column', 'card move launch Next Review');
      await press('Control+Shift+ArrowRight');
      await did('one copy moves', 'card move links Next Review');
      await press('Control+Shift+ArrowLeft');
      await did('the focus is on that copy', 'card move links Review Next');
      await press('Tab');
      assert(!(await board.evaluate((el) => el.contains(document.activeElement))), 'Board: Tab does not leave the board in one press');

      // The pointer: where a card lands is shown, Escape and a refusal leave it.
      const place = page.locator('[data-landing]');
      const mid = async (el) => {
        const r = await el.boundingBox();
        return [r.x + 40, r.y + 14];
      };
      const carry = async (group, name, to) => {
        // Whole on the screen: held near an edge, a card scrolls the page.
        await group.evaluate((el) => el.scrollIntoView({ block: 'center' }));
        await page.mouse.move(...(await mid(cardIn(group, name))));
        await page.mouse.down();
        await page.mouse.move(...(Array.isArray(to) ? to : await mid(to)), { steps: 5 });
      };
      await carry(board, 'Check the backups', cardIn(board, 'Plan the spring release'));
      await place.waitFor();
      assert.equal(await page.locator('[data-carried]').count(), 1, 'Board: no card under the pointer');
      await press('Escape');
      await page.mouse.up();
      await page.waitForTimeout(50);
      await did('Escape calls a drag off', 'card move links Review Next');
      assert.equal((await place.count()) + (await page.locator('[data-carried]').count()), 0, 'Board: something of the drag stays after Escape');
      await carry(board, 'Check the backups', cardIn(board, 'Plan the spring release'));
      await place.waitFor();
      await page.mouse.up();
      await did('a drop moves the card', 'card move backups Doing Next');
      // Let go under the board, over what follows it: given up.
      await carry(board, 'Tidy the handbook', cardIn(board, 'Launch the website'));
      await place.waitFor();
      const under = await board.boundingBox();
      await page.mouse.move(under.x + 500, under.y + under.height + 40, { steps: 3 });
      await place.waitFor({ state: 'detached' });
      await page.mouse.up();
      await did('a drop below the board does nothing', 'card move backups Doing Next');
      // A card on its way is as wide as it was, however long its values.
      const wide = (await cardIn(board, 'release notes').boundingBox()).width;
      await carry(board, 'release notes', cardIn(board, 'Tidy the handbook'));
      await place.waitFor();
      assert(Math.abs((await page.locator('[data-carried]').boundingBox()).width - wide) < 1, 'Board: a card on its way is not as wide as it was');
      await press('Escape');
      await page.mouse.up();
      const readers = page.getByRole('group', { name: 'Jobs to read' });
      await carry(readers, 'Launch the website', cardIn(readers, 'Plan the spring release'));
      assert.equal(await page.locator('[data-carried]').count(), 0, 'Board: a reader can pick a card up');
      await page.mouse.up();
      assert.equal(await readers.getByRole('button', { name: /^New in/ }).count(), 0, 'Board: a reader is offered a new card');

      // A card's name as a field (T012): the arrows are the field's, Enter
      // saves, Escape does not, and both give the focus back to the name.
      const named = page.getByRole('group', { name: 'Named on a board' });
      const nameIt = async () => {
        await page.getByRole('button', { name: 'Name a card', exact: true }).click();
        await at('Rename puts the focus in the field', 'Named on a board: name');
      };
      await nameIt();
      await press('End');
      await page.keyboard.type(' soon');
      await press('ArrowLeft', 'ArrowUp', 'Control+Shift+ArrowRight');
      await at('an arrow in the field stays there', 'Named on a board: name');
      await press('Enter');
      await at('Enter gives the focus back', 'Launch the website soon');
      await nameIt();
      await page.keyboard.type('Never saved');
      await press('Escape');
      await at('Escape too, and the name stays', 'Launch the website soon');
      assert.equal(await named.getByRole('textbox').count(), 0, 'Board: the field is still there');

      // Lanes: a heading is a stop and folds; a drop between lanes sets both.
      const laned = page.getByRole('group', { name: 'Jobs in lanes' });
      await laned.getByRole('button', { name: 'Cards of Site' }).focus();
      await press('Enter');
      await eventually(async () => (await cardIn(laned, 'Launch the website').count()) === 0).catch(() => assert.fail('Board: a lane does not fold'));
      await press('ArrowDown');
      await at('down from a folded lane to the next', 'Cards of Office');
      await press('ArrowUp', 'Enter', 'ArrowDown');
      await at('unfolded, down into it', 'Launch the website');
      await press('Control+Shift+ArrowDown');
      await did('Ctrl+Shift+down moves it to the next lane', 'card move launch Doing Doing Office');
      await laned.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      const before = (await cardIn(laned, 'Check the backups').boundingBox()).y;
      await carry(laned, 'Tidy the handbook', cardIn(laned, 'Check the backups'));
      await laned.locator('[data-drop-line]').waitFor();
      assert(Math.abs((await cardIn(laned, 'Check the backups').boundingBox()).y - before) < 1, 'Board: between lanes the place pushes the cards');
      await page.mouse.up();
      await did('a drop in a lane', 'card move handbook Next Doing Office');

      // Forty columns and five hundred cards: only what is near is drawn, and
      // the card in focus and one on its way stay.
      const jobs = page.getByRole('group', { name: 'Many jobs', exact: true });
      const jobsBox = page.getByRole('group', { name: 'Many jobs scroll' });
      await jobsBox.scrollIntoViewIfNeeded();
      const cardsDrawn = () => jobs.getByRole('listitem').count();
      assert((await cardsDrawn()) <= 120, `Board: ${await cardsDrawn()} of 578 cards are drawn`);
      await jobs.locator('[tabindex="0"]').focus();
      await press('End');
      await at('End reaches a card that was not drawn', 'Job 500');
      await jobsBox.evaluate((el) => (el.scrollTop = 0));
      await cardIn(jobs, /^Job 1$/).waitFor();
      await at('scrolled away, the focus stays', 'Job 500');
      assert((await cardsDrawn()) <= 120, `Board: ${await cardsDrawn()} of 578 cards are drawn once scrolled`);
      await press('Control+End');
      await at("Ctrl+End reaches the last column's", 'Job 578');
      await jobs.evaluate((el) => (el.scrollLeft = 0));
      await jobsBox.evaluate((el) => (el.scrollTop = 0));
      await cardIn(jobs, /^Job 1$/).waitFor();
      await jobsBox.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      const area = await jobsBox.boundingBox();
      await page.mouse.move(...(await mid(cardIn(jobs, /^Job 1$/))));
      await page.mouse.down();
      await page.mouse.move(area.x + 60, area.y + area.height - 4, { steps: 5 });
      await eventually(async () => (await jobsBox.evaluate((el) => el.scrollTop)) > 2500).catch(() => assert.fail('Board: a card held at the edge does not scroll'));
      assert.equal(await page.locator('[data-carried]').textContent(), 'Job 1', 'Board: the card on its way was let go of when its column scrolled');
      await press('Escape');
      await page.mouse.up();

      // Columns put in order (T019): a heading is the first stop of its column,
      // opens a menu, and moves with Ctrl+Shift and an arrow or by dragging;
      // the last one stays.
      const arranged = page.getByRole('group', { name: 'Jobs to arrange' });
      const headings = () => arranged.locator('tr').first().getByRole('button').allTextContents();
      const heading = (name) => arranged.getByRole('button', { name, exact: true });
      const order = async (what, want) => eventually(async () => (await headings()).join() === want).catch(async () => assert.fail(`Board: ${what}: the columns are ${await headings()}`));
      const [one, two, three, fixed] = await headings();
      await heading(one).focus();
      await press('ArrowRight');
      await at('→ from a heading to the next', two);
      await press('Enter');
      await did('Enter on a heading opens its menu', `column menu ${two}`);
      await press('Control+Shift+ArrowLeft');
      await order('Ctrl+Shift+←', [two, one, three, fixed].join());
      await at('the focus goes with the column', two);
      await press('Control+Shift+ArrowRight', 'Control+Shift+ArrowRight', 'Control+Shift+ArrowRight');
      await order('Ctrl+Shift+→ stops before the last', [one, three, two, fixed].join());
      await arranged.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      const pull = async (name, to) => {
        const b = await heading(to).boundingBox();
        await page.mouse.move(...(await mid(heading(name))));
        await page.mouse.down();
        await page.mouse.move(b.x - 4, b.y + 8, { steps: 6 });
      };
      await pull(two, one);
      await arranged.locator('[data-drop-line]').waitFor();
      await press('Escape');
      await page.mouse.up();
      await order('Escape leaves the columns', [one, three, two, fixed].join());
      await pull(two, one);
      await page.mouse.up();
      await order('a column is dragged', [two, one, three, fixed].join());
      await pull(fixed, one);
      assert.equal(await arranged.locator('[data-drop-line]').count(), 0, 'Board: the last column can be dragged');
      await page.mouse.up();
      // SortList: an eye says what it does, and the last has no grip.
      const shownList = page.getByRole('region', { name: 'SortList' }).or(page.locator('#sort-list'));
      await shownList.getByRole('button', { name: 'Hide No Status' }).first().click();
      await did('an eye', 'sort eye No Status');
      await shownList.getByRole('button', { name: 'Show No Status' }).first().waitFor();
      assert.equal(await shownList.getByRole('button', { name: 'Move No Status' }).count(), 0, 'SortList: a fixed entry has a grip');

      // A finger (T009): a swipe scrolls the board, a hold picks the card up.
      const touching = await browser.newContext({ viewport: PHONE, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
      const hand = await touching.newPage();
      hand.setDefaultTimeout(15000);
      hand.on('pageerror', (e) => failures.push(`page error: ${e.message}`));
      await hand.goto(base);
      const small = hand.getByRole('group', { name: 'Jobs on a phone' });
      const heldCard = cardIn(small, 'Check the backups');
      await heldCard.scrollIntoViewIfNeeded();
      const finger = await touching.newCDPSession(hand);
      const touch = (type, ...points) => finger.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y]) => ({ x, y })) });
      const slide = async (from, to, y) => {
        for (let i = 1; i <= 10; i++) {
          await touch('touchMove', [from + ((to - from) * i) / 10, y]);
          await hand.waitForTimeout(16);
        }
      };
      const along = () => small.evaluate((el) => el.scrollLeft);
      const seen = hand.getByTestId('last');
      const [hx, hy] = [260, (await heldCard.boundingBox()).y + 40];
      await touch('touchStart', [hx, hy]);
      await slide(hx, 60, hy);
      assert.equal(await hand.locator('[data-carried]').count(), 0, 'Board: a swipe picks a card up');
      await touch('touchEnd');
      assert((await along()) > 80, 'Board: a swipe does not scroll the board');
      await hand.waitForTimeout(500);
      assert.equal(await seen.textContent(), '', 'Board: a swipe did something to a card');
      await small.evaluate((el) => (el.scrollLeft = 0));
      await hand.waitForTimeout(100);
      await touch('touchStart', [100, hy]);
      await hand.waitForTimeout(450);
      await touch('touchEnd');
      await hand.waitForTimeout(500);
      assert.equal(await seen.textContent(), '', 'Board: a card held and let go of opens');
      await hand.touchscreen.tap(100, hy);
      await eventually(async () => (await seen.textContent()) === 'card open backups').catch(() => assert.fail('Board: a tap does not open a card'));
      await touch('touchStart', [100, hy]);
      await hand.waitForTimeout(450);
      await slide(100, 180, hy);
      assert.equal(await along(), 0, 'Board: the board scrolls under a card a finger holds');
      assert.equal(await hand.locator('[data-carried]').count(), 1, 'Board: a finger that held a card does not pick it up');
      await slide(180, 386, hy);
      await hand.locator('[data-landing]').waitFor();
      assert((await along()) > 0, 'Board: a card held at the screen\'s edge does not scroll the board');
      await touch('touchEnd');
      await eventually(async () => /^card move backups Doing (Next|Review)$/.test(await seen.textContent())).catch(async () => assert.fail(`Board: a finger's drop: "${await seen.textContent()}"`));
      await touching.close();
    }
    throw 'done';
  }

  // Select: open with the keyboard, arrows move, a letter jumps, Enter picks,
  // Escape closes and gives focus back to the trigger.
  const fruit = page.getByRole('combobox', { name: 'Fruit' });
  await fruit.focus();
  await page.keyboard.press('ArrowDown');
  const listbox = page.getByRole('listbox');
  await listbox.waitFor();
  // Base UI highlights the chosen option (Banana) a moment after the list
  // shows. An arrow pressed before that has no highlight to move from, so it
  // never reached Cherry: the step failed now and then in CI (#375). Wait for
  // the starting point, not only for the list.
  await page.locator('[role=option][data-highlighted]', { hasText: 'Banana' }).waitFor();
  await page.keyboard.press('ArrowDown');
  await eventually(async () => (await page.locator('[role=option][data-highlighted]').textContent())?.includes('Cherry'));
  await page.keyboard.type('d');
  await eventually(async () => (await page.locator('[role=option][data-highlighted]').textContent())?.includes('Damson'));
  await page.keyboard.press('Enter');
  await eventually(async () => (await fruit.textContent())?.includes('Damson'));
  await fruit.focus();
  await page.keyboard.press('ArrowDown');
  await listbox.waitFor();
  await page.keyboard.press('Escape');
  await listbox.waitFor({ state: 'hidden' });
  assert(await fruit.evaluate((el) => el === document.activeElement), 'Select: Escape did not return focus to the trigger');

  // Checkbox and Switch: Space toggles.
  const unchecked = page.getByRole('checkbox', { name: 'Unchecked' });
  await unchecked.focus();
  await page.keyboard.press('Space');
  assert.equal(await unchecked.getAttribute('aria-checked'), 'true', 'Checkbox: Space did not check it');
  const off = page.getByRole('switch', { name: 'Off' });
  await off.focus();
  await page.keyboard.press('Space');
  assert.equal(await off.getAttribute('aria-checked'), 'true', 'Switch: Space did not turn it on');

  // Tabs (spec 020, R6): a tab row is a tablist, the arrow keys move and
  // select, and the selected tab is the one with aria-selected. The hand-built
  // rows had no tab role and ignored the arrows.
  const general = page.getByRole('tab', { name: 'General' });
  await general.focus();
  await page.keyboard.press('ArrowRight');
  const access = page.getByRole('tab', { name: 'Access' });
  await eventually(async () => (await access.getAttribute('aria-selected')) === 'true').catch(() => {
    assert.fail('Tabs: ArrowRight did not select the next tab');
  });
  assert(await access.evaluate((el) => el === document.activeElement), 'Tabs: ArrowRight did not move focus');
  assert.equal(await general.getAttribute('aria-selected'), 'false', 'Tabs: two tabs selected');
  assert.equal(await page.getByRole('tablist', { name: 'Settings sections' }).count(), 1, 'Tabs: no named tablist');
  assert.equal(await page.getByRole('tab', { name: 'Two' }).getAttribute('aria-disabled'), 'true', 'Tabs: a disabled tab is not marked');

  // ToggleGroup: the arrows move between items, Space presses one, and choose
  // one keeps a choice (pressing the pressed item again leaves it pressed).
  const appearance = page.getByRole('group', { name: 'Appearance' });
  const system = appearance.getByRole('button', { name: 'System' });
  await system.focus();
  await page.keyboard.press('ArrowRight');
  const darkItem = appearance.getByRole('button', { name: 'Dark' });
  assert(await darkItem.evaluate((el) => el === document.activeElement), 'ToggleGroup: ArrowRight did not move focus');
  await page.keyboard.press('Space');
  await eventually(async () => (await darkItem.getAttribute('aria-pressed')) === 'true').catch(() => {
    assert.fail('ToggleGroup: Space did not press the item');
  });
  assert.equal(await system.getAttribute('aria-pressed'), 'false', 'ToggleGroup: choose one left two pressed');
  await page.keyboard.press('Space');
  await page.waitForTimeout(100);
  assert.equal(await darkItem.getAttribute('aria-pressed'), 'true', 'ToggleGroup: choose one was emptied');
  // A ranked item, pressed, is filled in its level's colour, not the tint
  // (owner, spec 020: the role choice keeps its rank colours).
  const member = page.getByRole('group', { name: 'Access' }).getByRole('button', { name: 'Member' });
  const fill = await member.evaluate((el) => {
    const probe = document.createElement('i');
    probe.style.color = 'var(--color-rank-member)';
    document.body.append(probe);
    const want = getComputedStyle(probe).color;
    probe.remove();
    return { got: getComputedStyle(el).backgroundColor, want };
  });
  assert.equal(fill.got, fill.want, 'ToggleGroup: a pressed ranked item is not filled in its rank colour');

  const colours = page.getByRole('group', { name: 'Colours' });
  const green = colours.getByRole('button', { name: 'Green' });
  await green.click();
  await eventually(async () => (await green.getAttribute('aria-pressed')) === 'true');
  assert.equal(await colours.getByRole('button', { name: 'Red' }).getAttribute('aria-pressed'), 'true', 'ToggleGroup: multiple dropped the first choice');

  // A disabled Button: marked for the look, and a click does nothing.
  const disabled = page.getByRole('button', { name: 'Disabled' }).first();
  assert.notEqual(await disabled.getAttribute('data-disabled'), null, 'Button: disabled has no data-disabled');
  await disabled.click({ force: true });
  assert.equal(await last.textContent(), '', 'Button: a disabled button ran its click');
  // The same for one with only an icon: its tooltip trigger kept `disabled`
  // to itself and the button stayed clickable (found by review).
  const disabledIcon = page.getByRole('button', { name: 'Remove (disabled)' });
  assert.notEqual(await disabledIcon.getAttribute('data-disabled'), null, 'Button: a disabled icon-only button has no data-disabled');
  await disabledIcon.click({ force: true });
  assert.equal(await last.textContent(), '', 'Button: a disabled icon-only button ran its click');

  // A button's label sits in the middle (spec 020, US2): the rows of ink above
  // the capitals and below the baseline differ by at most 1px, at both sizes,
  // in both of the app's fonts, measured from the rendered pixels with the
  // fonts loaded. The owner saw a label sit low in a preview page that never
  // loaded the app's fonts; the font's normal line box puts Inter 2px low in a
  // small button, which this catches.
  for (const font of ['brand', 'sans']) {
    await page.evaluate((f) => {
      if (f === 'brand') document.documentElement.dataset.font = 'brand';
      else delete document.documentElement.dataset.font;
      return document.fonts.ready;
    }, font);
    for (const id of ['centre-md', 'centre-sm']) {
      const png = await page.getByTestId(id).screenshot();
      const ink = await page.evaluate(async (b64) => {
        const img = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob());
        const canvas = new OffscreenCanvas(img.width, img.height);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const d = ctx.getImageData(0, 0, img.width, img.height).data;
        const at = (x, y) => d.slice((y * img.width + x) * 4, (y * img.width + x) * 4 + 3);
        // The fill, sampled left of the label; ink is any pixel far from it.
        const fill = at(4, img.height >> 1);
        const far = (p) => Math.abs(p[0] - fill[0]) + Math.abs(p[1] - fill[1]) + Math.abs(p[2] - fill[2]) > 200;
        let top = -1;
        let bottom = -1;
        for (let y = 0; y < img.height; y++) {
          for (let x = 6; x < img.width - 6; x++) {
            if (far(at(x, y))) {
              if (top < 0) top = y;
              bottom = y;
              break;
            }
          }
        }
        return { above: top, below: img.height - 1 - bottom };
      }, png.toString('base64'));
      assert(ink.above > 0 && ink.below > 0, `Button ${id} (${font}): no label ink found`);
      assert(
        Math.abs(ink.above - ink.below) <= 1,
        `Button ${id} (${font}): the label is off centre, ${ink.above}px above and ${ink.below}px below`,
      );
    }
  }
  await page.evaluate(() => {
    document.documentElement.dataset.font = 'brand';
  });

  // Dialog: opens with focus inside, Tab stays inside, Escape closes and
  // returns focus to the button that opened it.
  const opener = page.getByRole('button', { name: 'Open dialog' });
  await opener.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Workspace settings' });
  await dialog.waitFor();
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab');
    // Base UI keeps focus in with guard elements on either side of the popup:
    // focus lands on a guard for a moment and is sent back in.
    const inside = async () => dialog.evaluate((d) => d.contains(document.activeElement));
    await eventually(inside).catch(async () => {
      const where = await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 120));
      throw new Error(`Dialog: Tab ${i + 1} left the dialog, to ${where}`);
    });
  }
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  assert(await opener.evaluate((el) => el === document.activeElement), 'Dialog: focus did not return to the button that opened it');

  // SidePanel (spec 007): focus goes in when it opens; the first Escape in a
  // text field only leaves the field, the second closes the panel; focus
  // returns to the button that opened it. No trap: the page stays usable.
  const panelOpener = page.getByRole('button', { name: 'Open side panel' });
  await panelOpener.focus();
  await page.keyboard.press('Enter');
  const sidePanel = page.getByRole('complementary', { name: 'Row preview' });
  await sidePanel.waitFor();
  await eventually(async () => sidePanel.evaluate((p) => p.contains(document.activeElement)));
  await sidePanel.getByRole('textbox', { name: 'Notes' }).focus();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  assert(await sidePanel.isVisible(), 'SidePanel: Escape in a text field closed the panel');
  await page.keyboard.press('Escape');
  await sidePanel.waitFor({ state: 'hidden' });
  assert(await panelOpener.evaluate((el) => el === document.activeElement), 'SidePanel: focus did not return to the button that opened it');

  // Menu (spec 010): the hand-built menus had none of this, which is why
  // every menu now goes through ui/Menu. Enter opens it on the first item;
  // ↓ moves; typing jumps; → opens the submenu and ← closes it; Escape closes
  // the menu and focus returns to the button; a disabled item is skipped by
  // nothing but cannot fire; every item's icon is hidden from screen readers.
  const menuOpener = page.getByRole('button', { name: 'Page actions' });
  await menuOpener.focus();
  await page.keyboard.press('Enter');
  const menuPopup = page.getByRole('menu', { name: 'Page actions' });
  await menuPopup.waitFor();
  // Base UI's Menu.Trigger marks itself data-pressed while its menu is open;
  // the button must not take that for its own pressed toggle (spec 020: the
  // tint turned every open menu's button raspberry, found by review).
  assert.equal(await menuOpener.getAttribute('data-pressed'), null, 'Button: an open menu made its trigger look pressed');
  const focusedItem = async () => page.evaluate(() => document.activeElement?.textContent?.trim() ?? '');
  await eventually(async () => (await focusedItem()) === 'Open in new tab').catch(() => {
    throw new Error('Menu: Enter did not open the menu on its first item');
  });
  await page.keyboard.press('ArrowDown');
  await eventually(async () => (await focusedItem()).startsWith('Add to favorites')).catch(() => {
    throw new Error('Menu: ArrowDown did not move to the next item');
  });
  await page.keyboard.press('m');
  await eventually(async () => (await focusedItem()).startsWith('Move to')).catch(() => {
    throw new Error('Menu: typing "m" did not jump to an item starting with it');
  });
  // Typeahead lands on the first "M…": Move to workspace (the submenu).
  await page.keyboard.press('ArrowRight');
  const sub = page.getByRole('menuitem', { name: 'Design' });
  await sub.waitFor();
  await eventually(async () => (await focusedItem()) === 'Design').catch(() => {
    throw new Error('Menu: ArrowRight did not open the submenu on its first entry');
  });
  await page.keyboard.press('ArrowLeft');
  await sub.waitFor({ state: 'hidden' });
  await page.keyboard.press('Escape');
  await menuPopup.waitFor({ state: 'hidden' });
  assert(await menuOpener.evaluate((el) => el === document.activeElement), 'Menu: focus did not return to the button that opened it');
  await menuOpener.click();
  await menuPopup.waitFor();
  const hiddenIcons = await menuPopup.evaluate((m) =>
    [...m.querySelectorAll('[role^="menuitem"]')].every((it) => {
      const svgs = it.querySelectorAll('svg.menu-icon');
      return svgs.length <= 1 && [...svgs].every((s) => s.getAttribute('aria-hidden') === 'true');
    }),
  );
  assert(hiddenIcons, 'Menu: an item icon is not hidden from screen readers, or an item has two');
  await page.keyboard.press('Escape');
  await menuPopup.waitFor({ state: 'hidden' });

  // Popover (spec 004): opens from its trigger with focus inside; Tab stays
  // inside; a Select in it opens and picks without closing the panel (its
  // list is in a portal of its own); the first Escape closes only an open
  // list, the next the panel, and focus returns to the trigger; a click
  // outside closes it too. The chart settings live in one, so a panel that
  // closed on picking a kind would be unusable.
  const popOpener = page.getByRole('button', { name: 'Chart settings' });
  await popOpener.focus();
  await page.keyboard.press('Enter');
  const popover = page.getByRole('dialog', { name: 'Chart settings' });
  await popover.waitFor();
  await eventually(async () => popover.evaluate((p) => p.contains(document.activeElement)));
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('Tab');
    await eventually(async () => popover.evaluate((p) => p.contains(document.activeElement))).catch(() => {
      throw new Error(`Popover: Tab ${i + 1} left the panel`);
    });
  }
  const popKind = popover.getByRole('combobox', { name: 'Chart' });
  await popKind.click();
  await page.getByRole('option', { name: 'Donut', exact: true }).click();
  await eventually(async () => (await popKind.textContent())?.includes('Donut'));
  assert(await popover.isVisible(), 'Popover: picking an option in a Select inside it closed the panel');
  await popKind.focus();
  await page.keyboard.press('ArrowDown');
  await page.getByRole('listbox').waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('listbox').waitFor({ state: 'hidden' });
  assert(await popover.isVisible(), 'Popover: the Escape that closed a list inside it closed the panel too');
  await page.keyboard.press('Escape');
  await popover.waitFor({ state: 'hidden' });
  assert(await popOpener.evaluate((el) => el === document.activeElement), 'Popover: focus did not return to the button that opened it');
  await popOpener.click();
  await popover.waitFor();
  await page.mouse.click(5, 5);
  await popover.waitFor({ state: 'hidden' });

  // CenterPanel: focus in, Tab stays inside, the first Escape in a text field
  // leaves the field and the second closes, focus returns; a click on the
  // dimmed page closes it too.
  const centerOpener = page.getByRole('button', { name: 'Open centre panel' });
  await centerOpener.focus();
  await page.keyboard.press('Enter');
  const centerPanel = page.getByRole('dialog', { name: 'Focused preview' });
  await centerPanel.waitFor();
  await eventually(async () => centerPanel.evaluate((p) => p.contains(document.activeElement)));
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab');
    const inside = await centerPanel.evaluate((p) => p.contains(document.activeElement));
    assert(inside, `CenterPanel: Tab ${i + 1} left the panel`);
  }
  // Tabbing passed the Close button, whose tooltip opens on keyboard focus
  // after a delay. While it is open, Escape closes the tooltip and is marked
  // handled (Base UI's useDismiss: preventDefault, and stopPropagation), as a
  // tooltip should. On a slow runner the delay can still be running when
  // focus moves on, so the tooltip opens late and takes the first Escape;
  // the second then only leaves the field (#214's CI run). Wait it out.
  await centerPanel.getByRole('textbox', { name: 'Summary' }).focus();
  await eventually(async () => (await page.locator('.ui-tooltip').count()) === 0);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  assert(await centerPanel.isVisible(), 'CenterPanel: Escape in a text field closed the panel');
  await page.keyboard.press('Escape');
  await centerPanel.waitFor({ state: 'hidden' });
  assert(await centerOpener.evaluate((el) => el === document.activeElement), 'CenterPanel: focus did not return to the button that opened it');
  await centerOpener.click();
  await centerPanel.waitFor();
  await page.mouse.click(5, 5);
  await centerPanel.waitFor({ state: 'hidden' });

  // AlertDialog, destructive: Cancel has focus, a click outside does not
  // close it, Escape does.
  const del = page.getByRole('button', { name: 'Delete…' });
  await del.focus();
  await page.keyboard.press('Enter');
  const alertDialog = page.getByRole('alertdialog', { name: 'Delete this page?' });
  await alertDialog.waitFor();
  await eventually(async () => (await page.evaluate(() => document.activeElement?.textContent)) === 'Cancel');
  await page.mouse.click(5, 5);
  await page.waitForTimeout(200);
  assert(await alertDialog.isVisible(), 'AlertDialog: a click outside closed it');
  await page.keyboard.press('Escape');
  await alertDialog.waitFor({ state: 'hidden' });
  assert.equal(await last.textContent(), '', 'AlertDialog: closing it confirmed it');
} catch (e) {
  if (e !== 'done') failures.push(e.stack || String(e));
} finally {
  await browser?.close();
  vite.kill();
}

// A changed section is a warning: it may be exactly what the pull request
// set out to change. In CI it goes to the job summary with the shots.
if (changes.length) {
  console.warn(`catalog: ${changes.length} section(s) look different from the reference\n` + changes.map((c) => '  ' + c).join('\n'));
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      `### Component catalogue${next ? ' (web-next)' : ''}: ${changes.length} section(s) look different from main\n\n` +
        changes.map((c) => `- ${c.split(' (')[0]}`).join('\n') +
        '\n\nIf the pull request is meant to change them, this is expected. The shots are in the catalog-actual artifact.\n',
    );
    for (const c of changes) console.log(`::warning title=Component catalogue${next ? ' (web-next)' : ''}::${c.split(' (')[0]}`);
  }
}
if (failures.length) {
  console.error(`catalog: ${failures.length} problem(s)\n` + failures.map((f) => '  ' + f).join('\n'));
  process.exit(1);
}
console.log(
  update
    ? `catalog: reference shots written to ${baselines}`
    : shotsOnly
      ? 'catalog: shots taken'
      : `catalog: axe is clean and the keyboard works${changes.length ? '' : '; every section matches its reference (where one was drawn)'}`,
);
