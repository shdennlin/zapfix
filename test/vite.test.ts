import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveConfig } from 'vite';
import { describe, expect, it } from 'vitest';
import { BadBatch, MAX_NOTES, isLocalHost, parseBatch, writeBatch } from '../src/vite/handler.js';
import { canHold, zapfix, startCall } from '../src/vite/index.js';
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
  const tmp = () => mkdtempSync(join(tmpdir(), 'zapfix-'));
  const read = (root: string, path: string) => readFileSync(join(root, path), 'utf8');

  it('writes the batch to a folder of its own, as json and markdown, with a fresh state, and ignores the folder', () => {
    const root = tmp();
    const r = writeBatch(root, '.zapfix', batch(2), new Date('2026-12-20T01:02:03.456Z'));
    expect(r).toMatchObject({ path: '.zapfix/batches/1/notes.md', count: 2, ids: [1, 2] });
    expect(r.prompt).toContain('.zapfix/batches/1/notes.md');
    expect(readdirSync(join(root, '.zapfix/batches'))).toEqual(['1']);
    expect(readdirSync(join(root, '.zapfix/batches/1')).sort()).toEqual(['notes.json', 'notes.md', 'state.json']);
    expect(read(root, '.zapfix/batches/1/notes.md')).toContain('# Page notes (2)');
    expect(read(root, '.zapfix/.gitignore')).toBe('*\n');
  });

  it('leaves the earlier batches alone and goes on with their numbers', () => {
    const root = tmp();
    writeBatch(root, 'd', batch(2));
    const before = ['notes.json', 'notes.md', 'state.json'].map((f) => read(root, `d/batches/1/${f}`));
    const r = writeBatch(root, 'd', batch(3));
    expect(r.ids).toEqual([3, 4, 5]);
    expect(['notes.json', 'notes.md', 'state.json'].map((f) => read(root, `d/batches/1/${f}`))).toEqual(before);
    expect(JSON.parse(read(root, 'd/batches/2/notes.json')).notes.map((n: Note) => n.id)).toEqual([3, 4, 5]);
    expect(Object.keys(JSON.parse(read(root, 'd/batches/2/state.json')).notes)).toEqual(['3', '4', '5']);
    expect(read(root, 'd/batches/2/notes.md')).toContain('## 5. n3');
  });

  it('counts batches as numbers: 10 comes after 9', () => {
    const root = tmp();
    for (let i = 0; i < 11; i++) writeBatch(root, 'd', batch(1));
    expect(readdirSync(join(root, 'd/batches')).map(Number).sort((a, b) => a - b).at(-1)).toBe(11);
    expect(writeBatch(root, 'd', batch(1)).ids).toEqual([12]);
  });

  it('takes the next number when another server has just taken this one', () => {
    const root = tmp();
    writeBatch(root, 'd', batch(1));
    mkdirSync(join(root, 'd/batches/2'));
    writeFileSync(join(root, 'd/batches/2/other'), 'taken');
    const r = writeBatch(root, 'd', batch(1));
    expect(r.path).toBe('d/batches/3/notes.md');
    expect(readFileSync(join(root, 'd/batches/2/other'), 'utf8')).toBe('taken');
  });
});

describe('plugin', () => {
  const plugin = zapfix() as any;
  it('is dev only', () => expect(plugin.apply).toBe('serve'));
  it('injects the picker into an index.html', () => {
    const tags = plugin.transformIndexHtml();
    expect(tags[0].attrs.src).toBe('/@id/__x00__virtual:zapfix/client');
    expect(tags[0].children).toBeUndefined();
  });
  it('adds the import to the SvelteKit client entry and to nothing else', () => {
    const kit = plugin.transform('export {}', '/x/node_modules/@sveltejs/kit/src/runtime/client/entry.js?v=1');
    expect(kit.code.startsWith("import 'virtual:zapfix/client';")).toBe(true);
    expect(plugin.transform('export {}', '/x/src/app.ts')).toBeNull();
  });
  // Only a Vite client that waits for its listeners can be held (6.3 and later); the others get no hold at all.
  it.each([
    ['6.3+', 'await hmrClient.notifyListeners("vite:beforeUpdate", payload);', true],
    ['8', "await activeHmrClient.notifyListeners('vite:beforeUpdate', payload)", true],
    ['6.0 to 6.2', 'hmrClient.notifyListeners("vite:beforeUpdate", payload);', false],
    ['5', 'notifyListeners("vite:beforeUpdate", payload);', false],
  ])('can hold only when the running Vite client waits for its listeners: Vite %s', async (_v, client, waits) => {
    const dir = mkdtempSync(join(tmpdir(), 'pick-client-'));
    writeFileSync(join(dir, 'client.mjs'), `async function handleMessage(payload) {\n  ${client}\n}`);
    expect(await canHold(async () => ({ id: `${join(dir, 'client.mjs')}?v=1` }))).toBe(waits);
  });
  it('cannot hold when the Vite client is not found or cannot be read', async () => {
    expect(await canHold(async () => null)).toBe(false);
    expect(await canHold(async () => ({ id: '/not/there.mjs' }))).toBe(false);
  });
  it('gives the picker the hot API only when it can hold', () => {
    expect(startCall({ dir: 'd' }, true)).toBe('start({"dir":"d"}, import.meta.hot);');
    expect(startCall({ dir: 'd' }, false)).toBe('start({"dir":"d"});');
  });
  // Checked with Vite's own reading of `base`, which is not always what was written.
  it.each([[undefined, '/'], ['/app/', '/app/'], ['/app', '/app/'], ['./', '/'], ['https://cdn.example/app/', '/app/']])('loads the picker from below the base of the app: %s', async (base, path) => {
    const own = zapfix() as any;
    await resolveConfig({ base, configFile: false, plugins: [own], logLevel: 'silent' }, 'serve');
    expect(own.transformIndexHtml()[0].attrs.src).toBe(`${path}@id/__x00__virtual:zapfix/client`);
  });
  it('resolves its virtual module', () => {
    expect(plugin.resolveId('virtual:zapfix/client')).toBe('\0virtual:zapfix/client');
    expect(plugin.resolveId('other')).toBeNull();
  });
});
