// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { breadcrumb, crumbLabel, jumpTo, step, visibleWindow, type NavState } from '../src/core/navigate.js';
import { namedClasses } from '../src/core/describe.js';

const sized = (el: Element) => !el.hasAttribute('data-zero');
const $ = (k: string) => (k === 'app' ? document.getElementById('app')! : document.querySelector(`[data-k="${k}"]`)!);
const at = (id: string, trail: string[] = []): NavState => ({ current: $(id), trail: trail.map($) });
const labels = (s: NavState, ignore?: (el: Element) => boolean) => breadcrumb(s, { sized, ignore }).crumbs.map((c) => c.label);

beforeEach(() => {
  document.body.innerHTML = `
    <div id="app">
      <main>
        <section data-k="s" class="card wide"><h2 data-k="h">t</h2><p data-k="p">x</p></section>
        <div data-k="w" data-zero><h3 data-k="h3">z</h3></div>
      </main>
    </div>`;
});

describe('crumbLabel', () => {
  it('is the tag, then the id, else the first class, else just the tag', () => {
    expect(crumbLabel($('s'))).toBe('section.card');
    expect(crumbLabel($('app'))).toBe('div#app');
    expect(crumbLabel($('h'))).toBe('h2');
    expect(crumbLabel(document.body)).toBe('body');
  });
  it('shortens a long id or class', () => {
    const el = document.createElement('i');
    el.id = 'x'.repeat(40);
    expect(crumbLabel(el)).toBe(`i#${'x'.repeat(19)}…`);
    const c = document.createElement('b');
    c.className = 'y'.repeat(40);
    expect(crumbLabel(c)).toBe(`b.${'y'.repeat(19)}…`);
  });
});

describe('breadcrumb', () => {
  it('lists the layers from body down to the chosen element, which is the last and selected', () => {
    const { crumbs, selected } = breadcrumb(at('h'), { sized });
    expect(crumbs.map((c) => c.label)).toEqual(['body', 'div#app', 'main', 'section.card', 'h2']);
    expect(selected).toBe(4);
    expect(crumbs[selected].el).toBe($('h'));
  });
  it('never lists html, and leaves out a layer with no box', () => {
    expect(labels(at('h3'))).toEqual(['body', 'div#app', 'main', 'h3']); // #w has no box
    expect(labels(at('h'))).not.toContain('html');
  });
  it('leaves out ignored layers (the picker\'s own)', () => {
    expect(labels(at('h'), (el) => el.tagName === 'MAIN')).toEqual(['body', 'div#app', 'section.card', 'h2']);
  });
  it('keeps the layers below that a step up came from, so you can go back down', () => {
    const up = step(step(at('h'), 'up', { sized }), 'up', { sized }); // h → section → main
    const { crumbs, selected } = breadcrumb(up, { sized });
    expect(crumbs.map((c) => c.label)).toEqual(['body', 'div#app', 'main', 'section.card', 'h2']);
    expect(selected).toBe(2);
  });
  it('drops a remembered layer that is no longer below the chosen one', () => {
    expect(labels(at('p', ['h']))).toEqual(['body', 'div#app', 'main', 'section.card', 'p']); // h is not inside p
    expect(labels(at('s', ['p', 'h']))).toEqual(['body', 'div#app', 'main', 'section.card', 'h2']);
  });
  it('does not change what it is given', () => {
    const s = at('h');
    breadcrumb(s, { sized });
    expect(s.trail).toEqual([]);
  });
});

describe('jumpTo', () => {
  it('chooses that layer and remembers the ones below it, nearest last', () => {
    const { crumbs } = breadcrumb(at('h'), { sized });
    const s = jumpTo(crumbs, 2); // main
    expect(s.current).toBe($('s').parentElement);
    expect(s.trail.map((e) => e.tagName.toLowerCase())).toEqual(['h2', 'section']);
  });
  it('lets a step down after a jump go to the layer just below it', () => {
    const { crumbs } = breadcrumb(at('h'), { sized });
    const jumped = jumpTo(crumbs, 2);
    expect(step(jumped, 'down', { sized }).current).toBe($('s'));
  });
  it('round-trips: jumping to a layer and listing again gives the same layers', () => {
    const { crumbs } = breadcrumb(at('h'), { sized });
    for (let i = 0; i < crumbs.length; i++) {
      const again = breadcrumb(jumpTo(crumbs, i), { sized });
      expect(again.crumbs.map((c) => c.label)).toEqual(crumbs.map((c) => c.label));
      expect(again.selected).toBe(i);
    }
  });
  it('refuses a layer that is not in the list', () => {
    const { crumbs } = breadcrumb(at('h'), { sized });
    expect(() => jumpTo(crumbs, 9)).toThrow(RangeError);
    expect(() => jumpTo(crumbs, -1)).toThrow(RangeError);
  });
});

describe('visibleWindow', () => {
  it('shows everything when it fits', () => {
    expect(visibleWindow(4, 3, 6)).toEqual({ start: 0, end: 4 });
    expect(visibleWindow(6, 0, 6)).toEqual({ start: 0, end: 6 });
  });
  it('centres the window on the chosen layer, and stays inside the list', () => {
    expect(visibleWindow(10, 5, 6)).toEqual({ start: 2, end: 8 });
    expect(visibleWindow(10, 0, 6)).toEqual({ start: 0, end: 6 });
    expect(visibleWindow(10, 9, 6)).toEqual({ start: 4, end: 10 });
  });
  it('always contains the chosen layer', () => {
    for (let n = 7; n < 14; n++) {
      for (let sel = 0; sel < n; sel++) {
        const w = visibleWindow(n, sel, 6);
        expect(sel).toBeGreaterThanOrEqual(w.start);
        expect(sel).toBeLessThan(w.end);
        expect(w.end - w.start).toBe(6);
      }
    }
  });
});

describe('classes a person wrote', () => {
  it('leaves out the ones Svelte makes', () => {
    expect(namedClasses(['plan', 's-OMdrlS9xPdJ6', 'svelte-1a2b3c'])).toEqual(['plan']);
  });
  it('keeps names that only look a little like them', () => {
    const own = ['s-navigation-x', 's-12', 'svelte-card', 'is-open'];
    expect(namedClasses(own)).toEqual(own);
  });
  it('names a layer by the first class that means something', () => {
    document.body.innerHTML = '<main class="s-XsEmFtvddWTw"><p class="s-OMdrlS9xPdJ6 line">x</p></main>';
    expect(crumbLabel(document.querySelector('main')!)).toBe('main');
    expect(crumbLabel(document.querySelector('p')!)).toBe('p.line');
  });
});
