// Real browser, real Vite: the page is not updated under the person who is picking or writing.
// Usage: node hold.e2e.mjs svelte|kit. Works on a copy of the fixture and removes it afterwards.
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { cpSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const APPS = {
  svelte: { fixture: 'fixture', card: 'src/Card.svelte', html: 'index.html', port: 5197 },
  kit: { fixture: 'fixture-kit', card: 'src/lib/Card.svelte', html: 'src/app.html', port: 5196 },
};
const name = process.argv[2] ?? 'svelte';
const app = APPS[name];
const testDir = fileURLToPath(new URL('../', import.meta.url));
// Outside the project: an editor that has it open, with the Svelte extension, makes SvelteKit's files in every
// copy it sees, and each of them would reload the page in the middle of the test.
const home = realpathSync(mkdtempSync(join(tmpdir(), `zapfix-hold-${name}-`)));
const root = join(home, 'test', app.fixture); // as deep as the fixture, whose config imports ../../dist
let server, browser;
try {
  for (const shared of ['node_modules', 'dist']) symlinkSync(join(testDir, '..', shared), join(home, shared));
  writeFileSync(join(home, 'package.json'), '{ "type": "module" }');
  cpSync(join(testDir, app.fixture), root, { recursive: true, filter: (p) => !/\.zapfix|\.svelte-kit/.test(p) });
  process.chdir(root); // SvelteKit looks for its config in the working directory
  server = await createServer({ root, configFile: join(root, 'vite.config.js'), cacheDir: join(root, '.vite'), server: { port: app.port, strictPort: true }, logLevel: 'error' });
  await server.listen();
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const sr = (sel) => page.locator(`[data-zapfix] >> ${sel}`);
  const area = sr('textarea');
  const notice = sr('.waiting');
  const heading = () => page.locator('[data-testid="card"] h2').textContent();
  const picking = async () => (await sr('[data-act="pick"]').getAttribute('aria-pressed')) === 'true';
  const card = join(root, app.card);
  const original = readFileSync(card, 'utf8');
  const edit = (text) => writeFileSync(card, original.replace('{title}', text));
  const applied = async (text) => {
    await page.waitForFunction((t) => document.querySelector('[data-testid="card"] h2')?.textContent === t, text);
    await notice.waitFor({ state: 'hidden' });
  };
  // Held: the notice says so, and well after an update would have been applied the page is as it was.
  const held = async (text) => {
    await notice.waitFor();
    await page.waitForTimeout(400);
    assert.equal(await heading(), text, 'the page did not change');
    assert.equal(await page.evaluate(() => window.__sameLoad), true, 'and did not reload');
  };
  const ready = async () => {
    await page.waitForSelector('[data-testid="card"]');
    await sr('.fab').waitFor();
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => (window.__sameLoad = true));
  };

  await page.goto(`http://localhost:${app.port}/`);
  await ready();
  edit('v0');
  await applied('v0');

  // 1. Pick mode holds, and leaving it applies everything, without a reload.
  await page.keyboard.press('Alt+KeyP');
  assert.equal(await notice.isVisible(), false, 'nothing waits yet');
  for (const t of ['v1', 'v2', 'v3']) {
    edit(t);
    await page.waitForTimeout(150);
  }
  await held('v0');
  assert.match(await notice.textContent(), /page has updates.*when you are done/i);
  if (process.env.PN_SHOTS) await page.screenshot({ path: `${process.env.PN_SHOTS}/7-waiting-${name}.png` });
  await page.keyboard.press('Alt+KeyP');
  await applied('v3');
  assert.equal(await page.evaluate(() => window.__sameLoad), true, 'applied without a reload');
  console.log(`ok ${name} 1: pick mode`);

  // 2. An open note box holds too, also with pick mode off; a note that waits to be sent does not.
  await page.keyboard.press('Alt+KeyP');
  await page.click('#title');
  await area.fill('A note');
  await page.keyboard.press('Control+Enter');
  await page.keyboard.press('Escape');
  assert.equal(await picking(), false);
  edit('v4');
  await applied('v4');
  await sr('.pin').click();
  edit('v5');
  await held('v4');
  await page.keyboard.press('Escape');
  await applied('v5');
  console.log(`ok ${name} 2: the note box, but not a note that is not sent`);

  // 3. "Apply now" while writing: everything that waits, at once; the text stays and the next update is held again.
  await page.keyboard.press('Alt+KeyP');
  await page.click('.go');
  await area.fill('half a sen');
  edit('v6');
  await page.waitForTimeout(150);
  edit('v7');
  await held('v5');
  await sr('[data-act="apply"]').click();
  await applied('v7');
  assert.equal(await area.inputValue(), 'half a sen');
  assert.equal(await picking(), true);
  await page.waitForTimeout(600);
  edit('v8');
  await held('v7');
  console.log(`ok ${name} 3: apply now`);

  // 4. A full reload waits as well. The note is finished first, and is there after the reload.
  const html = join(root, app.html);
  writeFileSync(html, readFileSync(html, 'utf8').replace('fixture</title>', 'fixture 2</title>'));
  await held('v7');
  assert.equal(await page.title(), 'fixture');
  await area.focus();
  await page.keyboard.type('tence');
  await page.keyboard.press('Control+Enter');
  await held('v7');
  await page.keyboard.press('Alt+KeyP');
  await page.waitForFunction(() => document.title === 'fixture 2' && !window.__sameLoad);
  await ready();
  await applied('v8');
  await sr('.pin').nth(1).waitFor();
  assert.equal(await sr('.pin').count(), 2, 'both notes are there after the reload');
  console.log(`ok ${name} 4: a full reload`);

  // 5. Sending ends pick mode, so what waits is applied.
  await page.keyboard.press('Alt+KeyP');
  edit('v9');
  await held('v8');
  await sr('[data-act="send"]').click();
  await applied('v9');
  assert.equal(await picking(), false, 'sending ends pick mode');
  assert.match(await sr('.msg').textContent(), /^Sent 2/);
  console.log(`ok ${name} 5: sending`);

  // 6. The dev server restarts (its config changed, say) while a note is being written.
  await page.keyboard.press('Alt+KeyP');
  await page.click('#title');
  await area.fill('during a restart');
  await server.restart();
  await held('v9');
  await page.keyboard.press('Control+Enter');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !window.__sameLoad);
  await ready();
  await sr('.pin').waitFor();
  console.log(`ok ${name} 6: a restart of the dev server`);

  // 7. Turned off in Settings: updates go straight through.
  await sr('[data-act="settings"]').click();
  assert.equal(await sr('[data-setting="holdUpdates"]').isChecked(), true, 'on by default');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Alt+KeyP');
  edit('v10');
  await held('v9');
  await sr('[data-act="settings"]').click();
  await sr('[data-setting="holdUpdates"]').uncheck();
  await applied('v10');
  assert.equal(await picking(), true, 'still picking');
  edit('v11');
  await applied('v11');
  assert.deepEqual(errors, []);
  console.log(`ok ${name} 7: the setting\nhold e2e ok (${name})`);
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser?.close();
  await server?.close();
  rmSync(home, { recursive: true, force: true }); // takes the links away, not what they point to
}
