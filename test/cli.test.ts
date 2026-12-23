import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { main } from '../src/cli/index.js';
import { writeBatch } from '../src/vite/handler.js';
import type { Batch, Note } from '../src/types.js';

const note = (id: number, text: string): Note => ({
  id, text,
  source: { framework: 'svelte', file: `src/C${id}.svelte`, line: 10 + id, column: 2, component: `C${id}.svelte`, chain: [`C${id}.svelte`, 'Page.svelte'] },
  target: { selector: `#e${id}`, testid: null, tag: 'div', classes: [], text: '', rect: { x: 0, y: 0, width: 10, height: 20 } },
});
const batch = (createdAt = 'B1'): Batch => ({ createdAt, url: 'http://localhost:5173/x', viewport: { width: 1, height: 1 }, theme: null, notes: [note(1, 'Shrink the title'), note(2, 'Move the stage')] });

let root: string;
const NOW = new Date('2026-12-20T00:00:00Z');
function run(...argv: string[]) {
  const out: string[] = [];
  const err: string[] = [];
  const code = main(argv, { cwd: root, out: (t) => out.push(t), err: (t) => err.push(t), now: NOW });
  return { code, out: out.join('\n'), err: err.join('\n') };
}
const statePath = (b = 1) => join(root, `.pick-notes/batches/${b}/state.json`);
const state = (b = 1) => JSON.parse(readFileSync(statePath(b), 'utf8'));
const fixAndVerify = (id: string) => {
  run('mark', id, 'fixed', '--summary', 'c');
  run('mark', id, 'verified', '--evidence', 'e');
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'pick-cli-'));
  writeBatch(root, '.pick-notes', batch(), NOW);
});

describe('the sender writes progress', () => {
  it('writes a state.json with every note new', () => {
    expect(state().notes['1'].status).toBe('new');
    expect(state().batch).toBe('B1');
  });
  it('does not touch the progress of the batches before it', () => {
    run('mark', '1', 'reviewed', '--summary', 'plan');
    const before = readFileSync(statePath(1), 'utf8');
    writeBatch(root, '.pick-notes', batch('B2'), NOW);
    expect(readFileSync(statePath(1), 'utf8')).toBe(before);
    expect(state(2).notes['3'].status).toBe('new');
  });
});

describe('several batches', () => {
  beforeEach(() => {
    writeBatch(root, '.pick-notes', batch('B2'), NOW); // #3 and #4
  });
  it('mark finds the batch of a note by its number alone', () => {
    const first = readFileSync(statePath(1), 'utf8');
    expect(run('mark', '4', 'reviewed', '--summary', 'p').out).toBe('#4 → reviewed');
    expect(state(2).notes['4'].status).toBe('reviewed');
    expect(readFileSync(statePath(1), 'utf8')).toBe(first);
  });
  it('next goes on with the next batch when the older one is done', () => {
    expect(run('next').out).toContain('#1 [new]');
    fixAndVerify('1');
    fixAndVerify('2');
    expect(run('next').out).toContain('#3 [new]');
  });
  it('a failed note in an older batch does not hold up a newer one', () => {
    run('mark', '1', 'failed', '--summary', 'no');
    run('mark', '2', 'failed', '--summary', 'no');
    run('mark', '4', 'reviewed', '--summary', 'p');
    expect(JSON.parse(run('next', '--for', 'fix', '--json').out).id).toBe(4);
    fixAndVerify('4');
    expect(JSON.parse(run('next', '--for', 'fix', '--json').out).id).toBe(1);
  });
  it('status shows the batches that are open, and the latest one; --all shows every one', () => {
    const shown = (...a: string[]) => JSON.parse(run('status', '--json', ...a).out).batches.map((b: { id: number }) => b.id);
    expect(shown()).toEqual([1, 2]);
    for (const id of ['1', '2']) fixAndVerify(id);
    expect(shown()).toEqual([2]);
    expect(shown('--all')).toEqual([1, 2]);
    for (const id of ['3', '4']) fixAndVerify(id);
    expect(shown()).toEqual([2]);
  });
});

describe('drop', () => {
  it('ends notes, in any batch, and next no longer gives them', () => {
    writeBatch(root, '.pick-notes', batch('B2'), NOW);
    expect(run('drop', '1', '3', '--summary', 'changed my mind').out).toBe('#1 → dropped\n#3 → dropped');
    expect(state(1).notes['1']).toMatchObject({ status: 'dropped', summary: 'changed my mind' });
    expect(state(2).notes['3'].status).toBe('dropped');
    expect(run('next').out).toContain('#2 [new]');
  });
  it('drops two notes of one batch', () => {
    run('drop', '1', '2');
    expect(Object.values(state(1).notes).map((n) => (n as { status: string }).status)).toEqual(['dropped', 'dropped']);
    expect(run('next').out).toContain('done');
  });
  it('drops nothing when one of the numbers is wrong', () => {
    const before = readFileSync(statePath(1), 'utf8');
    expect(run('drop', '1', '9')).toMatchObject({ code: 1, err: expect.stringMatching(/No note #9/) });
    expect(readFileSync(statePath(1), 'utf8')).toBe(before);
  });
});

describe('status', () => {
  it('lists the batch, the counts and each note with its source', () => {
    const r = run('status');
    expect(r.code).toBe(0);
    expect(r.out).toContain('Batch 1 · sent B1 · http://localhost:5173/x · 2 notes');
    expect(r.out).toContain('verified 0 · fixed 0 · reviewed 0 · failed 0 · new 2 · dropped 0');
    expect(r.out).toContain('#1 [new] Shrink the title (src/C1.svelte:11:2)');
  });
  it('says so, in json, with the summary and the evidence once there are some', () => {
    run('mark', '1', 'fixed', '--summary', 'text-h2 to text-h3');
    run('mark', '1', 'verified', '--evidence', 'gate ok', '--evidence', 'h2 is 24px');
    const j = JSON.parse(run('status', '--json').out);
    expect(j.batches[0]).toMatchObject({ id: 1, open: true, url: 'http://localhost:5173/x' });
    expect(j.batches[0].counts).toMatchObject({ verified: 1, new: 1 });
    expect(j.batches[0].notes[0]).toMatchObject({ id: 1, status: 'verified', summary: 'text-h2 to text-h3', evidence: ['gate ok', 'h2 is 24px'] });
    expect(run('status').out).toContain('evidence: h2 is 24px');
  });
  it('explains what to do when nothing has been sent yet', () => {
    const empty = mkdtempSync(join(tmpdir(), 'pick-empty-'));
    const err: string[] = [];
    const code = main(['status'], { cwd: empty, out: () => {}, err: (t) => err.push(t) });
    expect(code).toBe(1);
    expect(err.join()).toContain('send a batch from the page first');
  });
  it('says that the files of the first version are not read', () => {
    const old = mkdtempSync(join(tmpdir(), 'pick-old-'));
    mkdirSync(join(old, '.pick-notes'));
    writeFileSync(join(old, '.pick-notes/inbox.json'), '{}');
    const err: string[] = [];
    expect(main(['status'], { cwd: old, out: () => {}, err: (t) => err.push(t) })).toBe(1);
    expect(err.join()).toMatch(/inbox\.json .*older version.*not read/);
  });
  it('does not write anything: another agent may be marking a note', () => {
    rmSync(statePath());
    run('status');
    run('next');
    expect(existsSync(statePath())).toBe(false);
  });
  it('reads another folder with --dir', () => {
    mkdirSync(join(root, 'other'));
    writeBatch(root, 'other', batch('B9'), NOW);
    expect(run('status', '--dir', 'other').out).toContain('sent B9');
  });
});

describe('next', () => {
  it('gives the first new note, then the first one to fix, then done', () => {
    expect(run('next').out).toContain('#1 [new] Shrink the title');
    expect(run('next').out).toContain('source: src/C1.svelte:11:2 (inside C1.svelte › Page.svelte)');
    run('mark', '1', 'reviewed', '--summary', 'p1');
    run('mark', '2', 'reviewed', '--summary', 'p2');
    expect(run('next', '--for', 'review').out).toContain('done');
    expect(run('next', '--for', 'fix').out).toContain('#1 [reviewed]');
    expect(run('next').out).toContain('last note: p1');
    run('mark', '1', 'fixed', '--summary', 'c');
    run('mark', '1', 'verified', '--evidence', 'e');
    run('mark', '2', 'fixed', '--summary', 'c');
    run('mark', '2', 'verified', '--evidence', 'e');
    expect(run('next').out).toBe('done: nothing left to work on.');
    expect(JSON.parse(run('next', '--json').out)).toEqual({ done: true });
  });
  it('gives the whole note in json, with its source and element', () => {
    const j = JSON.parse(run('next', '--json').out);
    expect(j).toMatchObject({ done: false, id: 1, status: 'new', source: 'src/C1.svelte:11:2', selector: '#e1' });
    expect(j.source_detail.framework).toBe('svelte');
    expect(j.target.rect.width).toBe(10);
  });
  it('refuses a stage it does not know', () => {
    expect(run('next', '--for', 'ship')).toMatchObject({ code: 1 });
  });
});

describe('mark', () => {
  it('moves a note and says so', () => {
    expect(run('mark', '1', 'reviewed', '--summary', 'shrink it').out).toBe('#1 → reviewed');
    expect(state().notes['1']).toMatchObject({ status: 'reviewed', summary: 'shrink it' });
    expect(state().notes['2'].status).toBe('new');
  });
  it.each([
    [['mark'], /Usage: pick-notes mark/],
    [['mark', 'one', 'fixed'], /not a note number/],
    [['mark', '1', 'done'], /Unknown status "done"/],
    [['mark', '1', 'new'], /back to "new"/],
    [['mark', '1', 'verified', '--evidence', 'e'], /cannot go to "verified"/],
    [['mark', '1', 'fixed'], /needs --summary/],
    [['mark', '7', 'fixed', '--summary', 's'], /No note #7/],
    [['mark', '1', 'fixed', '--summary'], /--summary needs a value/],
    [['mark', '1', 'dropped'], /pick-notes drop 1/],
    [['drop'], /Usage: pick-notes drop/],
    [['drop', 'one'], /not a note number/],
    [['status', '--wat'], /Unknown option --wat/],
    [['frobnicate'], /Unknown command "frobnicate"/],
  ])('refuses %j and does not touch the state', (argv, msg) => {
    const before = readFileSync(statePath(), 'utf8');
    const r = run(...(argv as string[]));
    expect(r.code).toBe(1);
    expect(r.err).toMatch(msg as RegExp);
    expect(readFileSync(statePath(), 'utf8')).toBe(before);
  });
  it('recovers from a state.json that is not valid', () => {
    writeFileSync(statePath(), '{not json');
    expect(run('status').out).toContain('#1 [new]');
    run('mark', '2', 'reviewed', '--summary', 'p');
    expect(state().notes['1'].status).toBe('new');
  });
  it('leaves no half-written file behind', () => {
    run('mark', '1', 'reviewed', '--summary', 'p');
    expect(existsSync(`${statePath()}.tmp`)).toBe(false);
  });
});

describe('help', () => {
  it('prints the usage and exits 1 when no command is given, 0 when asked', () => {
    expect(run().code).toBe(1);
    const r = run('help');
    expect(r.code).toBe(0);
    expect(r.out).toContain('pick-notes status');
    expect(r.out).toContain('pick-notes mark <id> <status>');
  });
});
