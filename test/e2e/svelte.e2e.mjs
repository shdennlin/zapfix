// Real browser, real Svelte dev build: pick two elements, write a note on each, send once.
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { readFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../fixture/', import.meta.url));
rmSync(join(root, '.pick-notes'), { recursive: true, force: true });

const server = await createServer({ root, configFile: join(root, 'vite.config.js'), server: { port: 5199, strictPort: true }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();
let failed = null;
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  await page.goto('http://localhost:5199/');
  await page.waitForSelector('[data-testid="card"]');
  await page.waitForSelector('[data-pick-notes]', { state: 'attached' });

  // Pick mode is off: a click on the page still reaches the page.
  const tray = page.locator('[data-pick-notes] >> .tray');
  assert.equal(await tray.locator('[data-act="send"]').isDisabled(), true, 'nothing to send yet');

  // The round button: a click opens the dock, a drag moves it (and does not open it), the place is kept
  // across a reload, stays inside the window, and a double click puts it back.
  const fab = page.locator('[data-pick-notes] >> .fab');
  const at = () => fab.boundingBox();
  const expanded = () => fab.getAttribute('aria-expanded');
  assert.equal(await expanded(), 'false', 'starts folded');
  await fab.click();
  assert.equal(await expanded(), 'true', 'a click opens the dock');
  await fab.click();
  assert.equal(await expanded(), 'false', 'and closes it');
  const home = await at();
  await page.mouse.move(home.x + home.width / 2, home.y + home.height / 2);
  await page.mouse.down();
  await page.mouse.move(home.x + home.width / 2 - 300, home.y + home.height / 2 - 200, { steps: 6 });
  await page.mouse.up();
  const moved = await at();
  assert.ok(Math.abs(moved.x - (home.x - 300)) < 3 && Math.abs(moved.y - (home.y - 200)) < 3, `moved by the drag: ${JSON.stringify([home, moved])}`);
  assert.equal(await expanded(), 'false', 'a drag does not open the dock');
  await page.reload();
  await page.waitForSelector('[data-pick-notes]', { state: 'attached' });
  await page.waitForTimeout(200);
  const again = await at();
  assert.ok(Math.abs(again.x - moved.x) < 3 && Math.abs(again.y - moved.y) < 3, 'position kept after a reload');
  const g2 = await at();
  await page.mouse.move(g2.x + g2.width / 2, g2.y + g2.height / 2);
  await page.mouse.down();
  await page.mouse.move(-500, -500, { steps: 4 });
  await page.mouse.up();
  const edge = await at();
  assert.ok(edge.x >= 0 && edge.y >= 0, `kept inside the window: ${JSON.stringify(edge)}`);
  await fab.dblclick();
  const back = await at();
  assert.ok(Math.abs(back.x - home.x) < 3 && Math.abs(back.y - home.y) < 3, 'double click goes back to the corner');

  const shots = process.env.PN_SHOTS;
  const shot = async (name) => shots && (await page.screenshot({ path: `${shots}/${name}.png`, clip: { x: 600, y: 360, width: 400, height: 340 } }));
  await shot('1-folded');
  // Help and Settings.
  await fab.click();
  await shot('2-dock');
  const sr = (sel) => page.locator(`[data-pick-notes] >> ${sel}`);
  await sr('[data-act="help"]').click();
  assert.match(await sr('[data-panel="help"]').textContent(), /Start or stop picking/);
  await shot('3-help');
  assert.equal(await sr('[data-act="help"]').getAttribute('aria-expanded'), 'true');
  await sr('[data-act="settings"]').click();
  assert.equal(await sr('[data-panel="help"]').isVisible(), false, 'one panel at a time');
  assert.match(await sr('[data-panel="settings"]').textContent(), /\.pick-notes\/batches/);
  await shot('4-settings');
  const copyBox = sr('[data-setting="copyPrompt"]');
  assert.equal(await copyBox.isChecked(), true, 'copying the sentence is on by default');
  await copyBox.uncheck();
  await page.reload();
  await page.waitForSelector('[data-pick-notes]', { state: 'attached' });
  await sr('[data-act="settings"]').click();
  assert.equal(await sr('[data-setting="copyPrompt"]').isChecked(), false, 'a setting is kept after a reload');
  await sr('[data-setting="copyPrompt"]').check();
  await page.keyboard.press('Escape');
  assert.equal(await sr('[data-panel="settings"]').isVisible(), false, 'Escape closes the panel');

  await page.keyboard.press('Alt+KeyP');
  await page.hover('[data-testid="card"] h2');
  const label = await page.locator('[data-pick-notes] >> .card .file').textContent();
  assert.match(label, /Card\.svelte:\d+/, `hover card names the component file and line, got ${label}`);
  assert.equal(await page.locator('[data-pick-notes] >> .card .name').textContent(), 'Card.svelte');
  if (process.env.PN_SHOTS) await page.screenshot({ path: `${process.env.PN_SHOTS}/5-card.png`, clip: { x: 0, y: 0, width: 600, height: 300 } });
  assert.match(await page.locator('[data-pick-notes] >> .card .meta').textContent(), /^h2 · \d+×\d+$/);

  // The page's own widgets must not see the pointer in pick mode (menus open on pointerdown) ...
  await page.click('.go');
  assert.equal(await page.evaluate(() => window.__pointerdown ?? false), false, 'the page got no pointerdown while picking');
  // ... and the note box stays above a page layer with a huge z-index.
  const covered = await page.evaluate(() => {
    const host = document.querySelector('[data-pick-notes]');
    const area = host.shadowRoot.querySelector('textarea');
    const r = area.getBoundingClientRect();
    // elementFromPoint skips layers with pointer-events: none, so let the cover take the pointer for the check.
    const cover = document.querySelector('.cover');
    cover.style.pointerEvents = 'auto';
    const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    cover.style.pointerEvents = 'none';
    return top !== host;
  });
  assert.equal(covered, false, 'the note box is not hidden behind a z-index: 9999 layer');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('[data-pick-notes] >> textarea').count(), 0, 'Escape closes the note box');
  await page.hover('[data-testid="card"] h2');

  // Arrow keys walk the element tree while picking.
  const meta = () => page.locator('[data-pick-notes] >> .card .meta').textContent();
  const key = (k) => page.keyboard.press(k);
  assert.match(await meta(), /^h2/);
  await key('ArrowUp');
  assert.match(await meta(), /^section\.card/, 'up: the parent');
  await key('ArrowUp');
  assert.match(await meta(), /^main/, 'up again: the next parent');
  await key('ArrowDown');
  assert.match(await meta(), /^section\.card/, 'down: back to where we came from');
  await key('ArrowDown');
  assert.match(await meta(), /^h2/, 'down again: the heading');
  await key('ArrowDown');
  assert.match(await meta(), /^h2/, 'down: nothing below a heading that only holds text');
  await key('ArrowRight');
  assert.match(await meta(), /^button\.go/, 'right: the next sibling');
  await key('ArrowRight');
  assert.match(await meta(), /^button\.go/, 'right: nothing after the last one');
  await key('ArrowLeft');
  assert.match(await meta(), /^h2/, 'left: the previous sibling');
  // A shake of the hand does not take the choice back; a real move does.
  await key('ArrowUp');
  const h2box = await page.locator('[data-testid="card"] h2').boundingBox();
  const mx = h2box.x + h2box.width / 2;
  const my = h2box.y + h2box.height / 2;
  await page.mouse.move(mx + 3, my + 3);
  assert.match(await meta(), /^section\.card/, 'a small mouse move keeps the keyboard choice');
  const titleBox = await page.locator('#title').boundingBox();
  await page.mouse.move(titleBox.x + 20, titleBox.y + titleBox.height / 2, { steps: 4 });
  assert.match(await meta(), /^h1/, 'a real mouse move takes over again');
  // The arrows never scroll the page while picking (the fixture page is tall enough to scroll).
  assert.ok(await page.evaluate(() => document.documentElement.scrollHeight > innerHeight + 1000), 'the page can scroll');
  assert.equal(await page.evaluate(() => window.scrollY), 0, 'and did not');
  await page.hover('[data-testid="card"] h2');

  // A native modal dialog lives in the browser's top layer, above every z-index, and the page behind it is inert.
  // The picker must be above it and usable inside it.
  const hostIsTopAt = (sel) =>
    page.evaluate((s) => {
      const host = document.querySelector('[data-pick-notes]');
      const el = host.shadowRoot.querySelector(s);
      const was = el.style.pointerEvents;
      el.style.pointerEvents = 'auto'; // elementFromPoint skips layers with pointer-events: none (the hover card)
      const r = el.getBoundingClientRect();
      const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      el.style.pointerEvents = was;
      return top === host;
    }, sel);
  await page.evaluate(() => document.getElementById('dlg').showModal());
  await page.waitForFunction(() => document.querySelector('[data-pick-notes]').parentElement === document.getElementById('dlg'));
  await page.hover('.in-dialog');
  assert.equal(await hostIsTopAt('.card'), true, 'the hover card is above the modal dialog');
  assert.equal(await hostIsTopAt('.fab'), true, 'and so is the round button');
  assert.match(await page.locator('[data-pick-notes] >> .card .file').textContent(), /App\.svelte:\d+/);
  await page.click('.in-dialog');
  const dlgArea = page.locator('[data-pick-notes] >> textarea');
  await dlgArea.fill('Inside the dialog');
  assert.equal(await dlgArea.inputValue(), 'Inside the dialog', 'the note box takes typing while a modal dialog is open');
  assert.equal(await hostIsTopAt('.pop'), true, 'the note box is above the dialog');
  await page.keyboard.press('Escape');
  assert.equal(await dlgArea.count(), 0, 'Escape closed the note box');
  assert.equal(await page.evaluate(() => document.getElementById('dlg').open), true, 'and left the dialog open');
  await page.click('.in-dialog');
  await dlgArea.fill('A note on the dialog');
  await page.keyboard.press('Control+Enter');
  assert.equal(await page.locator('[data-pick-notes] >> .pin').count(), 1, 'a note was added inside the dialog');
  await page.evaluate(() => document.getElementById('dlg').close());
  await page.waitForFunction(() => document.querySelector('[data-pick-notes]').parentElement === document.documentElement);
  await page.evaluate(() => window.dispatchEvent(new Event('resize')));
  assert.equal(await page.locator('[data-pick-notes] >> .pin').count(), 0, 'no pin in the corner for an element that is hidden now');
  await page.locator('[data-pick-notes] >> [data-act="clear"]').click();
  // A [popover] opened after the picker must not cover it either.
  await page.evaluate(() => document.getElementById('pop').showPopover());
  await page.waitForTimeout(150);
  assert.equal(await hostIsTopAt('.fab'), true, 'the round button is above a popover opened after it');
  await page.evaluate(() => document.getElementById('pop').hidePopover());
  // An auto popover closes on a press outside it: writing a note on something inside it must not close it.
  const popOpen = () => page.evaluate(() => document.getElementById('menu').matches(':popover-open'));
  await page.evaluate(() => document.getElementById('menu').showPopover());
  await page.waitForFunction(() => document.querySelector('[data-pick-notes]').parentElement === document.getElementById('menu'));
  await page.click('#menu');
  const popArea = page.locator('[data-pick-notes] >> textarea');
  await popArea.click();
  await page.waitForTimeout(150);
  assert.equal(await popOpen(), true, 'clicking into the note box leaves the popover open');
  await popArea.fill('Inside the popover');
  assert.equal(await popArea.inputValue(), 'Inside the popover');
  await page.keyboard.press('Escape');
  assert.equal(await popArea.count(), 0, 'Escape closed the note box');
  assert.equal(await popOpen(), true, 'and left the popover open');
  await page.evaluate(() => document.getElementById('menu').hidePopover());
  await page.waitForFunction(() => document.querySelector('[data-pick-notes]').parentElement === document.documentElement);
  await page.hover('[data-testid="card"] h2');

  // Note 1: the card heading.
  // Chosen with the keyboard: up to the card and back down to the heading, then Enter.
  await page.hover('[data-testid="card"] h2');
  await key('ArrowUp');
  await key('ArrowDown');
  await key('Enter');
  assert.equal(await page.locator('[data-pick-notes] >> textarea').count(), 1, 'Enter opens the note box');
  // With the note box open the arrows belong to the text: they move the caret and not the choice.
  const area = page.locator('[data-pick-notes] >> textarea');
  await area.fill('abc');
  await key('ArrowLeft');
  await page.keyboard.type('X');
  assert.equal(await area.inputValue(), 'abXc', 'arrows move the caret in the note box');

  // The layers above the note box: the path down to the element. A click, or Alt+Up and Alt+Down, changes the target.
  const crumbs = () => page.locator('[data-pick-notes] >> .crumb').allTextContents();
  const chosen = () => page.locator('[data-pick-notes] >> .crumb[aria-current="true"]').textContent();
  const where = () => page.locator('[data-pick-notes] >> .where').textContent();
  const LAYERS = ['body', 'div#app', 'main', 'section.card', 'h2'];
  assert.deepEqual(await crumbs(), LAYERS);
  assert.equal(await chosen(), 'h2');
  assert.match(await where(), /Card\.svelte:5/, 'Enter had chosen the heading');
  await page.locator('[data-pick-notes] >> .crumb', { hasText: 'section.card' }).click();
  assert.match(await where(), /Card\.svelte:4/, 'a click on a layer changes the target');
  assert.equal(await chosen(), 'section.card');
  assert.deepEqual(await crumbs(), LAYERS, 'the layer below stays in the list');
  const sec = await page.locator('[data-testid="card"]').boundingBox();
  const hb = await page.locator('[data-pick-notes] >> .hl').boundingBox();
  assert.ok(Math.abs(hb.x - sec.x) < 2 && Math.abs(hb.width - sec.width) < 2 && Math.abs(hb.height - sec.height) < 2, 'the box follows the target');
  await key('Alt+ArrowUp');
  assert.equal(await chosen(), 'main', 'Alt+Up: the parent layer');
  await key('Alt+ArrowDown');
  assert.equal(await chosen(), 'section.card', 'Alt+Down: back to the layer below');
  await key('Alt+ArrowDown');
  assert.equal(await chosen(), 'h2');
  await key('Alt+ArrowDown');
  assert.equal(await chosen(), 'h2', 'nothing below the heading');
  assert.equal(await area.inputValue(), 'abXc', 'the text was not touched');
  // Note 1 is about the whole card: choose that layer before the note is added.
  await page.locator('[data-pick-notes] >> .crumb', { hasText: 'section.card' }).click();
  await page.locator('[data-pick-notes] >> textarea').fill('Make this heading smaller');
  await page.keyboard.press('Meta+Enter');
  // Note 2: a plain element in App.svelte.
  await page.click('#title');
  await page.locator('[data-pick-notes] >> textarea').fill('Add a subtitle under the title');
  await page.keyboard.press('Control+Enter');

  assert.equal(await page.locator('[data-pick-notes] >> .pin').count(), 2, 'two pins');
  // An existing note can be edited or removed, but its target is already set: no layers to choose.
  await page.locator('[data-pick-notes] >> .pin').first().click();
  assert.equal(await page.locator('[data-pick-notes] >> textarea').count(), 1);
  assert.equal(await page.locator('[data-pick-notes] >> .crumbs').count(), 0, 'no layers for a note that exists');
  assert.equal(await page.locator('[data-pick-notes] >> [data-act="remove"]').count(), 1);
  await page.keyboard.press('Escape');
  assert.match(await tray.textContent(), /Send 2/);

  await tray.locator('[data-act="send"]').click();
  await page.waitForFunction(() => document.querySelector('[data-pick-notes]').shadowRoot.querySelector('.msg').textContent.startsWith('Sent 2'));

  const file = (path) => readFileSync(join(root, '.pick-notes/batches', path), 'utf8');
  const inbox = JSON.parse(file('1/notes.json'));
  assert.equal(inbox.notes.length, 2);
  const [a, b] = inbox.notes;
  assert.equal(a.text, 'Make this heading smaller');
  assert.equal(a.source.framework, 'svelte');
  assert.match(a.source.file, /Card\.svelte$/);
  assert.equal(typeof a.source.line, 'number');
  assert.equal(a.target.tag, 'section', 'the note keeps the layer chosen in the breadcrumb, not the one that was first picked');
  assert.equal(a.source.line, 4);
  assert.equal(b.text, 'Add a subtitle under the title');
  assert.match(b.source.file, /App\.svelte$/);
  assert.equal(b.target.selector, '#title');
  // The built CLI reads what the browser sent and moves a note along.
  const bin = fileURLToPath(new URL('../../dist/cli/bin.js', import.meta.url));
  const cli = (...args) => execFileSync('node', [bin, ...args], { cwd: root, encoding: 'utf8' });
  const st = JSON.parse(cli('status', '--json'));
  assert.equal(st.batches[0].counts.new, 2);
  assert.match(st.batches[0].notes[0].source, /Card\.svelte:\d+/);
  assert.match(cli('next'), /#1 \[new\] Make this heading smaller/);
  cli('mark', '1', 'reviewed', '--summary', 'shrink the h2');
  assert.equal(JSON.parse(cli('status', '--json')).batches[0].notes[0].status, 'reviewed');
  assert.throws(() => execFileSync('node', [bin, 'mark', '1', 'verified', '--evidence', 'x'], { cwd: root, stdio: 'pipe' }), /cannot go to "verified"/);
  assert.match(file('1/notes.md'), /Card\.svelte:\d+/);
  assert.equal(await tray.locator('[data-act="send"]').isDisabled(), true, 'cleared after sending');

  // A second send while the first batch is still being worked on: nothing of the first one changes.
  const sent = (text) => page.waitForFunction((t) => document.querySelector('[data-pick-notes]').shadowRoot.querySelector('.msg').textContent.startsWith(t), text);
  const write = async (sel, text) => {
    if ((await sr('[data-act="pick"]').getAttribute('aria-pressed')) !== 'true') await page.keyboard.press('Alt+KeyP');
    await page.click(sel);
    await area.fill(text);
    await page.keyboard.press('Control+Enter');
  };
  const firstBatch = ['notes.json', 'notes.md', 'state.json'].map((f) => file(`1/${f}`));
  await sr('[data-act="settings"]').click();
  await sr('[data-setting="keepNotes"]').check();
  await sr('[data-act="settings"]').click();
  await write('#title', 'Second batch');
  await tray.locator('[data-act="send"]').click();
  await sent('Sent 1 as #3');
  assert.deepEqual(['notes.json', 'notes.md', 'state.json'].map((f) => file(`1/${f}`)), firstBatch, 'the first batch is as it was');
  assert.deepEqual(JSON.parse(file('2/notes.json')).notes.map((n) => [n.id, n.text]), [[3, 'Second batch']]);
  // Kept notes show the number the AI uses, and are not sent twice (also not after a reload).
  assert.equal(await sr('.pin').textContent(), '#3');
  assert.equal(await tray.locator('[data-act="send"]').isDisabled(), true, 'a kept note was already sent');
  await page.reload();
  await sr('.pin').waitFor();
  assert.equal(await sr('.pin').textContent(), '#3');
  await write('[data-testid="card"] h2', 'Third batch');
  assert.match(await tray.locator('[data-act="send"]').textContent(), /Send 1/);
  await tray.locator('[data-act="send"]').click();
  await sent('Sent 1 as #4');
  assert.deepEqual(JSON.parse(file('3/notes.json')).notes.map((n) => [n.id, n.text]), [[4, 'Third batch']]);
  // The CLI finds a note by its number alone, and a failed one does not hold up the others.
  const nextFix = () => JSON.parse(cli('next', '--for', 'fix', '--json')).id;
  cli('mark', '1', 'failed', '--summary', 'cannot place it');
  cli('mark', '4', 'reviewed', '--summary', 'p');
  assert.equal(JSON.parse(file('3/state.json')).notes['4'].status, 'reviewed');
  assert.equal(nextFix(), 4, 'the failed #1 comes after the reviewed #4');
  assert.match(cli('drop', '2', '4'), /#2 → dropped\n#4 → dropped/);
  assert.equal(nextFix(), 1, 'then the failed one');
  assert.match(cli('next'), /#3 \[new\] Second batch/);
  console.log('e2e ok:', a.source.file + ':' + a.source.line, '|', b.source.file + ':' + b.source.line);
} catch (e) {
  failed = e;
} finally {
  await browser.close();
  await server.close();
}
if (failed) {
  console.error(failed);
  process.exit(1);
}
