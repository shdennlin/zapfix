// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { boxLines, readBox, rings, sides } from '../src/core/box.js';
import { describeElement } from '../src/core/describe.js';
import { toMarkdown } from '../src/core/format.js';
import type { BoxModel } from '../src/types.js';

const box = (over: Partial<BoxModel> = {}): BoxModel => ({ margin: [0, 0, 0, 0], border: [0, 0, 0, 0], padding: [0, 0, 0, 0], display: 'block', ...over });
beforeEach(() => (document.body.innerHTML = ''));

describe('sides', () => {
  it('writes four sides as short as CSS does', () => {
    expect(sides([24, 24, 24, 24])).toBe('24px');
    expect(sides([8, 16, 8, 16])).toBe('8px 16px');
    expect(sides([0, 16, 32, 16])).toBe('0 16px 32px');
    expect(sides([1, 2, 3, 4])).toBe('1px 2px 3px 4px');
    expect(sides([-8, 0, 0, 0])).toBe('-8px 0 0');
  });
  it('rounds to two decimals', () => expect(sides([10.6667, 10.6667, 10.6667, 10.6667])).toBe('10.67px'));
});

describe('readBox', () => {
  it('reads the element, and the parent that may be the real reason for a gap', () => {
    document.body.innerHTML =
      '<main style="display:flex;flex-direction:column;padding:12px"><p style="margin:0 0 32px;padding:4px;border:2px solid red">x</p></main>';
    const b = readBox(document.querySelector('p')!);
    expect(b.margin).toEqual([0, 0, 32, 0]);
    expect(b.padding).toEqual([4, 4, 4, 4]);
    expect(b.border).toEqual([2, 2, 2, 2]);
    expect(b.parent).toMatchObject({ tag: 'main', display: 'flex', direction: 'column', padding: [12, 12, 12, 12] });
  });
  it('has no parent for the root element', () => expect(readBox(document.documentElement).parent).toBeUndefined());
});

describe('boxLines', () => {
  it('leaves out what is zero', () => {
    expect(boxLines(box())).toEqual([]);
    expect(boxLines(box({ margin: [0, 0, 32, 0], padding: [24, 24, 24, 24] }))).toEqual(['margin 0 0 32px · padding 24px']);
  });
  it('names the layout and its gap, for the element and for its parent', () => {
    expect(boxLines(box({ display: 'flex', direction: 'column', gap: '16px', parent: { tag: 'main', display: 'grid', gap: '24px 8px', padding: [0, 0, 0, 0] } }))).toEqual([
      'flex column · gap 16px',
      'parent <main>: grid · gap 24px 8px',
    ]);
  });
  it('says nothing of a plain parent', () => expect(boxLines(box({ parent: { tag: 'div', display: 'block', padding: [0, 0, 0, 0] } }))).toEqual([]));
});

describe('rings', () => {
  const b = box({ margin: [10, 0, -5, 0], border: [1, 1, 1, 1], padding: [4, 4, 4, 4] });
  it('gives each ring its place from the edge of the element, and draws no negative margin', () => {
    expect(rings(b, 1, 1)).toEqual({
      margin: { inset: [-10, 0, 0, 0], width: [10, 0, 0, 0] },
      border: { inset: [0, 0, 0, 0], width: [1, 1, 1, 1] },
      padding: { inset: [1, 1, 1, 1], width: [4, 4, 4, 4] },
      content: { inset: [5, 5, 5, 5], width: [0, 0, 0, 0] },
    });
  });
  it('follows a scaled element', () => {
    expect(rings(b, 2, 3).margin.width).toEqual([30, 0, 0, 0]);
    expect(rings(b, 2, 3).padding).toEqual({ inset: [3, 2, 3, 2], width: [12, 8, 12, 8] });
  });
});

describe('what the AI gets', () => {
  const note = (target: object) => toMarkdown({
    createdAt: 'T', url: 'http://localhost/', viewport: { width: 1, height: 1 }, theme: null,
    notes: [{ id: 1, text: 'too much space', source: { framework: 'none', chain: [] }, target: target as never }],
  });
  it('carries the spacing with the note', () => {
    document.body.innerHTML = '<section style="margin:0 0 32px;padding:24px">x</section>';
    expect(note(describeElement(document.querySelector('section')!))).toContain('- Spacing: margin 0 0 32px · padding 24px');
  });
  it('still writes a note from before spacing was read', () => {
    expect(note({ selector: 'x', testid: null, tag: 'p', classes: [], text: '', rect: { x: 0, y: 0, width: 1, height: 1 } })).not.toContain('Spacing');
  });
});
