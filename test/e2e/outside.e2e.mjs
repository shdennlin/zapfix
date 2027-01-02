// Real browser: the page's menus close on a press outside them. Using the picker must not count as one,
// or what is in a menu could never be picked with the mouse.
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../fixture/', import.meta.url));
rmSync(join(root, '.zapfix'), { recursive: true, force: true });

// One menu for each usual way to notice a press outside. The listeners are there from the page's first
// script on, before anything is opened: the hardest case for the picker.
const MENUS = `
const ways = [
  ['window', 'pointerdown', true], ['window', 'mousedown', true], ['document', 'mousedown', true],
  ['document', 'pointerdown', false], ['document', 'mousedown', false], ['document', 'click', false],
  ['menu', 'focusout', false],
];
const box = document.createElement('div');
box.id = 'menus';
document.body.prepend(box);
for (const [on, type, capture] of ways) {
  const menu = document.createElement('div');
  menu.className = 'menu';
  menu.dataset.way = [on, type, capture ? 'capture' : 'bubble'].join(' ');
  menu.innerHTML = '<button class="item">' + menu.dataset.way + '</button>';
  box.append(menu);
  const target = { window, document, menu }[on];
  target.addEventListener(type, (e) => {
    const where = type === 'focusout' ? e.relatedTarget : e.target;
    if (type === 'focusout' ? !menu.contains(where) : !box.contains(where)) menu.hidden = true;
  }, capture);
}
window.openMenus = () => {
  for (const m of box.children) m.hidden = false;
  box.querySelector('[data-way^="menu"] .item').focus();
};
`;
const menus = { name: 'menus', transform: (code, id) => (id.endsWith('/src/main.js') ? { code: `${code}\n${MENUS}`, map: null } : null) };

const server = await createServer({ root, configFile: join(root, 'vite.config.js'), plugins: [menus], server: { port: 5194, strictPort: true }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  await page.goto('http://localhost:5194/');
  await page.waitForSelector('#menus');
  await page.waitForSelector('[data-zapfix]', { state: 'attached' });
  const sr = (sel) => page.locator(`[data-zapfix] >> ${sel}`);
  const closed = () => page.evaluate(() => [...document.querySelectorAll('.menu')].filter((m) => m.hidden).map((m) => m.dataset.way));
  const reopen = () => page.evaluate(() => window.openMenus());

  // The menus do work: a press on the page closes every one.
  await reopen();
  await page.click('#title');
  assert.equal((await closed()).length, 7, 'a press on the page closes the menus');

  await reopen();
  await sr('.fab').click();
  assert.deepEqual(await closed(), [], 'the round button closes no menu');
  await reopen();
  await sr('[data-act="pick"]').click();
  assert.equal(await sr('[data-act="pick"]').getAttribute('aria-pressed'), 'true', 'picking has started');
  assert.deepEqual(await closed(), [], 'the pick button closes no menu');

  // An item can be picked, and a note written. (Typing needs the focus, so the focusout menu may go.)
  const pressed = async () => (await closed()).filter((way) => !way.includes('focusout'));
  await page.click('[data-way="window mousedown capture"] .item');
  await sr('textarea').click();
  await page.keyboard.type('Make it bold');
  assert.deepEqual(await pressed(), [], 'the note box closes no menu');
  await sr('.pop [data-act="save"]').click();
  assert.equal(await sr('.pop').count(), 0, 'the note is saved');
  assert.deepEqual(await pressed(), [], 'saving closes no menu');

  // While picking, a press on the page belongs to the picker, whoever listens first.
  if ((await sr('[data-act="pick"]').getAttribute('aria-pressed')) !== 'true') await page.keyboard.press('Alt+KeyP');
  await page.click('#title');
  assert.deepEqual(await pressed(), [], 'picking something outside closes no menu');
  await sr('.pop [data-act="cancel"]').click();

  // The other controls still work.
  await sr('[data-act="settings"]').click();
  const box = sr('[data-setting="keepNotes"]');
  const before = await box.isChecked();
  await box.click();
  assert.equal(await box.isChecked(), !before, 'a checkbox still toggles');
  assert.deepEqual(await pressed(), [], 'the settings close no menu');
  console.log('outside e2e ok');
} finally {
  await browser.close();
  await server.close();
  rmSync(join(root, '.zapfix'), { recursive: true, force: true });
}
