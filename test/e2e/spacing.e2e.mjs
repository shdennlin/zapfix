// Real browser on the playground: the spacing of the element is drawn where it is, said in words, sent with
// the note, and can be turned off.
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { readFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../playground/', import.meta.url));
const dir = '.zapfix-e2e'; // not the folder of someone who is trying the playground
const clean = () => rmSync(join(root, dir), { recursive: true, force: true });
clean();
const { svelte } = await import('@sveltejs/vite-plugin-svelte');
const { zapfix } = await import('../../dist/vite/index.js');
const server = await createServer({ root, configFile: false, cacheDir: join(root, dir, 'vite'), plugins: [svelte(), zapfix({ dir })], server: { port: 5195, strictPort: true, fs: { allow: ['../..'] } }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();
const shots = process.env.PN_SHOTS;
try {
  const page = await browser.newPage({ viewport: { width: 1100, height: 760 } });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('http://localhost:5195/');
  await page.waitForSelector('#live');
  await page.waitForSelector('[data-zapfix]', { state: 'attached' });
  const sr = (sel) => page.locator(`[data-zapfix] >> ${sel}`);
  const shot = async (name) => shots && (await page.screenshot({ path: `${shots}/${name}.png` }));
  const words = () => sr('.card .spacing-text').innerText();
  const hover = async (id) => {
    await page.locator(`[data-testid="${id}"]`).scrollIntoViewIfNeeded();
    await page.locator(`[data-testid="${id}"]`).hover({ position: { x: 3, y: 3 } });
  };
  const area = (name) => sr(`.hl .${name}`).evaluate((el) => {
    const r = el.getBoundingClientRect();
    const c = getComputedStyle(el);
    return { x: r.x, y: r.y, right: r.right, bottom: r.bottom, widths: [c.borderTopWidth, c.borderRightWidth, c.borderBottomWidth, c.borderLeftWidth].map(parseFloat), color: c.borderTopColor };
  });
  const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1, `${what}: ${a} is not ${b}`);

  await page.keyboard.press('Alt+KeyP');

  await hover('margin-far');
  assert.match(await words(), /margin 0 0 56px/);
  const far = await page.locator('[data-testid="margin-far"]').boundingBox();
  const margin = await area('margin');
  assert.deepEqual(margin.widths, [0, 0, 56, 0]);
  near(margin.bottom, far.y + far.height + 56, 'the margin is drawn below the line');
  assert.equal(margin.color, 'rgba(246, 178, 107, 0.66)', 'the orange of DevTools');
  await shot('margin');

  // Small text has to be readable, and the classes Svelte makes are not shown.
  const contrast = (sel, back) => sr(sel).evaluate((el, back) => {
    const lum = (css) => {
      const [r, g, b] = css.match(/[\d.]+/g).slice(0, 3).map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const [a, b] = [lum(getComputedStyle(el).color), lum(getComputedStyle(el.closest(back)).backgroundColor)].sort((x, y) => y - x);
    return (a + 0.05) / (b + 0.05);
  }, back);
  const readable = async (sel, back) => assert.ok((await contrast(sel, back)) >= 4.5, `${sel} is readable: ${await contrast(sel, back)}`);
  await readable('.card .meta', '.card');
  await readable('[data-panel="settings"] .note', '.panel');
  assert.match(await sr('.card .meta').textContent(), /^p\.line\.far · /);

  await hover('padding-button');
  assert.match(await words(), /padding 28px 64px/);
  const button = await page.locator('[data-testid="padding-button"]').boundingBox();
  const content = await area('content');
  near(content.x, button.x + 64, 'the content starts after the padding');
  near(content.bottom, button.y + button.height - 28, 'and ends before it');
  await shot('padding');

  await hover('border-quote');
  assert.match(await words(), /border 1px 1px 1px 12px/);

  await hover('gap-child');
  assert.match(await words(), /parent <div>: flex row · gap 48px · padding 16px/);
  assert.doesNotMatch(await words(), /margin/);
  await shot('gap');

  await hover('negative-margin');
  assert.match(await words(), /margin -14px 0 0 150px/);

  await hover('scaled');
  assert.match(await words(), /padding 12px/, 'the words give the CSS value');
  // Border widths are whole pixels in the browser, so 17.99 is drawn as 17.
  for (const w of (await area('padding')).widths) assert.ok(w >= 17 && w <= 18, `the drawing follows the scale: ${w}`);

  const line = await page.locator('[data-testid="inline-wrap"]').evaluate((el) => {
    const rects = el.getClientRects();
    const r = rects[rects.length - 1];
    return { x: r.x + 4, y: r.y + r.height / 2, lines: rects.length };
  });
  assert.ok(line.lines > 1, 'the marked words do wrap');
  await page.mouse.move(line.x, line.y);
  assert.match(await sr('.card .meta').textContent(), /^mark/);
  assert.equal(await sr('.hl .margin').isVisible(), false, 'text that wraps gets a plain box');

  // The note box says it too, and the note carries it.
  await hover('margin-far');
  await page.mouse.down();
  await page.mouse.up();
  assert.match(await sr('.pop .spacing-text').innerText(), /margin 0 0 56px/);
  await shot('note');
  const pop = await sr('.pop').boundingBox();
  const drawn = await area('margin');
  const apart = pop.y >= drawn.bottom || pop.y + pop.height <= drawn.y || pop.x >= drawn.right || pop.x + pop.width <= drawn.x;
  assert.ok(apart, `the note box does not cover the margin it is about: ${JSON.stringify([pop, drawn])}`);
  assert.doesNotMatch(await sr('.pop .crumbs').innerText(), /s-\w{12}/);
  const arrow = await sr('.pop .crumbs .then').first().evaluate((el) => ({ width: el.getBoundingClientRect().width, text: el.scrollWidth, back: getComputedStyle(el).backgroundColor }));
  assert.ok(arrow.width > arrow.text - 1 && arrow.width > 3, `the arrow between layers has its own width: ${JSON.stringify(arrow)}`);
  assert.equal(arrow.back, 'rgba(0, 0, 0, 0)', 'and is no line');
  await readable('.pop .crumbs .then >> nth=0', '.pop');
  await page.keyboard.type('Too much room below');
  await page.keyboard.press('Control+Enter');
  await page.keyboard.press('Alt+Enter');
  await sr('.msg').filter({ hasText: 'Sent' }).waitFor();
  const md = readFileSync(join(root, dir, 'batches', '1', 'notes.md'), 'utf8');
  assert.match(md, /Spacing: margin 0 0 56px/);
  assert.match(readFileSync(join(root, dir, 'batches', '1', 'notes.json'), 'utf8'), /"margin"/);

  // Off: the plain box of before, at once and after a reload.
  await page.keyboard.press('Alt+KeyP');
  await hover('margin-far');
  await sr('[data-act="settings"]').click();
  await shot('settings');
  const toggle = sr('[data-setting="showSpacing"]');
  assert.equal(await toggle.isChecked(), true, 'on by default');
  await toggle.click();
  assert.equal(await sr('.hl .margin').isVisible(), false, 'off at once');
  assert.equal(await words(), '');
  await page.reload();
  await page.waitForSelector('#live');
  await page.keyboard.press('Alt+KeyP');
  await hover('margin-far');
  assert.equal(await sr('.hl').isVisible(), true);
  assert.equal(await sr('.hl .margin').isVisible(), false, 'still off after a reload');
  await page.keyboard.press('Escape');

  // The playground's menus: open, press the pick button, pick an item.
  for (const way of ['mousedown', 'pointerdown', 'click']) {
    await page.click(`[data-testid="menu-${way}"]`);
    await sr('[data-act="pick"]').click();
    await page.click(`[data-testid="item-${way}"]`);
    assert.equal(await sr('.pop textarea').count(), 1, `an item of the ${way} menu can be picked`);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
  }
  assert.deepEqual(errors, [], 'no errors on the page');
  console.log('spacing e2e ok');
} finally {
  await browser.close();
  await server.close();
  clean();
}
