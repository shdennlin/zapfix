import type { Batch } from '../types.js';

export const STATUSES = ['new', 'reviewed', 'fixed', 'verified', 'failed'] as const;
export type Status = (typeof STATUSES)[number];

export interface NoteState {
  status: Status;
  /** The plan (reviewed), what changed (fixed) or why it did not work (failed). */
  summary?: string;
  /** What shows it is done: a check that passed, a measurement. Required for "verified". */
  evidence?: string[];
  updatedAt: string;
}

/** Progress on the latest batch. The batch itself (inbox.json) is never changed. */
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

// Where a note may come from. "new" can never be set again; "verified" only follows "fixed".
const FROM: Record<Status, readonly Status[]> = {
  new: [],
  reviewed: ['new', 'reviewed', 'failed'],
  fixed: ['new', 'reviewed', 'failed', 'fixed'],
  verified: ['fixed'],
  failed: ['new', 'reviewed', 'fixed', 'verified', 'failed'],
};

export interface MarkOptions {
  summary?: string;
  evidence?: string[];
}

export function mark(state: State, id: number, status: string, opts: MarkOptions = {}, now = new Date()): State {
  const current = state.notes[String(id)];
  if (!current) throw new StateError(`No note #${id} in this batch.`);
  if (!isStatus(status)) throw new StateError(`Unknown status "${status}". Use one of: ${STATUSES.filter((s) => s !== 'new').join(', ')}.`);
  if (status === 'new') throw new StateError('A note cannot be set back to "new".');
  if (!FROM[status].includes(current.status)) {
    throw new StateError(`#${id} is "${current.status}": it cannot go to "${status}" from there${status === 'verified' ? ' (fix it first)' : ''}.`);
  }
  const summary = opts.summary?.trim();
  const evidence = (opts.evidence ?? []).map((e) => e.trim()).filter(Boolean);
  if (status === 'verified' && evidence.length === 0 && !(current.evidence?.length)) {
    throw new StateError('"verified" needs evidence: pass --evidence with the check that passed.');
  }
  if ((status === 'reviewed' || status === 'fixed' || status === 'failed') && !summary) {
    throw new StateError(`"${status}" needs --summary: ${status === 'reviewed' ? 'the plan' : status === 'fixed' ? 'what changed' : 'why it did not work'}.`);
  }
  const at = now.toISOString();
  const next: NoteState = {
    status,
    summary: summary || current.summary,
    evidence: evidence.length ? evidence : current.evidence,
    updatedAt: at,
  };
  return { ...state, updatedAt: at, notes: { ...state.notes, [String(id)]: next } };
}

export type Counts = Record<Status, number>;

export function counts(state: State): Counts {
  const c: Counts = { new: 0, reviewed: 0, fixed: 0, verified: 0, failed: 0 };
  for (const n of Object.values(state.notes)) c[n.status]++;
  return c;
}

/**
 * The note to work on next, in batch order: one still "new" (to review), else one that is reviewed,
 * failed or fixed-but-not-verified (to fix or verify). Null when every note is verified.
 */
export function nextNoteId(batch: Batch, state: State, stage?: 'review' | 'fix'): number | null {
  const pick = (statuses: readonly Status[]) => batch.notes.find((n) => statuses.includes(state.notes[String(n.id)]?.status))?.id ?? null;
  if (stage === 'review') return pick(['new']);
  if (stage === 'fix') return pick(['reviewed', 'failed', 'fixed']);
  return pick(['new']) ?? pick(['reviewed', 'failed', 'fixed']);
}
