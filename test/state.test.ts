import { describe, expect, it } from 'vitest';
import { StateError, counts, isState, mark, newState, nextNoteId, stateFor } from '../src/state/state.js';
import type { Batch, Note } from '../src/types.js';

const note = (id: number): Note => ({
  id, text: `n${id}`, source: { framework: 'none', chain: [] },
  target: { selector: 'x', testid: null, tag: 'div', classes: [], text: '', rect: { x: 0, y: 0, width: 1, height: 1 } },
});
const batch = (n = 3, createdAt = 'T1'): Batch => ({ createdAt, url: 'u', viewport: { width: 1, height: 1 }, theme: null, notes: Array.from({ length: n }, (_, i) => note(i + 1)) });
const NOW = new Date('2026-12-20T00:00:00Z');
const run = (s: ReturnType<typeof newState>, id: number, status: string, o = {}) => mark(s, id, status, o, NOW);

describe('newState / stateFor', () => {
  it('starts every note as new and ties the state to the batch', () => {
    const s = newState(batch(2), NOW);
    expect(s.batch).toBe('T1');
    expect(Object.values(s.notes).map((n) => n.status)).toEqual(['new', 'new']);
    expect(isState(s)).toBe(true);
  });
  it('keeps the saved progress for the same batch and starts again for another', () => {
    const progressed = run(newState(batch(), NOW), 1, 'reviewed', { summary: 'plan' });
    expect(stateFor(batch(), progressed, NOW)).toBe(progressed);
    expect(stateFor(batch(3, 'T2'), progressed, NOW).notes['1'].status).toBe('new');
  });
  it('starts again when the saved state misses a note, or is not a state at all', () => {
    const small = newState(batch(1), NOW);
    expect(Object.keys(stateFor(batch(3), small, NOW).notes)).toHaveLength(3);
    expect(Object.keys(stateFor(batch(2), { nonsense: true }, NOW).notes)).toHaveLength(2);
    expect(isState(null)).toBe(false);
    expect(isState({ version: 2, batch: 'x', notes: {} })).toBe(false);
  });
});

describe('mark', () => {
  it('walks new → reviewed → fixed → verified, keeping the summary and the evidence', () => {
    let s = newState(batch(), NOW);
    s = run(s, 1, 'reviewed', { summary: 'shrink the h2' });
    s = run(s, 1, 'fixed', { summary: 'text-h2 → text-h3' });
    s = run(s, 1, 'verified', { evidence: ['gate: eslint ok', 'h2 height 24px'] });
    expect(s.notes['1']).toMatchObject({ status: 'verified', summary: 'text-h2 → text-h3', evidence: ['gate: eslint ok', 'h2 height 24px'] });
    expect(s.notes['2'].status).toBe('new');
  });
  it('does not change the state it was given', () => {
    const s = newState(batch(), NOW);
    run(s, 1, 'reviewed', { summary: 'p' });
    expect(s.notes['1'].status).toBe('new');
  });
  it.each([
    ['an unknown note', 9, 'reviewed', { summary: 'p' }, /No note #9/],
    ['an unknown status', 1, 'done', { summary: 'p' }, /Unknown status "done"/],
    ['going back to new', 1, 'new', {}, /back to "new"/],
    ['verifying a note that was never fixed', 1, 'verified', { evidence: ['e'] }, /cannot go to "verified"/],
    ['reviewing without a plan', 1, 'reviewed', {}, /needs --summary: the plan/],
    ['failing without a reason', 1, 'failed', {}, /why it did not work/],
  ])('refuses %s', (_n, id, status, opts, msg) => {
    expect(() => run(newState(batch(), NOW), id as number, status as string, opts)).toThrow(msg as RegExp);
    expect(() => run(newState(batch(), NOW), id as number, status as string, opts)).toThrow(StateError);
  });
  it('refuses "verified" straight from reviewed: it must be fixed first', () => {
    const s = run(newState(batch(), NOW), 1, 'reviewed', { summary: 'p' });
    expect(() => run(s, 1, 'verified', { evidence: ['e'] })).toThrow(/cannot go to "verified" from there \(fix it first\)/);
  });
  it('refuses "verified" without evidence, and accepts evidence given earlier', () => {
    let s = newState(batch(), NOW);
    s = run(s, 1, 'fixed', { summary: 'changed' });
    expect(() => run(s, 1, 'verified')).toThrow(/needs evidence/);
    expect(run(s, 1, 'verified', { evidence: ['gate ok'] }).notes['1'].status).toBe('verified');
  });
  it('lets a verified note fail later, and a failed one be fixed again', () => {
    let s = newState(batch(), NOW);
    s = run(s, 1, 'fixed', { summary: 'a' });
    s = run(s, 1, 'verified', { evidence: ['e'] });
    s = run(s, 1, 'failed', { summary: 'the owner says it is not right' });
    expect(s.notes['1'].status).toBe('failed');
    expect(run(s, 1, 'fixed', { summary: 'again' }).notes['1'].status).toBe('fixed');
  });
});

describe('counts and nextNoteId', () => {
  const b = batch(4);
  const state = () => {
    let s = newState(b, NOW);
    s = run(s, 2, 'reviewed', { summary: 'p' });
    s = run(s, 3, 'fixed', { summary: 'c' });
    s = run(s, 4, 'failed', { summary: 'no' });
    return s;
  };
  it('counts by status', () => {
    expect(counts(state())).toEqual({ new: 1, reviewed: 1, fixed: 1, verified: 0, failed: 1 });
  });
  it('gives the new notes first, in batch order, then what still needs fixing or verifying', () => {
    expect(nextNoteId(b, state())).toBe(1);
    expect(nextNoteId(b, state(), 'review')).toBe(1);
    expect(nextNoteId(b, state(), 'fix')).toBe(2);
    const s = run(state(), 1, 'reviewed', { summary: 'p' });
    // No note is new any more, so the first one to fix, in batch order, is #1 (reviewed).
    expect(nextNoteId(b, s)).toBe(1);
    expect(nextNoteId(b, s, 'review')).toBeNull();
  });
  it('still gives a note that is fixed but not verified, so it is not forgotten', () => {
    const b2 = batch(2);
    let s = newState(b2, NOW);
    s = run(s, 1, 'fixed', { summary: 'c' });
    s = run(s, 2, 'fixed', { summary: 'c' });
    s = run(s, 2, 'verified', { evidence: ['e'] });
    expect(nextNoteId(b2, s)).toBe(1);
    expect(nextNoteId(b2, s, 'fix')).toBe(1);
  });
  it('gives null when nothing is left', () => {
    let s = newState(batch(1), NOW);
    s = run(s, 1, 'fixed', { summary: 'c' });
    s = run(s, 1, 'verified', { evidence: ['e'] });
    expect(nextNoteId(batch(1), s)).toBeNull();
  });
});
