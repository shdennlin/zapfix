import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { toMarkdown } from '../core/format.js';
import type { Batch } from '../types.js';
import { StateError, newState, stateFor, type State } from './state.js';

/**
 * The files, under `<dir>/batches/<id>/`: notes.json and notes.md (never changed once written) and state.json
 * (only the CLI changes it). A batch only keeps sends apart: people and the CLI name a note by its number,
 * which is never used twice in a project.
 */
export interface Stored {
  id: number;
  batch: Batch;
  state: State;
}

const batchDir = (dir: string, id: number) => join(dir, 'batches', String(id));

function batchIds(dir: string): number[] {
  const all = join(dir, 'batches');
  if (!existsSync(all)) return [];
  return readdirSync(all).filter((n) => /^\d+$/.test(n)).map(Number).sort((a, b) => a - b);
}

function readBatch(dir: string, id: number): Batch | null {
  const path = join(batchDir(dir, id), 'notes.json');
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as Batch;
  } catch {
    throw new StateError(`${path} is not valid JSON. Repair it, or remove its folder.`);
  }
}

/** Every batch, oldest first. Reads only. */
export function readAll(dir: string, now?: Date): Stored[] {
  return batchIds(dir).flatMap((id) => {
    const batch = readBatch(dir, id);
    if (!batch) return [];
    let saved: unknown = null;
    try {
      saved = JSON.parse(readFileSync(join(batchDir(dir, id), 'state.json'), 'utf8'));
    } catch {
      /* missing or damaged: every note starts as new */
    }
    return [{ id, batch, state: stateFor(batch, saved, now) }];
  });
}

export function saveState(dir: string, id: number, state: State) {
  const path = join(batchDir(dir, id), 'state.json');
  writeFileSync(`${path}.tmp`, JSON.stringify(state, null, 2));
  renameSync(`${path}.tmp`, path); // a reader never sees half a file
}

/** Adds a batch, and gives its notes the next free numbers. */
export function addBatch(dir: string, sent: Batch, now = new Date()): { id: number; batch: Batch } {
  mkdirSync(join(dir, 'batches'), { recursive: true });
  for (;;) {
    const ids = batchIds(dir);
    const id = (ids.at(-1) ?? 0) + 1;
    const last = Math.max(0, ...ids.flatMap((b) => readBatch(dir, b)?.notes.map((n) => n.id) ?? []));
    const batch: Batch = { ...sent, notes: sent.notes.map((n, i) => ({ ...n, id: last + 1 + i })) };
    // Written aside and then renamed: the batch appears at once and whole.
    const tmp = mkdtempSync(join(dir, 'batches', '.tmp-'));
    try {
      writeFileSync(join(tmp, 'notes.json'), JSON.stringify(batch, null, 2));
      writeFileSync(join(tmp, 'notes.md'), toMarkdown(batch));
      writeFileSync(join(tmp, 'state.json'), JSON.stringify(newState(batch, now), null, 2));
      renameSync(tmp, batchDir(dir, id));
      return { id, batch };
    } catch (e) {
      rmSync(tmp, { recursive: true, force: true });
      // Another dev server of this project took the number in the meantime: count again.
      if (!['ENOTEMPTY', 'EEXIST'].includes((e as NodeJS.ErrnoException).code ?? '')) throw e;
    }
  }
}
