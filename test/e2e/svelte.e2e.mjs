// Real browser, real Svelte dev build: pick two elements, write a note on each, send once.
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { readFileSync, rmSync, existsSync } from 'node:fs';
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

  await page.keyboard.press('Alt+KeyP');
  await page.hover('[data-testid="card"] h2');
  const label = await page.locator('[data-pick-notes] >> .tag').textContent();
  assert.match(label, /Card\.svelte:\d+/, `hover label names the component file and line, got ${label}`);

  // Note 1: the card heading.
  await page.click('[data-testid="card"] h2');
  await page.locator('[data-pick-notes] >> textarea').fill('Make this heading smaller');
  await page.keyboard.press('Meta+Enter');
  // Note 2: a plain element in App.svelte.
  await page.click('#title');
  await page.locator('[data-pick-notes] >> textarea').fill('Add a subtitle under the title');
  await page.keyboard.press('Control+Enter');

  assert.equal(await page.locator('[data-pick-notes] >> .pin').count(), 2, 'two pins');
  assert.match(await tray.textContent(), /Send 2/);

  await tray.locator('[data-act="send"]').click();
  await page.waitForFunction(() => document.querySelector('[data-pick-notes]').shadowRoot.querySelector('.msg').textContent.startsWith('Sent 2'));

  const inbox = JSON.parse(readFileSync(join(root, '.pick-notes/inbox.json'), 'utf8'));
  assert.equal(inbox.notes.length, 2);
  const [a, b] = inbox.notes;
  assert.equal(a.text, 'Make this heading smaller');
  assert.equal(a.source.framework, 'svelte');
  assert.match(a.source.file, /Card\.svelte$/);
  assert.equal(typeof a.source.line, 'number');
  assert.equal(a.target.tag, 'h2');
  assert.equal(b.text, 'Add a subtitle under the title');
  assert.match(b.source.file, /App\.svelte$/);
  assert.equal(b.target.selector, '#title');
  assert.ok(existsSync(join(root, '.pick-notes/inbox.md')));
  assert.match(readFileSync(join(root, '.pick-notes/inbox.md'), 'utf8'), /Card\.svelte:\d+/);
  assert.equal(await tray.locator('[data-act="send"]').isDisabled(), true, 'cleared after sending');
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
