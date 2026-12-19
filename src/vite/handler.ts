import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { Batch } from '../types.js';
import { agentPrompt, toMarkdown } from '../core/format.js';
import { newState } from '../state/state.js';

export const MAX_BODY_BYTES = 256 * 1024;
export const MAX_NOTES = 100;

export class BadBatch extends Error {}

/** Accepts only what the client sends; anything else is a 400, never a write. */
export function parseBatch(raw: unknown): Batch {
  const b = raw as Partial<Batch> | null;
  if (!b || typeof b !== 'object' || !Array.isArray(b.notes)) throw new BadBatch('notes must be an array');
  if (b.notes.length === 0) throw new BadBatch('no notes');
  if (b.notes.length > MAX_NOTES) throw new BadBatch('too many notes');
  for (const n of b.notes) {
    if (!n || typeof n.id !== 'number' || typeof n.text !== 'string' || !n.source || !n.target) {
      throw new BadBatch('malformed note');
    }
  }
  if (typeof b.url !== 'string') throw new BadBatch('url must be a string');
  return b as Batch;
}

/** Only a request that names this machine is served: a page on another host must not write files. */
export function isLocalHost(hostHeader: string | undefined): boolean {
  if (!hostHeader) return false;
  const host = hostHeader.replace(/:\d+$/, '').toLowerCase();
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host.endsWith('.localhost');
}

/** Writes `<dir>/inbox.json` (latest), `<dir>/inbox.md` (same, readable), a fresh `<dir>/state.json` and a dated copy under `history/`. */
export function writeBatch(root: string, dir: string, batch: Batch, now = new Date()) {
  const out = join(root, dir);
  mkdirSync(join(out, 'history'), { recursive: true });
  const ignore = join(out, '.gitignore');
  if (!existsSync(ignore)) writeFileSync(ignore, '*\n');
  const json = JSON.stringify(batch, null, 2);
  writeFileSync(join(out, 'inbox.json'), json);
  writeFileSync(join(out, 'inbox.md'), toMarkdown(batch));
  // Progress starts again with every send: the notes of the new batch are all "new".
  writeFileSync(join(out, 'state.json'), JSON.stringify(newState(batch, now), null, 2));
  const stamp = now.toISOString().replace(/[:.]/g, '-');
  writeFileSync(join(out, 'history', `${stamp}.json`), json);
  const path = relative(root, join(out, 'inbox.md')) || 'inbox.md';
  return { path, count: batch.notes.length, prompt: agentPrompt(path, batch.notes.length) };
}
