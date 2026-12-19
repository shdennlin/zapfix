import { mkdtempSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BadBatch, MAX_NOTES, isLocalHost, parseBatch, writeBatch } from '../src/vite/handler.js';
import { pickNotes } from '../src/vite/index.js';
import type { Batch, Note } from '../src/types.js';

const note = (id: number): Note => ({
  id, text: `n${id}`, source: { framework: 'none', chain: [] },
  target: { selector: 'x', testid: null, tag: 'div', classes: [], text: '', rect: { x: 0, y: 0, width: 1, height: 1 } },
});
const batch = (n = 2): Batch => ({ createdAt: 'T', url: 'http://localhost/', viewport: { width: 1, height: 1 }, theme: null, notes: Array.from({ length: n }, (_, i) => note(i + 1)) });

describe('parseBatch', () => {
  it('accepts a well-formed batch', () => {
    expect(parseBatch(batch()).notes).toHaveLength(2);
  });
  it.each([
    ['null', null],
    ['no notes key', { url: 'x' }],
    ['empty notes', { ...batch(0) }],
    ['a note without text', { ...batch(1), notes: [{ id: 1, source: {}, target: {} }] }],
    ['a non-string url', { ...batch(1), url: 3 }],
  ])('refuses %s', (_name, raw) => {
    expect(() => parseBatch(raw)).toThrow(BadBatch);
  });
  it('refuses more notes than the cap', () => {
    expect(() => parseBatch(batch(MAX_NOTES + 1))).toThrow(/too many/);
  });
});

describe('isLocalHost', () => {
  it.each([['localhost:5173', true], ['127.0.0.1:3000', true], ['[::1]:80', true], ['app.localhost:1', true], ['evil.com', false], ['localhost.evil.com', false], [undefined, false]])(
    '%s → %s',
    (host, ok) => expect(isLocalHost(host as string | undefined)).toBe(ok),
  );
});

describe('writeBatch', () => {
  it('writes the latest batch as json and markdown, keeps a dated copy, and ignores the folder', () => {
    const root = mkdtempSync(join(tmpdir(), 'pick-notes-'));
    const r = writeBatch(root, '.pick-notes', batch(2), new Date('2026-12-20T01:02:03.456Z'));
    expect(r).toMatchObject({ path: '.pick-notes/inbox.md', count: 2 });
    expect(r.prompt).toContain('.pick-notes/inbox.md');
    expect(JSON.parse(readFileSync(join(root, '.pick-notes/inbox.json'), 'utf8')).notes).toHaveLength(2);
    expect(readFileSync(join(root, '.pick-notes/inbox.md'), 'utf8')).toContain('# Page notes (2)');
    expect(readFileSync(join(root, '.pick-notes/.gitignore'), 'utf8')).toBe('*\n');
    expect(readdirSync(join(root, '.pick-notes/history'))).toEqual(['2026-12-20T01-02-03-456Z.json']);
  });

  it('replaces inbox.json on the next send but keeps both in history', () => {
    const root = mkdtempSync(join(tmpdir(), 'pick-notes-'));
    writeBatch(root, 'd', batch(1), new Date('2026-12-20T00:00:00Z'));
    writeBatch(root, 'd', batch(3), new Date('2026-12-20T00:00:05Z'));
    expect(JSON.parse(readFileSync(join(root, 'd/inbox.json'), 'utf8')).notes).toHaveLength(3);
    expect(readdirSync(join(root, 'd/history'))).toHaveLength(2);
    expect(existsSync(join(root, 'd/inbox.md'))).toBe(true);
  });
});

describe('plugin', () => {
  const plugin = pickNotes() as any;
  it('is dev only', () => expect(plugin.apply).toBe('serve'));
  it('injects the picker into an index.html', () => {
    const tags = plugin.transformIndexHtml();
    expect(tags[0].attrs.src).toBe('/@id/__x00__virtual:pick-notes/client');
    expect(tags[0].children).toBeUndefined();
  });
  it('adds the import to the SvelteKit client entry and to nothing else', () => {
    const kit = plugin.transform('export {}', '/x/node_modules/@sveltejs/kit/src/runtime/client/entry.js?v=1');
    expect(kit.code.startsWith("import 'virtual:pick-notes/client';")).toBe(true);
    expect(plugin.transform('export {}', '/x/src/app.ts')).toBeNull();
  });
  it('resolves its virtual module', () => {
    expect(plugin.resolveId('virtual:pick-notes/client')).toBe('\0virtual:pick-notes/client');
    expect(plugin.resolveId('other')).toBeNull();
  });
});
