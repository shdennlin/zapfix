import type { Batch } from '../types.js';

export const STATUSES = ['new', 'reviewed', 'fixed', 'verified', 'failed', 'dropped'] as const;
export type Status = (typeof STATUSES)[number];

export interface NoteState {
  status: Status;
  /** The plan (reviewed), what changed (fixed) why it did not work (failed) or is not wanted (dropped). */
  summary?: string;
  /** What shows it is done: a check that passed, a measurement. Required for "verified". */
  evidence?: string[];
  updatedAt: string;
}

/** Progress on one batch. The batch itself (notes.json) is never changed. */
export interface State {
  version: 1;
  /** `createdAt` of the batch this progress belongs to. */
  batch: string;
  updatedAt: string;
  notes: Record<string, NoteState>;
}

export class StateError extends Error {}

export const isStatus = (v: string): v is Status => (STATUSES as readonly string[]).includes(v);

export function newState(batch: Batch, now = new Date()): State {
  const at = now.toISOString();
  const notes: State['notes'] = {};
  for (const n of batch.notes) notes[String(n.id)] = { status: 'new', updatedAt: at };
  return { version: 1, batch: batch.createdAt, updatedAt: at, notes };
}

export function isState(x: unknown): x is State {
  const s = x as Partial<State> | null;
  return !!s && s.version === 1 && typeof s.batch === 'string' && !!s.notes && typeof s.notes === 'object';
}

/** The progress that belongs to this batch: the saved one if it is for the same batch, else a fresh one. */
export function stateFor(batch: Batch, saved: unknown, now = new Date()): State {
  if (isState(saved) && saved.batch === batch.createdAt && batch.notes.every((n) => saved.notes[String(n.id)])) {
    return saved;
  }
  return newState(batch, now);
}

// Where a note may come from. "new" can never be set again; "verified" only follows "fixed"; a dropped
// note is only taken up again by a review.
const FROM: Record<Status, readonly Status[]> = {
  new: [],
  reviewed: ['new', 'reviewed', 'failed', 'dropped'],
  fixed: ['new', 'reviewed', 'failed', 'fixed'],
  verified: ['fixed'],
  failed: ['new', 'reviewed', 'fixed', 'verified', 'failed'],
  dropped: ['new', 'reviewed', 'fixed', 'failed', 'dropped'],
};

/** A refusal also says which step comes first: an agent reads it and goes on from there. */
function firstStep(id: number, from: Status): string {
  if (from === 'verified') return `Not right after all? First: pick-notes mark ${id} failed --summary "<what is wrong>".`;
  if (from === 'dropped') return `Wanted again? First: pick-notes mark ${id} reviewed --summary "<the plan>".`;
  return `Fix it first: pick-notes mark ${id} fixed --summary "<what changed>".`;
}

export interface MarkOptions {
  summary?: string;
  evidence?: string[];
}

export function mark(state: State, id: number, status: string, opts: MarkOptions = {}, now = new Date()): State {
  const current = state.notes[String(id)];
  if (!current) throw new StateError(`No note #${id}.`);
  if (!isStatus(status)) throw new StateError(`Unknown status "${status}". Use one of: ${STATUSES.filter((s) => s !== 'new').join(', ')}.`);
  if (status === 'new') throw new StateError('A note cannot be set back to "new".');
  if (!FROM[status].includes(current.status)) {
    throw new StateError(`#${id} is "${current.status}": it cannot go to "${status}" from there. ${firstStep(id, current.status)}`);
  }
  const summary = opts.summary?.trim();
  const given = (opts.evidence ?? []).map((e) => e.trim()).filter(Boolean);
  // Evidence belongs to one change: a new fix, or a failure, does not inherit it.
  const kept = status === 'verified' || status === 'dropped' ? current.evidence : undefined;
  const evidence = given.length ? given : kept;
  if (status === 'verified' && !evidence?.length) {
    throw new StateError('"verified" needs evidence: pass --evidence with the check that passed.');
  }
  if ((status === 'reviewed' || status === 'fixed' || status === 'failed') && !summary) {
    throw new StateError(`"${status}" needs --summary: ${status === 'reviewed' ? 'the plan' : status === 'fixed' ? 'what changed' : 'why it did not work'}.`);
  }
  const at = now.toISOString();
  const next: NoteState = {
    status,
    summary: summary || current.summary,
    evidence,
    updatedAt: at,
  };
  return { ...state, updatedAt: at, notes: { ...state.notes, [String(id)]: next } };
}

export type Counts = Record<Status, number>;

export function counts(state: State): Counts {
  const c: Counts = { new: 0, reviewed: 0, fixed: 0, verified: 0, failed: 0, dropped: 0 };
  for (const n of Object.values(state.notes)) c[n.status]++;
  return c;
}

/** There is work left in the batch. */
export const isOpen = (state: State) => Object.values(state.notes).some((n) => n.status !== 'verified' && n.status !== 'dropped');

/**
 * The note to work on next, of all batches in the order they were sent: one still "new" (to review), else one
 * that is reviewed or fixed-but-not-verified, and only then a failed one, so that a note that keeps failing
 * holds up nothing. Of the failed ones, the one that was tried longest ago. Null when nothing is left.
 */
export function pickNext(rows: readonly { id: number; status: Status; updatedAt: string }[], stage?: 'review' | 'fix'): number | null {
  const fresh = rows.find((r) => r.status === 'new');
  if (stage === 'review') return fresh?.id ?? null;
  const failed = rows.filter((r) => r.status === 'failed').sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
  const toFix = rows.find((r) => r.status === 'reviewed' || r.status === 'fixed') ?? failed[0];
  return (stage === 'fix' ? toFix : (fresh ?? toFix))?.id ?? null;
}
