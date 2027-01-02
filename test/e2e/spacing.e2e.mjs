// Real browser on the playground (site/) as it runs on your machine, with the real plugin: the spacing of the element is drawn where it is, said in words, sent with
// the note, and can be turned off.
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../../site/', import.meta.url));
const dir = '.zapfix-e2e'; // not the folder of someone who is trying the playground
const clean = () => rmSync(join(root, dir), { recursive: true, force: true });
clean();
process.env.ZAPFIX_DIR = dir;
// In place of the editor: a program with the name of VS Code's, that writes down what it was asked to open.
mkdirSync(join(root, dir));
const opened = join(root, dir, 'opened.txt');
process.env.LAUNCH_EDITOR = join(root, dir, 'code');
writeFileSync(process.env.LAUNCH_EDITOR, `#!/bin/sh\nprintf '%s\\n' "$@" > '${opened}.new' && mv '${opened}.new' '${opened}'\n`, { mode: 0o755 });
const server = await createServer({ root, configFile: join(root, 'vite.config.js'), cacheDir: fileURLToPath(new URL('../../node_modules/.vite-spacing', import.meta.url)), server: { port: 5195, strictPort: true }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();
const shots = process.env.PN_SHOTS;
try {
  const page = await browser.newPage({ viewport: { width: 1100, height: 760 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('http://localhost:5195/zapfix/');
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

  // No room above: the card goes below the margin, not over it.
  await page.evaluate(() => scrollBy(0, document.querySelector('[data-testid="margin-far"]').getBoundingClientRect().top - 20));
  await page.mouse.move(500, 31);
  await page.mouse.move(500, 30);
  const low = await sr('.card').boundingBox();
  const shown = await area('margin');
  assert.ok(low.y >= shown.bottom, `the card does not cover the margin: ${low.y} is above ${shown.bottom}`);
  await page.evaluate(() => scrollTo(0, 0));
  await hover('margin-far');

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
  const gaps = () => sr('.hl .gap').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON()));
  const plans = await page.locator('.plan').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON()));
  const between = await gaps();
  assert.equal(between.length, 2, 'the gaps of the parent are drawn');
  between.forEach((g, i) => {
    near(g.left, plans[i].right, 'a gap starts where a plan ends');
    near(g.right, plans[i + 1].left, 'and ends where the next one starts');
  });
  await page.keyboard.press('ArrowUp');
  assert.equal((await gaps()).length, 2, 'the container shows its own gaps');

  await hover('grid-child');
  assert.match(await words(), /parent <div>: grid · gap 16px 40px/);
  assert.deepEqual((await gaps()).map((g) => [Math.round(g.width), Math.round(g.height)]).filter(([w, h]) => w === 40 || h === 16).length, 3, 'two column gaps and one row gap');
  await shot('grid');

  await hover('negative-margin');
  assert.equal((await gaps()).length, 0, 'no gaps are left behind');
  assert.match(await words(), /margin -14px 0 0 150px/);

  await hover('scaled');
  assert.match(await words(), /padding 12px/, 'the words give the CSS value');
  // Border widths are whole pixels in the browser, so 17.99 is drawn as 17.
  for (const w of (await area('padding')).widths) assert.ok(w >= 17 && w <= 18, `the drawing follows the scale: ${w}`);

  await page.locator('[data-testid="inline-wrap"]').scrollIntoViewIfNeeded();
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
  // The button next to the file opens it in the editor, at the line, and the note can go on.
  const file = await sr('.pop .where').textContent();
  await page.keyboard.type('Too much ');
  const openButton = sr('.pop [data-act="editor"]');
  assert.equal(await openButton.getAttribute('aria-label'), 'Open in your editor');
  await openButton.click();
  for (let i = 0; i < 50 && !existsSync(opened); i++) await page.waitForTimeout(100);
  const asked = readFileSync(opened, 'utf8').trim().split('\n').pop();
  assert.match(file, /^site\/src\/scenarios\/Spacing\.svelte:\d+:\d+$/);
  assert.equal(asked, join(process.cwd(), file), 'the file, line and column of the element');
  await page.keyboard.type('room below');
  // An editor chosen in the settings is opened by its own address, and Vite is not asked.
  rmSync(opened);
  await page.evaluate(() => {
    window.__sameLoad = true;
    addEventListener('beforeunload', () => (window.__left = true));
    document.querySelector('[data-zapfix]').shadowRoot.addEventListener('click', (e) => {
      const link = e.target.closest('a[href]');
      if (!link) return;
      window.__address = link.href;
      e.preventDefault(); // no editor in a test
    }, true);
  });
  const choose = async (name) => {
    await sr('[data-act="settings"]').click();
    await sr('[data-choice="editor"]').selectOption({ label: name });
    await sr('[data-act="settings"]').click();
  };
  assert.equal(await sr('[data-choice="editor"]').inputValue(), 'auto', 'Auto to begin with');
  await choose('VS Code');
  await openButton.click();
  assert.equal(await page.evaluate(() => window.__address), `vscode://file${join(process.cwd(), file)}`);
  await choose('Zed');
  await openButton.click();
  assert.equal(await page.evaluate(() => window.__address), `zed://file${join(process.cwd(), file)}`);
  assert.match(await sr('.msg').textContent(), /in Zed/);
  assert.equal(await sr('.pop').count(), 1, 'the picker did not take the link for an element of the page');
  assert.equal(existsSync(opened), false, 'Vite was not asked');
  assert.equal(await page.evaluate(() => window.__left), undefined);
  assert.equal(await sr('.pop textarea').inputValue(), 'Too much room below', 'the note box has the focus again');
  await page.keyboard.press('Control+Enter');
  await page.keyboard.press('Alt+Enter');
  await sr('.msg').filter({ hasText: 'Sent' }).waitFor();
  const md = readFileSync(join(root, dir, 'batches', '1', 'notes.md'), 'utf8');
  assert.match(md, /Spacing: margin 0 0 56px/);
  assert.equal(await page.locator('#received pre').count(), 0, 'with a server the notes are written, not shown');
  assert.match(await page.locator('#received .empty').textContent(), /site\/\.zapfix\/batches/);
  assert.match(readFileSync(join(root, dir, 'batches', '1', 'notes.json'), 'utf8'), /"margin"/);

  // A pin is not drawn over the card.
  const order = await sr('.card').evaluate((el) => {
    const pin = document.createElement('button');
    pin.className = 'pin';
    el.getRootNode().querySelector('.pins').append(pin);
    const z = [el, pin].map((e) => Number(getComputedStyle(e).zIndex));
    pin.remove();
    return z;
  });
  assert.ok(order[0] > order[1], `the card is above the pins: ${order}`);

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
  assert.equal(await sr('[data-choice="editor"]').inputValue(), 'zed', 'the editor is kept too');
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
