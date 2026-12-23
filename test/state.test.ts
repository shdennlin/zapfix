import { describe, expect, it } from 'vitest';
import { StateError, counts, isOpen, isState, mark, newState, pickNext, stateFor, type Status } from '../src/state/state.js';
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
    expect(() => run(s, 1, 'verified', { evidence: ['e'] })).toThrow(/cannot go to "verified" from there\. Fix it first/);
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

describe('a verified note that is not right after all', () => {
  const verified = () => run(run(newState(batch(), NOW), 1, 'fixed', { summary: 'a' }), 1, 'verified', { evidence: ['18px'] });
  it.each(['fixed', 'reviewed', 'dropped'])('says what to do first when it is marked "%s"', (status) => {
    expect(() => run(verified(), 1, status, { summary: 's' })).toThrow(/#1 is "verified".*pick-notes mark 1 failed --summary/);
  });
  it.each(['fixed', 'failed', 'verified'])('says how to take up a dropped note when it is marked "%s"', (status) => {
    const s = run(newState(batch(), NOW), 1, 'dropped');
    expect(() => run(s, 1, status, { summary: 's', evidence: ['e'] })).toThrow(/#1 is "dropped".*pick-notes mark 1 reviewed --summary/);
  });
  it('says to fix it first when a note that was not fixed is marked "verified"', () => {
    expect(() => run(newState(batch(), NOW), 1, 'verified', { evidence: ['e'] })).toThrow(/pick-notes mark 1 fixed --summary/);
  });
  it('forgets the evidence of the change that was turned down', () => {
    const failed = run(verified(), 1, 'failed', { summary: 'still too big' });
    expect(failed.notes['1'].evidence).toBeUndefined();
    const again = run(failed, 1, 'fixed', { summary: '16px' });
    expect(() => run(again, 1, 'verified')).toThrow(/needs evidence/);
    expect(run(again, 1, 'verified', { evidence: ['16px'] }).notes['1'].evidence).toEqual(['16px']);
  });
  it('forgets earlier evidence when it is fixed once more, but keeps what is given with the fix', () => {
    const first = run(newState(batch(), NOW), 1, 'fixed', { summary: 'a', evidence: ['a ok'] });
    expect(run(first, 1, 'verified').notes['1'].evidence).toEqual(['a ok']);
    expect(run(first, 1, 'fixed', { summary: 'b' }).notes['1'].evidence).toBeUndefined();
  });
});

describe('dropped', () => {
  it('ends a note that is not verified, with or without a reason', () => {
    const s = newState(batch(), NOW);
    expect(run(s, 1, 'dropped').notes['1'].status).toBe('dropped');
    expect(run(s, 1, 'dropped', { summary: 'not needed' }).notes['1'].summary).toBe('not needed');
    const verified = run(run(s, 1, 'fixed', { summary: 'c' }), 1, 'verified', { evidence: ['e'] });
    expect(() => run(verified, 1, 'dropped')).toThrow(/cannot go to "dropped"/);
  });
  it('can be taken up again, by a review', () => {
    const s = run(newState(batch(), NOW), 1, 'dropped');
    expect(run(s, 1, 'reviewed', { summary: 'p' }).notes['1'].status).toBe('reviewed');
    expect(() => run(s, 1, 'fixed', { summary: 'c' })).toThrow(/cannot go to "fixed"/);
  });
});

describe('counts, isOpen and pickNext', () => {
  const row = (id: number, status: Status, updatedAt = 'T0') => ({ id, status, updatedAt });
  it('counts by status', () => {
    let s = newState(batch(4), NOW);
    s = run(s, 2, 'reviewed', { summary: 'p' });
    s = run(s, 3, 'dropped');
    s = run(s, 4, 'failed', { summary: 'no' });
    expect(counts(s)).toEqual({ new: 1, reviewed: 1, fixed: 0, verified: 0, failed: 1, dropped: 1 });
  });
  it('calls a batch open until every note is verified or dropped', () => {
    let s = newState(batch(2), NOW);
    s = run(s, 1, 'dropped');
    expect(isOpen(s)).toBe(true);
    s = run(s, 2, 'fixed', { summary: 'c' });
    expect(isOpen(s)).toBe(true);
    expect(isOpen(run(s, 2, 'verified', { evidence: ['e'] }))).toBe(false);
  });
  it('gives the new notes first, in order, then what needs fixing or verifying', () => {
    const rows = [row(1, 'reviewed'), row(2, 'new'), row(3, 'fixed')];
    expect(pickNext(rows)).toBe(2);
    expect(pickNext(rows, 'review')).toBe(2);
    expect(pickNext(rows, 'fix')).toBe(1);
    expect(pickNext(rows.slice(2), 'fix')).toBe(3);
    expect(pickNext(rows.slice(2), 'review')).toBeNull();
  });
  it('does not let a failed note hold up the ones after it', () => {
    expect(pickNext([row(1, 'failed'), row(2, 'reviewed')], 'fix')).toBe(2);
    expect(pickNext([row(1, 'failed'), row(2, 'fixed')], 'fix')).toBe(2);
    expect(pickNext([row(1, 'failed')], 'fix')).toBe(1);
  });
  it('gives the failed note that has waited longest, so the others get their turn', () => {
    expect(pickNext([row(1, 'failed', 'T2'), row(2, 'failed', 'T1')], 'fix')).toBe(2);
  });
  it('gives null when nothing is left', () => {
    expect(pickNext([row(1, 'verified'), row(2, 'dropped')])).toBeNull();
  });
});
