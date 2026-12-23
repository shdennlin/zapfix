// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { resolveSource, sourceLabel } from '../src/core/resolve.js';
import { describeElement, selectorOf } from '../src/core/describe.js';
import { createCollector } from '../src/core/batch.js';
import { agentPrompt, toMarkdown } from '../src/core/format.js';
import type { Batch, SourceRef } from '../src/types.js';

const el = (html: string) => {
  document.body.innerHTML = html;
  return document.body.firstElementChild as HTMLElement;
};

describe('resolveSource', () => {
  it('reads Svelte: file, line, column and the component chain', () => {
    const e = el('<div></div>');
    (e as any).__svelte_meta = {
      loc: { file: 'src/lib/Header.svelte', line: 12, column: 4 },
      parent: { type: 'component', file: 'src/lib/Shell.svelte', parent: { type: 'if', parent: null } },
    };
    const s = resolveSource(e);
    expect(s).toMatchObject({ framework: 'svelte', file: 'src/lib/Header.svelte', line: 12, column: 4, component: 'Header.svelte' });
    expect(s.chain).toEqual(['Shell.svelte']);
    expect(sourceLabel(s)).toBe('src/lib/Header.svelte:12:4');
  });

  it('reads React 18: _debugSource, and the names of the components above', () => {
    const e = el('<button></button>');
    function Button() {}
    function Page() {}
    (e as any).__reactFiber$abc = {
      type: 'button',
      _debugSource: { fileName: '/app/Button.tsx', lineNumber: 7, columnNumber: 3 },
      return: { type: Button, return: { type: Page, return: null } },
    };
    const s = resolveSource(e);
    expect(s).toMatchObject({ framework: 'react', file: '/app/Button.tsx', line: 7, component: 'Button' });
    expect(s.chain).toEqual(['Button', 'Page']);
  });

  it('reads React 19: no file or line, but the component names', () => {
    const e = el('<button></button>');
    function Card() {}
    (e as any).__reactFiber$x = { type: 'button', return: { type: Card, return: null } };
    const s = resolveSource(e);
    expect(s.framework).toBe('react');
    expect(s.file).toBeUndefined();
    expect(sourceLabel(s)).toBe('Card');
  });

  it('reads Vue 3: the single-file component and its parents', () => {
    const e = el('<p></p>');
    (e as any).__vueParentComponent = {
      type: { __file: '/src/Card.vue', name: 'Card' },
      parent: { type: { __name: 'App' }, parent: null },
    };
    const s = resolveSource(e);
    expect(s).toMatchObject({ framework: 'vue', file: '/src/Card.vue', component: 'Card' });
    expect(s.chain).toEqual(['Card', 'App']);
  });

  it('answers "none" for a plain element, so the page-level target carries the note', () => {
    expect(resolveSource(el('<p></p>'))).toEqual({ framework: 'none', chain: [] });
    expect(sourceLabel({ framework: 'none', chain: [] })).toBeNull();
  });

  it('prefers Svelte when an element has more than one framework key', () => {
    const e = el('<p></p>');
    (e as any).__svelte_meta = { loc: { file: 'a.svelte', line: 1 } };
    (e as any).__vueParentComponent = { type: { name: 'X' } };
    expect(resolveSource(e).framework).toBe('svelte');
  });
});

describe('describeElement', () => {
  it('uses the test id as the selector', () => {
    const e = el('<div data-testid="op-more" class="a b">  Hello   world </div>');
    const t = describeElement(e);
    expect(t).toMatchObject({ selector: '[data-testid="op-more"]', testid: 'op-more', tag: 'div', classes: ['a', 'b'], text: 'Hello world' });
  });

  it('builds a short readable path with positions when there is no test id', () => {
    document.body.innerHTML = '<main><ul><li>a</li><li id="second">b</li><li>c</li></ul></main>';
    expect(selectorOf(document.getElementById('second')!)).toBe('#second');
    expect(selectorOf(document.querySelectorAll('li')[2])).toBe('body > main > ul > li:nth-of-type(3)');
  });

  it('stops at the nearest ancestor with a test id', () => {
    document.body.innerHTML = '<section data-testid="panel"><div><span>x</span></div></section>';
    expect(selectorOf(document.querySelector('span')!)).toBe('[data-testid="panel"] > div > span');
  });

  it('cuts long text and escapes a quote in the test id', () => {
    const e = el(`<div data-testid='a"b'>${'x'.repeat(500)}</div>`);
    const t = describeElement(e);
    expect(t.text).toHaveLength(120);
    expect(t.selector).toBe('[data-testid="a\\"b"]');
  });
});

describe('collector', () => {
  const src: SourceRef = { framework: 'none', chain: [] };
  const tgt = { selector: 'x', testid: null, tag: 'div', classes: [], text: '', rect: { x: 0, y: 0, width: 1, height: 1 } };
  const meta: Omit<Batch, 'notes' | 'createdAt'> = { url: 'http://localhost/', viewport: { width: 1, height: 2 }, theme: null };

  it('numbers notes in order, edits and removes them, and trims text', () => {
    const c = createCollector();
    const a = c.add('  one ', src, tgt);
    const b = c.add('two', src, tgt);
    expect([a.id, b.id]).toEqual([1, 2]);
    expect(c.list()[0].text).toBe('one');
    c.update(1, ' ONE ');
    expect(c.list()[0].text).toBe('ONE');
    c.remove(1);
    expect(c.list().map((n) => n.id)).toEqual([2]);
    expect(c.count()).toBe(1);
  });

  it('clear starts the numbering again', () => {
    const c = createCollector();
    c.add('a', src, tgt);
    c.clear();
    expect(c.count()).toBe(0);
    expect(c.add('b', src, tgt).id).toBe(1);
  });

  it('sends a kept note once, and again only when its text changed', () => {
    const c = createCollector();
    c.add('a', src, tgt);
    c.add('b', src, tgt);
    c.markSent([1, 2], [11, 12]);
    expect(c.count()).toBe(2);
    expect(c.unsent()).toBe(0);
    expect(c.list().map((n) => n.sentAs)).toEqual([11, 12]);
    c.update(1, 'a');
    expect(c.unsent()).toBe(0);
    c.update(2, 'b, but bigger');
    c.add('c', src, tgt);
    const batch = c.toBatch(meta);
    expect(batch.notes.map((n) => n.text)).toEqual(['b, but bigger', 'c']);
    expect(batch.notes.every((n) => !('sentAs' in n))).toBe(true);
  });

  it('makes a batch that is a copy: later edits do not change it', () => {
    const c = createCollector();
    c.add('a', src, tgt);
    const batch = c.toBatch({ ...meta, createdAt: 'T' });
    c.add('b', src, tgt);
    expect(batch.notes).toHaveLength(1);
    expect(batch.createdAt).toBe('T');
  });
});

describe('format', () => {
  it('writes each note with its source, element and text', () => {
    const md = toMarkdown({
      createdAt: 'T', url: 'http://localhost:5173/x', viewport: { width: 1344, height: 800 }, theme: 'dark',
      notes: [{
        id: 7, text: 'Move the stage next to the title',
        source: { framework: 'svelte', file: 'src/Header.svelte', line: 231, column: 3, component: 'Header.svelte', chain: ['Header.svelte', 'Page.svelte'] },
        target: { selector: '[data-testid="stage-indicator"]', testid: 'stage-indicator', tag: 'div', classes: ['flex'], text: 'Exploit', rect: { x: 5, y: 6, width: 90, height: 30 } },
      }],
    });
    expect(md).toContain('# Page notes (1)');
    expect(md).toContain('## 7. Move the stage next to the title');
    expect(md).toContain('`src/Header.svelte:231:3` (svelte)');
    expect(md).toContain('Inside: Header.svelte › Page.svelte');
    expect(md).toContain('dark theme');
    expect(md).toContain('90×30 at 5,6');
  });

  it('words the prompt for one note and for several', () => {
    expect(agentPrompt('.pick-notes/batches/1/notes.md', 1)).toContain('(1 note on');
    expect(agentPrompt('.pick-notes/batches/1/notes.md', 3)).toContain('(3 notes on');
  });
});
