// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { step, type Direction, type NavState } from '../src/core/navigate.js';

// jsdom has no layout, so "sized" is decided by a data attribute.
const sized = (el: Element) => !el.hasAttribute('data-zero');
const $ = (id: string) => document.getElementById(id)!;
const at = (id: string, trail: string[] = []): NavState => ({ current: $(id), trail: trail.map($) });
const go = (s: NavState, dir: Direction, ignore?: (el: Element) => boolean) => step(s, dir, { sized, ignore });
const id = (s: NavState) => s.current.id || s.current.tagName.toLowerCase();

beforeEach(() => {
  document.body.innerHTML = `
    <main id="m">
      <section id="s"><h2 id="h">t</h2><p id="p">x</p><span id="hid" data-zero></span><em id="e">y</em></section>
      <aside id="a"><div id="w" data-zero><h3 id="h3">z</h3></div></aside>
    </main>`;
});

describe('up', () => {
  it('goes to the parent, then on up to body, and stops there: html is never reached', () => {
    let s = at('h');
    s = go(s, 'up');
    expect(id(s)).toBe('s');
    s = go(s, 'up');
    expect(id(s)).toBe('m');
    s = go(s, 'up');
    expect(id(s)).toBe('body');
    expect(go(s, 'up')).toBe(s);
  });
  it('walks past a parent that takes no room', () => {
    expect(id(go(at('h3'), 'up'))).toBe('a');
  });
  it('remembers where it came from', () => {
    const s = go(go(at('h'), 'up'), 'up');
    expect(s.trail.map((e) => e.id)).toEqual(['h', 's']);
  });
  it('does not change the state it was given', () => {
    const start = at('h');
    go(start, 'up');
    expect(start.trail).toEqual([]);
    expect(id(start)).toBe('h');
  });
});

describe('down', () => {
  it('returns along the way it went up', () => {
    let s = at('h');
    s = go(go(go(s, 'up'), 'up'), 'up'); // h → s → m → body
    expect(id(s)).toBe('body');
    s = go(s, 'down');
    expect(id(s)).toBe('m');
    s = go(s, 'down');
    expect(id(s)).toBe('s');
    s = go(s, 'down');
    expect(id(s)).toBe('h');
    expect(s.trail).toEqual([]);
  });
  it('returns to the child it came from even when that is not the first child', () => {
    const up = go(at('p'), 'up'); // p is the second child of s
    expect(id(up)).toBe('s');
    expect(id(go(up, 'down'))).toBe('p'); // not h, the first child
  });
  it('goes to the first child that takes room when there is nothing to return to', () => {
    expect(id(go(at('m'), 'down'))).toBe('s');
    expect(id(go(at('s'), 'down'))).toBe('h');
  });
  it('skips a first child with no box', () => {
    document.getElementById('h')!.setAttribute('data-zero', '');
    expect(id(go(at('s'), 'down'))).toBe('p');
  });
  it('stays on an element without element children', () => {
    const s = at('h');
    expect(go(s, 'down')).toBe(s);
  });
  it('ignores a stale trail that is not below the current element', () => {
    expect(id(go(at('a', ['h']), 'down'))).toBe('h3'); // "h" is not inside a; the box-less w is walked through to h3
  });
  it('walks down through a wrapper with no box, as it walks up through one', () => {
    expect(id(go(at('a'), 'down'))).toBe('h3');
    expect(id(go(go(at('h3'), 'up'), 'down'))).toBe('h3');
  });
  it('stays when everything below takes no room', () => {
    document.getElementById('h3')!.setAttribute('data-zero', '');
    const s = at('a');
    expect(go(s, 'down')).toBe(s);
  });
});

describe('left and right', () => {
  it('move to the previous and next sibling, skipping those with no box', () => {
    expect(id(go(at('h'), 'right'))).toBe('p');
    expect(id(go(at('p'), 'right'))).toBe('e'); // #hid has no box
    expect(id(go(at('e'), 'left'))).toBe('p');
    expect(id(go(at('p'), 'left'))).toBe('h');
  });
  it('stay where they are at either end', () => {
    const first = at('h');
    const last = at('e');
    expect(go(first, 'left')).toBe(first);
    expect(go(last, 'right')).toBe(last);
  });
  it('forget the way up: a step down afterwards starts at the first child', () => {
    let s = go(at('h'), 'up'); // s, trail [h]
    s = go(s, 'right'); // a
    expect(s.trail).toEqual([]);
    s = go(s, 'left'); // s again
    expect(id(go(s, 'down'))).toBe('h');
  });
});

describe('ignore', () => {
  it('never lands on an ignored element, going up, down or sideways', () => {
    const ignore = (el: Element) => el.id === 's' || el.id === 'p';
    expect(id(go(at('h'), 'up', ignore))).toBe('m'); // s is walked past
    expect(id(go(at('h'), 'right', ignore))).toBe('e'); // p and the box-less span are skipped
    expect(id(go(at('m'), 'down', ignore))).toBe('a');
  });
});
