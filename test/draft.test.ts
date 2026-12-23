// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createCollector } from '../src/core/batch.js';
import { describeElement } from '../src/core/describe.js';
import { locate, parseDraft, type Draft } from '../src/core/draft.js';
import { toMarkdown } from '../src/core/format.js';
import type { SourceRef } from '../src/types.js';

const src: SourceRef = { framework: 'svelte', file: 'src/A.svelte', line: 3, chain: ['A.svelte'] };
const page = (html: string) => {
  document.body.innerHTML = html;
};
const q = (sel: string) => document.querySelector(sel)!;

describe('locate', () => {
  it('finds the element again after it was replaced by an equal one', () => {
    page('<main><h1>Title</h1><p>Text</p></main>');
    const old = q('p');
    const target = describeElement(old);
    page('<main><h1>Title</h1><p>Text</p></main>');
    expect(locate(target, document)).toBe(q('p'));
    expect(locate(target, document)).not.toBe(old);
  });

  it('accepts a changed text when the selector does not depend on a position', () => {
    page('<main><h1 id="title">Old</h1></main>');
    const target = describeElement(q('h1'));
    page('<main><h1 id="title">New</h1></main>');
    expect(locate(target, document)).toBe(q('h1'));
  });

  it('does not take the neighbour that moved into the place of a removed list item', () => {
    page('<ul><li>One</li><li>Two</li><li>Three</li></ul>');
    const target = describeElement(document.querySelectorAll('li')[1]);
    page('<ul><li>One</li><li>Three</li></ul>');
    expect(locate(target, document)).toBeNull();
  });

  it('uses the text to choose between elements that share a test id', () => {
    page('<b data-testid="row">One</b><b data-testid="row">Two</b>');
    const target = describeElement(document.querySelectorAll('b')[1]);
    expect(locate(target, document)).toBe(document.querySelectorAll('b')[1]);
  });

  it('does not guess between elements that look the same', () => {
    page('<b data-testid="row">Same</b><b data-testid="row">Same</b>');
    expect(locate(describeElement(q('b')), document)).toBeNull();
  });

  it('wants the same tag, and survives a selector that is not valid', () => {
    page('<h1 id="title">T</h1>');
    const target = describeElement(q('h1'));
    page('<div id="title">T</div>');
    expect(locate(target, document)).toBeNull();
    expect(locate({ ...target, selector: '>>>' }, document)).toBeNull();
  });
});

describe('collector: snapshot and restore', () => {
  it('goes on with the same notes and does not use a removed number again', () => {
    page('<p>Text</p>');
    const target = describeElement(q('p'));
    const a = createCollector();
    a.add('one', src, target, '/x');
    a.add('two', src, target, '/x');
    a.remove(2);
    const b = createCollector(a.snapshot());
    expect(b.list()).toEqual(a.list());
    expect(b.list()[0].page).toBe('/x');
    expect(b.add('three', src, target).id).toBe(3);
  });

  it('takes the new place of an element, but keeps a known file when the new one has none', () => {
    page('<p>Text</p>');
    const target = describeElement(q('p'));
    const c = createCollector();
    c.add('one', src, target);
    c.retarget(1, { ...src, line: 9 }, { ...target, text: 'New' });
    expect(c.list()[0]).toMatchObject({ text: 'one', source: { line: 9 }, target: { text: 'New' } });
    c.retarget(1, { framework: 'none', chain: [] }, target);
    expect(c.list()[0].source).toMatchObject({ file: 'src/A.svelte', line: 9 });
  });
});

describe('parseDraft', () => {
  const draft = (): Draft => {
    page('<p>Text</p>');
    const target = describeElement(q('p'));
    return {
      version: 1,
      next: 2,
      notes: [{ id: 1, text: 'one', source: src, target, page: '/' }],
      open: { id: null, text: 'half a sen', source: src, target, page: '/' },
    };
  };

  it('reads back what was saved', () => {
    expect(parseDraft(JSON.stringify(draft()))).toEqual(draft());
    expect(parseDraft(JSON.stringify({ ...draft(), open: null }))?.open).toBeNull();
  });

  it('ignores anything it does not know', () => {
    const d = draft();
    const bad = [null, '', '{not json', 'null', '[]', JSON.stringify({ ...d, version: 2 }), JSON.stringify({ ...d, next: 'x' }),
      JSON.stringify({ ...d, notes: [{ id: 1, text: 'x' }] }), JSON.stringify({ ...d, notes: [{ ...d.notes[0], target: {} }] })];
    for (const raw of bad) expect(parseDraft(raw)).toBeNull();
  });

  it('keeps the notes when only the open note box is damaged', () => {
    const got = parseDraft(JSON.stringify({ ...draft(), open: { id: null, text: 4 } }));
    expect(got?.notes).toHaveLength(1);
    expect(got?.open).toBeNull();
  });
});

describe('toMarkdown', () => {
  it('names the page of a note only when it is not the page the batch was sent from', () => {
    page('<p>Text</p>');
    const c = createCollector();
    c.add('here', src, describeElement(q('p')), '/x');
    c.add('there', src, describeElement(q('p')), '/other');
    const md = toMarkdown(c.toBatch({ url: 'http://localhost:1/x?a=1', viewport: { width: 1, height: 1 }, theme: null }));
    expect(md.match(/- Page: /g)).toHaveLength(1);
    expect(md).toContain('- Page: /other');
  });
});
