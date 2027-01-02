// Real browser on the playground (site/) as it is published, without a server: pick on the dashboard, send, and read what the AI would get.
import { build, preview } from 'vite';
import { chromium } from 'playwright';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../../site/', import.meta.url));
const readme = readFileSync(new URL('../../README.md', import.meta.url), 'utf8');
const outDir = mkdtempSync(join(tmpdir(), 'zapfix-site-'));
const shots = process.env.PN_SHOTS;
let server, browser;
try {
  await build({ root, build: { outDir, emptyOutDir: true }, logLevel: 'error' });
  server = await preview({ root, build: { outDir }, preview: { port: 5191, strictPort: true }, logLevel: 'error' });
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && problems.push(m.text()));
  page.on('response', (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`));
  page.on('request', (r) => !/^(http:\/\/localhost:5191\/|data:|blob:)/.test(r.url()) && problems.push(`goes to another host: ${r.url()}`));
  await page.goto('http://localhost:5191/zapfix/');
  await page.waitForSelector('.acme .card');
  const sr = (sel) => page.locator(`[data-zapfix] >> ${sel}`);
  const shot = async (name, fullPage = false) => shots && (await page.screenshot({ path: `${shots}/${name}.png`, fullPage }));
  await page.evaluate(() => document.fonts.ready);
  await shot('site-top');
  await shot('site-full', true);

  await page.getByRole('button', { name: 'Start picking' }).click();
  await page.hover('.acme h1');
  assert.match(await sr('.card .file').textContent(), /demo\/app\/src\/App\.svelte:\d+/, 'the published page still knows its source');
  await shot('site-pick');
  await page.click('.acme h1');
  assert.equal(await sr('.pop textarea').count(), 1);
  assert.equal(await sr('[data-act="editor"]').isVisible(), false, 'there is no dev server to open an editor');
  assert.equal(await sr('[data-choice="editor"]').count(), 0, 'and no setting for it');
  await page.keyboard.type('Too much space below');
  await page.keyboard.press('Control+Enter');
  await page.locator('.acme .card').first().click({ position: { x: 4, y: 4 } });
  await page.keyboard.type('Bring the cards closer');
  await page.keyboard.press('Control+Enter');
  await sr('.send').click();
  const got = page.locator('#received pre');
  await got.waitFor();
  const text = await got.textContent();
  for (const part of ['# Page notes (2)', '## 1. Too much space below', 'margin 0 0 56px', '## 2. Bring the cards closer', 'gap 48px']) assert.ok(text.includes(part), `the notes say: ${part}`);
  await sr('.msg').filter({ hasText: 'Sent 2 as #1–#2' }).waitFor(); // said once the prompt is copied
  assert.match(await page.evaluate(() => navigator.clipboard.readText()), /Bring the cards closer/, 'what was copied has the notes in it');
  await page.waitForFunction(() => Math.abs(document.querySelector('#received').getBoundingClientRect().top) < 2);
  await page.waitForTimeout(100);
  await shot('site-sent');

  // A second send goes on counting, and replaces the first.
  await page.keyboard.press('Alt+KeyP');
  await page.click('#received-title');
  await page.keyboard.type('Another one');
  await page.keyboard.press('Control+Enter');
  await page.keyboard.press('Alt+Enter');
  await page.locator('#received pre', { hasText: '## 3. Another one' }).waitFor();

  // The commands are those of the README.
  const commands = (await page.locator('#install pre').allTextContents()).flatMap((t) => t.split('\n'));
  assert.ok(commands.length >= 5);
  for (const line of commands) assert.ok(readme.includes(line), `the README has: ${line}`);

  // On a phone nothing sticks out to the side.
  await page.setViewportSize({ width: 375, height: 760 });
  await page.evaluate(() => scrollTo(0, 0));
  const wide = await page.evaluate(() => document.documentElement.scrollWidth);
  await shot('site-phone', true);
  const out = await page.evaluate(() => [...document.querySelectorAll('.stage > *, .plan, #install pre, #received pre')].filter((el) => el.getBoundingClientRect().right > 375).map((el) => el.className || el.tagName));
  assert.deepEqual(out, [], 'nothing is cut off at the side');
  assert.ok(wide <= 375, `no sideways scrolling: ${wide}`);
  assert.deepEqual(problems, []);
  console.log('site e2e ok');
} finally {
  await browser?.close();
  await server?.close();
  rmSync(outDir, { recursive: true, force: true });
}
