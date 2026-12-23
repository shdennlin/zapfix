// Real browser, real Vite: notes that were not sent yet survive a full reload and an HMR update.
// It edits source files, so it works on a copy of the fixture and removes it afterwards.
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const testDir = fileURLToPath(new URL('../', import.meta.url));
const root = mkdtempSync(join(testDir, '.tmp-draft-'));
let server, browser;
try {
  cpSync(join(testDir, 'fixture'), root, { recursive: true, filter: (p) => !p.includes('.pick-notes') });
  server = await createServer({ root, configFile: join(root, 'vite.config.js'), cacheDir: join(root, '.vite'), server: { port: 5198, strictPort: true }, logLevel: 'error' });
  await server.listen();
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  page.setDefaultTimeout(8000);
  // This is about updates that do reach the page; hold.e2e.mjs is about keeping them back.
  await page.addInitScript(() => localStorage.setItem('pick-notes:settings', JSON.stringify({ holdUpdates: false })));
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const sr = (sel) => page.locator(`[data-pick-notes] >> ${sel}`);
  const area = sr('textarea');
  const pin = (n) => sr('.pin').filter({ hasText: String(n) });
  const count = (loc, n, what) => loc.nth(n - 1).waitFor({ state: 'attached' }).then(async () => assert.equal(await loc.count(), n, what));
  const near = async (n, sel) => {
    await pin(n).waitFor();
    await page.waitForTimeout(100);
    const a = await pin(n).boundingBox();
    const b = await page.locator(sel).boundingBox();
    assert.ok(Math.abs(a.x + 10 - b.x) < 2 && Math.abs(a.y + 10 - b.y) < 2, `pin ${n} is on ${sel}: ${JSON.stringify([a, b])}`);
  };
  const pick = async (sel, text, add = true) => {
    if ((await sr('[data-act="pick"]').getAttribute('aria-pressed')) !== 'true') await page.keyboard.press('Alt+KeyP');
    await page.click(sel);
    await area.fill(text);
    if (add) await page.keyboard.press('Control+Enter');
  };
  const card = join(root, 'src/Card.svelte');
  const original = readFileSync(card, 'utf8');

  await page.goto('http://localhost:5198/');
  await page.waitForSelector('[data-testid="card"]');
  await sr('.fab').waitFor();

  // 1. Full reload, the way Vite does it: index.html changes.
  await pick('#title', 'Add a subtitle');
  await pick('[data-testid="card"] h2', 'Smaller');
  await pick('.go', 'half a sen', false);
  await page.evaluate(() => (window.__sameLoad = true));
  const html = join(root, 'index.html');
  writeFileSync(html, readFileSync(html, 'utf8').replace('fixture</title>', 'fixture 2</title>'));
  await page.waitForFunction(() => document.title === 'fixture 2' && !window.__sameLoad);
  await count(sr('.pin'), 2, 'both pins are back after a full reload');
  await near(1, '#title');
  await near(2, '[data-testid="card"] h2');
  assert.equal(await area.inputValue(), 'half a sen', 'the text that was being typed is back');
  await page.waitForFunction(() => /Card\.svelte:6/.test(document.querySelector('[data-pick-notes]').shadowRoot.querySelector('.where').textContent));
  await area.focus();
  await page.keyboard.type('tence');
  await page.keyboard.press('Control+Enter');
  await near(3, '.go');
  await pin(3).click();
  assert.equal(await area.inputValue(), 'half a sentence');
  await page.keyboard.press('Escape');
  console.log('ok 1: full reload');

  // 2. HMR replaces the elements while a note is being typed. Two lines are added above the heading.
  await pick('.go', 'typing dur', false);
  await area.evaluate((a) => a.setSelectionRange(3, 3));
  await page.evaluate(() => {
    window.__sameLoad = true;
    window.__oldHeading = document.querySelector('[data-testid="card"] h2');
  });
  writeFileSync(card, original.replace('  <h2>', '  <p>New line</p>\n  <p>Another</p>\n  <h2>'));
  await page.waitForFunction(() => !window.__oldHeading.isConnected && document.querySelector('[data-testid="card"] h2'));
  assert.equal(await page.evaluate(() => window.__sameLoad), true, 'this was HMR and not a reload');
  await near(2, '[data-testid="card"] h2');
  await near(3, '.go');
  assert.equal(await area.inputValue(), 'typing dur', 'the note box was left alone');
  assert.equal(await area.evaluate((a) => a.selectionStart), 3, 'and so was the caret');
  await page.keyboard.press('Control+Enter');
  await near(4, '.go');
  console.log('ok 2: HMR replaced the elements');

  // 3. The element is gone: no pin, but the note is listed and marked; it survives a reload that way too.
  writeFileSync(card, original.replace('  <h2>{title}</h2>\n', ''));
  await count(sr('.lost li'), 1, 'one note is listed');
  assert.match(await sr('.lost li').textContent(), /2.*Smaller.*not found/i);
  assert.equal(await pin(2).count(), 0);
  assert.match(await sr('[data-act="send"]').textContent(), /Send 4/, 'it still counts');
  await page.reload();
  await count(sr('.pin'), 3, 'the others are found again');
  await count(sr('.lost li'), 1, 'still listed after a reload');
  await sr('.lost button').click();
  assert.equal(await area.inputValue(), 'Smaller', 'a listed note can be opened');
  await area.fill('Much smaller');
  await page.keyboard.press('Control+Enter');
  assert.match(await sr('.lost li').textContent(), /Much smaller/);
  if (process.env.PN_SHOTS) await page.screenshot({ path: `${process.env.PN_SHOTS}/6-lost.png` });
  console.log('ok 3: a note without its element is listed');

  // 4. The element comes back, three lines further down: the pin too, with the new line number.
  writeFileSync(card, original.replace('  <h2>', '  <p>a</p>\n  <p>b</p>\n  <p>c</p>\n  <h2>'));
  await near(2, '[data-testid="card"] h2');
  assert.equal(await sr('.lost li').count(), 0, 'nothing is listed any more');
  await sr('[data-act="send"]').click();
  await page.waitForFunction(() => document.querySelector('[data-pick-notes]').shadowRoot.querySelector('.msg').textContent.startsWith('Sent 4'));
  const inbox = JSON.parse(readFileSync(join(root, '.pick-notes/batches/1/notes.json'), 'utf8'));
  assert.deepEqual(inbox.notes.map((n) => n.text), ['Add a subtitle', 'Much smaller', 'half a sentence', 'typing dur']);
  assert.equal(inbox.notes[1].source.line, 8, 'the line is the one of the element that was found again');

  console.log('ok 4: found again and sent');

  // 5. A note box that is still empty follows its element too.
  await pick('[data-testid="card"] h2', '', false);
  await page.evaluate(() => (window.__oldHeading = document.querySelector('[data-testid="card"] h2')));
  writeFileSync(card, original.replace('  <h2>', '  <p>only one</p>\n  <h2>'));
  await page.waitForFunction(() => !window.__oldHeading.isConnected && document.querySelector('[data-testid="card"] h2'));
  await page.waitForTimeout(100);
  await area.fill('Opened before the update');
  await page.keyboard.press('Control+Enter');
  await near(1, '[data-testid="card"] h2');
  await sr('[data-act="clear"]').click();

  // The picker lives inside an open modal dialog: when that dialog is replaced it must not go with it.
  await page.evaluate(() => document.getElementById('dlg').showModal());
  await page.waitForFunction(() => document.querySelector('[data-pick-notes]').parentElement.id === 'dlg');
  await pick('.in-dialog', 'typed in a dialog', false);
  await page.evaluate(() => document.getElementById('dlg').remove());
  await page.waitForFunction(() => document.querySelector('[data-pick-notes]')?.parentElement === document.documentElement);
  assert.equal(await area.inputValue(), 'typed in a dialog');
  assert.equal(await page.evaluate(() => document.querySelector('[data-pick-notes]').shadowRoot.activeElement?.tagName), 'TEXTAREA', 'and typing can go on');
  assert.match(await sr('.where').textContent(), /not found on the page now/);
  await page.keyboard.press('Control+Enter');
  await count(sr('.lost li'), 1, 'listed, since its element is gone');
  await sr('[data-act="clear"]').click();
  console.log('ok 5: an empty note box, and a dialog that was replaced');

  // 6. What was sent, or cancelled, does not come back.
  await pick('#title', 'never mind', false);
  await page.keyboard.press('Escape');
  await page.reload();
  await page.waitForSelector('[data-testid="card"]');
  await page.waitForTimeout(300);
  assert.equal(await sr('.pin').count(), 0, 'sent notes do not come back');
  assert.equal(await area.count(), 0, 'a cancelled note does not come back');
  assert.deepEqual(errors, []);
  console.log('ok 6: gone after a reload\ndraft e2e ok');
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser?.close();
  await server?.close();
  rmSync(root, { recursive: true, force: true });
}
