// Makes the pictures of the README: `bun run demo`. Needs ffmpeg for the GIF.
// The page and the picker are real. The pointer, the captions and the terminal are drawn on top, and the edits
// that an AI would make are made by this script.
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const here = fileURLToPath(new URL('.', import.meta.url));
const images = join(here, '../docs/images');
const FPS = 10;
const VIEW = { width: 1000, height: 578 };

execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); // fail before the work, not after it

// Work on a copy of the app, so that edits and notes leave nothing behind.
const root = mkdtempSync(join(here, '.tmp-'));

async function withApp(scale, use) {
  let server, browser;
  try {
    cpSync(join(here, 'app'), root, { recursive: true });
    server = await createServer({ root, configFile: false, cacheDir: join(root, '.vite'), plugins: [svelte(), zapfix()], server: { port: 5193, strictPort: true, fs: { allow: [join(here, '..')] } }, logLevel: 'error' });
    await server.listen();
    browser = await chromium.launch();
    const context = await browser.newContext({ viewport: VIEW, deviceScaleFactor: scale, permissions: ['clipboard-read', 'clipboard-write'] });
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    await page.goto('http://localhost:5193/');
    await page.waitForSelector('.card');
    await page.waitForSelector('[data-zapfix]', { state: 'attached' });
    const edit = (from, to) => {
      const file = join(root, 'src/App.svelte');
      const code = readFileSync(file, 'utf8');
      if (!code.includes(from)) throw new Error(`not in App.svelte: ${from}`);
      writeFileSync(file, code.replace(from, to));
    };
    await use({ page, edit, sr: (sel) => page.locator(`[data-zapfix] >> ${sel}`) });
  } finally {
    await browser?.close();
    await server?.close();
  }
}

const TITLE = { x: 150, y: 98 };
const CARD = { x: 40, y: 230 };

async function stills() {
  await withApp(2, async ({ page, edit, sr }) => {
    const save = (name) => page.screenshot({ path: join(images, `${name}.png`) });
    const note = async (at, text) => {
      await page.mouse.click(at.x, at.y);
      await page.keyboard.type(text);
    };
    await page.keyboard.press('Alt+KeyP');
    await page.mouse.move(TITLE.x, TITLE.y);
    await sr('.card').waitFor();
    await save('pick');
    await note(TITLE, 'Too much space below');
    await page.keyboard.press('Control+Enter');
    await note(CARD, 'Bring the cards closer together');
    await save('notes');
    await page.keyboard.press('Control+Enter');
    edit('Team dashboard', 'Team overview');
    await sr('.waiting').waitFor();
    await save('updates-held');
  });
}

const OVERLAY = `
  <style>
    .rec-cursor { position: fixed; z-index: 99; width: 22px; height: 22px; pointer-events: none; }
    .rec-caption { position: fixed; z-index: 98; left: 50%; bottom: 20px; transform: translateX(-50%); padding: 8px 18px; border-radius: 20px; background: #2563eb; color: #fff; font-size: 17px; font-weight: 600; }
    .rec-caption:empty { display: none; }
    .rec-term { position: fixed; z-index: 97; left: 32px; bottom: 74px; width: 440px; height: 146px; padding: 14px 18px; border-radius: 8px; background: #0b0f17; box-shadow: 0 10px 30px rgba(0,0,0,.4); }
    .rec-term[hidden] { display: none; }
    .rec-term div { font: 14px/1.65 ui-monospace, Menlo, monospace; color: #8b95a5; white-space: pre; }
    .rec-term .cmd { color: #8ab4ff; }
    .rec-term .ok { color: #7ee2a8; }
  </style>
  <div class="rec-term" hidden></div><div class="rec-caption"></div>
  <svg class="rec-cursor" viewBox="0 0 22 22"><path d="M3 2l6 17 2.6-7L19 9.500z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>`;

async function film() {
  await withApp(1, async ({ page, edit, sr }) => {
    const frames = join(root, '.frames');
    mkdirSync(frames);
    // Drawn inside the picker's own layer: that one is on top of everything.
    await page.evaluate((html) => {
      const box = document.createElement('div');
      box.innerHTML = html;
      document.querySelector('[data-zapfix]').shadowRoot.append(box);
    }, OVERLAY);
    let n = 0;
    let at = { x: 560, y: 400 };
    const put = (p) => sr('.rec-cursor').evaluate((el, p) => Object.assign(el.style, { left: `${p.x - 3}px`, top: `${p.y - 2}px` }), p);
    const frame = () => page.screenshot({ path: join(frames, `${String(n++).padStart(4, '0')}.png`) });
    const wait = async (seconds) => {
      for (let i = 0; i < seconds * FPS; i++) await frame();
    };
    const go = async (to, seconds = 0.7) => {
      const from = at;
      const steps = Math.round(seconds * FPS);
      for (let i = 1; i <= steps; i++) {
        const k = i / steps;
        const ease = k * k * (3 - 2 * k);
        at = { x: from.x + (to.x - from.x) * ease, y: from.y + (to.y - from.y) * ease };
        await page.mouse.move(at.x, at.y);
        await put(at);
        await frame();
      }
    };
    const click = async () => {
      await page.mouse.down();
      await page.mouse.up();
      await frame();
    };
    const type = async (text) => {
      for (const part of text.match(/.{1,2}/g)) {
        await page.keyboard.type(part);
        await frame();
      }
    };
    const caption = (text) => sr('.rec-caption').evaluate((el, t) => (el.textContent = t), text);
    const print = (text, kind = '') => sr('.rec-term').evaluate((el, [text, kind]) => {
      el.hidden = false;
      const line = document.createElement('div');
      line.className = kind;
      line.textContent = text;
      el.append(line);
    }, [text, kind]);

    await put(at);
    await wait(0.8);
    await caption('1 · Pick what to change');
    await page.keyboard.press('Alt+KeyP');
    await go(TITLE);
    await wait(1.3);
    await click();
    await type('Too much space below');
    await wait(0.6);
    await page.keyboard.press('Control+Enter');
    await go(CARD);
    await wait(1.3);
    await click();
    await type('Bring the cards closer');
    await wait(0.6);
    await page.keyboard.press('Control+Enter');
    await caption('2 · Send all notes at once');
    const send = await sr('.send').boundingBox();
    await go({ x: send.x + send.width / 2, y: send.y + send.height / 2 });
    await click();
    await sr('.msg').filter({ hasText: 'Sent 2' }).waitFor();
    await wait(1.2);
    await caption('3 · Your AI fixes them');
    await print('> /zapfix:pick fix', 'cmd');
    await wait(0.6);
    await print('  Editing src/App.svelte');
    await wait(0.5);
    edit('margin: 0 0 56px', 'margin: 0 0 20px');
    await page.waitForFunction(() => getComputedStyle(document.querySelector('h1')).marginBottom === '20px');
    await print('  #1 → verified  margin is 20px', 'ok');
    await wait(1);
    await print('  Editing src/App.svelte');
    await wait(0.5);
    edit('gap: 48px', 'gap: 16px');
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.grid')).columnGap === '16px');
    await print('  #2 → verified  gap is 16px', 'ok');
    await wait(2.4);

    execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(FPS), '-i', join(frames, '%04d.png'), '-vf',
      'scale=800:-1:flags=lanczos,split[a][b];[a]palettegen=stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle', join(images, 'demo.gif')]);
    console.log(`demo.gif: ${n} frames, ${n / FPS} s`);
  });
}

// Svelte names files from the folder it is loaded in: this way the picker says src/App.svelte, as in your own app.
process.chdir(root);
const { svelte } = await import('@sveltejs/vite-plugin-svelte');
const { zapfix } = await import('../dist/vite/index.js');
try {
  await stills();
  await film();
  console.log('pictures written to docs/images');
} finally {
  process.chdir(here);
  rmSync(root, { recursive: true, force: true });
}
