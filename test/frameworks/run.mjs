// The same steps in a real browser for each framework: write a note, let the component change, reload, send.
// What differs is how exactly a note names the source, so that is spelled out below; it is also what the
// README says. Usage: bun run e2e:frameworks [name...], for example: bun run e2e:frameworks react19 vue
import { chromium } from 'playwright';
import { cpSync, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { zapfix } from '../../dist/vite/index.js';

const here = dirname(fileURLToPath(import.meta.url));

// `gives`: which of file, line and column the framework's dev build tells. `hold`: whether updates can be kept back.
const APPS = {
  react19: { package: 'react', card: 'src/Card.jsx', source: { framework: 'react', component: 'Card', chain: ['Card'] }, gives: ['file', 'line', 'column'], hold: true },
  // Its JSX is compiled after other code was put in front of it: the lines must be right all the same.
  react19vite7: { files: 'react19', package: 'react', card: 'src/Card.jsx', source: { framework: 'react', component: 'Card', chain: ['Card'] }, gives: ['file', 'line', 'column'], hold: true },
  react18: { package: 'react', card: 'src/Card.jsx', source: { framework: 'react', component: 'Card', chain: ['Card'] }, gives: ['file', 'line', 'column'], hold: true },
  vue: { package: 'vue', card: 'src/Card.vue', source: { framework: 'vue', component: 'Card', chain: ['Card'] }, gives: ['file'], hold: true },
  js: { card: 'src/card.js', source: { framework: 'none', chain: [] }, gives: [], hold: true },
  // Vite versions whose client does not wait: plain JavaScript is enough, the framework makes no difference.
  vite54: { files: 'js', card: 'src/card.js', source: { framework: 'none', chain: [] }, gives: [], hold: false },
  vite62: { files: 'js', card: 'src/card.js', source: { framework: 'none', chain: [] }, gives: [], hold: false },
};

const names = process.argv.slice(2);
const unknown = names.filter((n) => !APPS[n]);
if (unknown.length) {
  console.error(`Unknown: ${unknown.join(', ')}. Use: ${Object.keys(APPS).join(', ')}`);
  process.exit(1);
}

async function run(name, port, browser) {
  const app = APPS[name];
  // The versions this fixture asks for, not the ones of the repository.
  const require = createRequire(join(here, name, 'package.json'));
  const vitePackage = require.resolve('vite/package.json');
  const vite = await import(pathToFileURL(join(dirname(vitePackage), 'dist/node/index.js')).href);
  const wanted = JSON.parse(readFileSync(join(here, name, 'package.json'), 'utf8')).dependencies;
  assert.equal(vite.version, wanted.vite);
  if (app.package) assert.equal(require(`${app.package}/package.json`).version, wanted[app.package]);

  // A copy, since the test edits the component. It is inside the fixture, so that it finds the same packages.
  const root = realpathSync(mkdtempSync(join(here, name, '.tmp-')));
  let server, page;
  try {
    const files = join(here, app.files ?? name);
    for (const f of ['index.html', 'src', 'vite.config.js']) if (existsSync(join(files, f))) cpSync(join(files, f), join(root, f), { recursive: true });
    const config = join(root, 'vite.config.js');
    server = await vite.createServer({
      root, configFile: existsSync(config) && config, cacheDir: join(root, '.vite'), logLevel: 'error',
      plugins: [zapfix()], resolve: { alias: { '~': root } }, server: { port, strictPort: true },
    });
    await server.listen();
    page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    const sr = (sel) => page.locator(`[data-zapfix] >> ${sel}`);
    const area = sr('textarea');
    const card = join(root, app.card);
    const original = readFileSync(card, 'utf8');
    // One line more above the heading: the element is rendered again, and its line number moves.
    const edited = original.replace(/^( *)<h2>/m, '$1<p data-added>New</p>\n$1<h2>');
    assert.notEqual(edited, original);
    const expected = (code) => {
      const lines = code.split('\n');
      const line = lines.findIndex((l) => l.includes('<h2>')) + 1;
      const all = { file: card, line, column: lines[line - 1].indexOf('<h2>') + 1 };
      return { ...app.source, ...Object.fromEntries(app.gives.map((k) => [k, all[k]])) };
    };
    const pinned = async () => {
      await sr('.pin').first().waitFor();
      await page.waitForTimeout(100);
      const [a, b] = [await sr('.pin').first().boundingBox(), await page.locator('h2').boundingBox()];
      assert.ok(Math.abs(a.x + 10 - b.x) < 2 && Math.abs(a.y + 10 - b.y) < 2, `the pin is on the heading: ${JSON.stringify([a, b])}`);
    };

    await page.goto(`http://localhost:${port}/`);
    await page.waitForSelector('h2');
    await sr('.fab').waitFor();
    await page.waitForLoadState('networkidle');

    // A note on the heading, and one that is being written while the component changes.
    await page.keyboard.press('Alt+KeyP');
    await page.click('h2');
    const e = expected(original);
    assert.equal(await sr('.where').textContent(), e.file ? [e.file, e.line, e.column].filter(Boolean).join(':') : (e.component ?? '#app > section > h2'));
    assert.equal(await sr('[data-act="editor"]').isVisible(), Boolean(e.file), 'it can be opened in the editor only when its file is known');
    await area.fill('Smaller');
    await page.keyboard.press('Control+Enter');
    await page.click('#go');
    await area.fill('half a sen');
    await page.evaluate(() => (window.__sameLoad = true));
    writeFileSync(card, edited);
    if (app.hold) {
      await sr('.waiting').waitFor();
      await page.waitForTimeout(400);
      assert.equal(await page.locator('[data-added]').count(), 0, 'the update is kept back');
      await sr('[data-act="apply"]').click();
      await page.waitForSelector('[data-added]');
    } else {
      await page.waitForSelector('[data-added]');
      assert.equal(await sr('.waiting').isVisible(), false, 'no notice, since nothing can be kept back');
    }
    assert.equal(await sr('[data-setting="holdUpdates"]').count(), app.hold ? 1 : 0, 'the setting is there only when it works');
    assert.equal(await page.evaluate(() => window.__sameLoad), true, 'a hot update and not a reload');
    await pinned();
    assert.equal(await area.inputValue(), 'half a sen');

    await page.reload();
    await page.waitForSelector('h2');
    await pinned();
    assert.equal(await area.inputValue(), 'half a sen', 'the text is there after a reload');
    await area.focus();
    await page.keyboard.type('tence');
    await page.keyboard.press('Control+Enter');
    await sr('[data-act="send"]').click();
    await page.waitForFunction(() => document.querySelector('[data-zapfix]').shadowRoot.querySelector('.msg').textContent.startsWith('Sent 2'));

    const { notes } = JSON.parse(readFileSync(join(root, '.zapfix/batches/1/notes.json'), 'utf8'));
    assert.deepEqual(notes.map((n) => n.text), ['Smaller', 'half a sentence']);
    assert.deepEqual(notes[0].source, expected(edited), 'the source as the README tells it for this framework');
    assert.equal(notes[0].target.selector, '#app > section > h2');
    for (const path of ['/', `/@fs${root}/`].flatMap((at) => ['', '?raw', '?import&raw', '?url&inline'].map((q) => `${at}.zapfix/batches/1/notes.json${q}`))) {
      assert.equal((await fetch(`http://localhost:${port}${path}`)).status, 403, `the notes are not served: ${path}`);
    }
    // An alias hides the folder from the URL; the module is refused once Vite has resolved it.
    for (const q of ['?import', '?raw', '?import&raw', '?url&inline']) {
      const text = await (await fetch(`http://localhost:${port}/@id/~/.zapfix/batches/1/notes.json${q}`)).text();
      assert.ok(!text.includes('half a sentence') && !text.includes('base64'), `the notes are not served through an alias: ${q}`);
    }
    assert.deepEqual(errors, []);
    const versions = [app.package && `${app.package} ${wanted[app.package]}`, `vite ${vite.version}`].filter(Boolean).join(', ');
    return `${versions} | names: ${['component', ...app.gives].filter((k) => k in expected(edited)).join(', ') || 'selector only'} | holds updates: ${app.hold ? 'yes' : 'no'}`;
  } finally {
    await page?.close();
    await server?.close();
    rmSync(root, { recursive: true, force: true });
  }
}

const browser = await chromium.launch();
const queue = (names.length ? names : Object.keys(APPS)).map((name, i) => [name, 5180 + i]);
let failed = 0;
// Three at a time: quick, and still easy on the machine.
await Promise.all([1, 2, 3].map(async () => {
  for (let next = queue.shift(); next; next = queue.shift()) {
    const [name, port] = next;
    try {
      console.log(`ok   ${name}: ${await run(name, port, browser)}`);
    } catch (e) {
      failed++;
      console.error(`FAIL ${name}:`, e);
    }
  }
}));
await browser.close();
console.log(failed ? `${failed} failed` : 'frameworks e2e ok');
process.exit(failed ? 1 : 0);
