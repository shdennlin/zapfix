import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sourceLabel } from '../core/resolve.js';
import { StateError, counts, isStatus, mark, nextNoteId, stateFor, type State } from '../state/state.js';
import type { Batch, Note } from '../types.js';

export interface Io {
  cwd: string;
  out: (text: string) => void;
  err: (text: string) => void;
  now?: Date;
}

const HELP = `pick-notes: follow the progress of the notes you sent from the page.

  pick-notes status [--json]              the latest batch and the state of each note
  pick-notes next [--for review|fix] [--json]
                                          the note to work on next (nothing left: "done")
  pick-notes mark <id> <status> [--summary <text>] [--evidence <text>]...
                                          status: reviewed | fixed | verified | failed

Options: --dir <folder>  where the notes are (default .pick-notes), --json  machine-readable output.
Exit codes: 0 ok, 1 a problem (the reason is on stderr).`;

/** The commands the CLI answers; the /pick skill may only name these (see test/skill.test.ts). */
export const COMMANDS = ['status', 'next', 'mark', 'help'] as const;

class UsageError extends Error {}

interface Args {
  command: string | undefined;
  positional: string[];
  flags: { dir: string; json: boolean; summary?: string; evidence: string[]; for?: string };
}

function parse(argv: string[]): Args {
  const flags: Args['flags'] = { dir: '.pick-notes', json: false, evidence: [] };
  const positional: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const value = () => {
      const v = argv[++i];
      if (v === undefined) throw new UsageError(`${a} needs a value.`);
      return v;
    };
    if (a === '--json') flags.json = true;
    else if (a === '--dir') flags.dir = value();
    else if (a === '--summary') flags.summary = value();
    else if (a === '--evidence') flags.evidence.push(value());
    else if (a === '--for') flags.for = value();
    else if (a.startsWith('--')) throw new UsageError(`Unknown option ${a}.`);
    else positional.push(a);
  }
  return { command: positional.shift(), positional, flags };
}

function load(io: Io, dir: string): { batch: Batch; state: State; statePath: string } {
  const inbox = join(io.cwd, dir, 'inbox.json');
  if (!existsSync(inbox)) throw new StateError(`No notes yet in ${dir}/: send a batch from the page first (Alt+Enter).`);
  const batch = JSON.parse(readFileSync(inbox, 'utf8')) as Batch;
  const statePath = join(io.cwd, dir, 'state.json');
  let saved: unknown = null;
  if (existsSync(statePath)) {
    try {
      saved = JSON.parse(readFileSync(statePath, 'utf8'));
    } catch {
      saved = null;
    }
  }
  return { batch, state: stateFor(batch, saved, io.now), statePath };
}

function save(statePath: string, state: State) {
  const tmp = `${statePath}.tmp`;
  writeFileSync(tmp, JSON.stringify(state, null, 2));
  renameSync(tmp, statePath); // a reader never sees half a file
}

const where = (n: Note) => sourceLabel(n.source) ?? n.target.selector;

function describeNote(n: Note, s: State['notes'][string]) {
  return {
    id: n.id, status: s.status, text: n.text, source: where(n), selector: n.target.selector,
    summary: s.summary ?? null, evidence: s.evidence ?? [], updatedAt: s.updatedAt,
  };
}

export function main(argv: string[], io: Io): number {
  try {
    const { command, positional, flags } = parse(argv);
    if (!command || command === 'help' || command === '--help') {
      io.out(HELP);
      return command ? 0 : 1;
    }
    if (command === 'status') {
      const { batch, state, statePath } = load(io, flags.dir);
      save(statePath, state);
      const rows = batch.notes.map((n) => describeNote(n, state.notes[String(n.id)]));
      const c = counts(state);
      if (flags.json) io.out(JSON.stringify({ batch: batch.createdAt, url: batch.url, counts: c, notes: rows }, null, 2));
      else {
        io.out(`Batch ${batch.createdAt} · ${batch.url} · ${batch.notes.length} note${batch.notes.length === 1 ? '' : 's'}`);
        io.out(`verified ${c.verified} · fixed ${c.fixed} · reviewed ${c.reviewed} · failed ${c.failed} · new ${c.new}`);
        for (const r of rows) {
          io.out(`#${r.id} [${r.status}] ${r.text} (${r.source})`);
          if (r.summary) io.out(`    ${r.summary}`);
          for (const e of r.evidence) io.out(`    evidence: ${e}`);
        }
      }
      return 0;
    }
    if (command === 'next') {
      if (flags.for && flags.for !== 'review' && flags.for !== 'fix') throw new UsageError('--for is "review" or "fix".');
      const { batch, state, statePath } = load(io, flags.dir);
      save(statePath, state);
      const id = nextNoteId(batch, state, flags.for as 'review' | 'fix' | undefined);
      const note = batch.notes.find((n) => n.id === id);
      if (!note) {
        io.out(flags.json ? JSON.stringify({ done: true }) : 'done: nothing left to work on.');
        return 0;
      }
      const row = describeNote(note, state.notes[String(note.id)]);
      if (flags.json) io.out(JSON.stringify({ done: false, ...row, source_detail: note.source, target: note.target }, null, 2));
      else {
        io.out(`#${row.id} [${row.status}] ${row.text}`);
        io.out(`  source: ${row.source}${note.source.chain.length > 1 ? ` (inside ${note.source.chain.slice(0, 4).join(' › ')})` : ''}`);
        io.out(`  element: ${note.target.selector} <${note.target.tag}> ${note.target.rect.width}×${note.target.rect.height}`);
        if (row.summary) io.out(`  last note: ${row.summary}`);
      }
      return 0;
    }
    if (command === 'mark') {
      const [idArg, status] = positional;
      if (!idArg || !status) throw new UsageError('Usage: pick-notes mark <id> <status> [--summary <text>] [--evidence <text>]...');
      if (!/^\d+$/.test(idArg)) throw new UsageError(`"${idArg}" is not a note number.`);
      if (!isStatus(status)) throw new StateError(`Unknown status "${status}". Use one of: reviewed, fixed, verified, failed.`);
      const { state, statePath } = load(io, flags.dir);
      const next = mark(state, Number(idArg), status, { summary: flags.summary, evidence: flags.evidence }, io.now);
      save(statePath, next);
      io.out(flags.json ? JSON.stringify({ id: Number(idArg), status }) : `#${idArg} → ${status}`);
      return 0;
    }
    throw new UsageError(`Unknown command "${command}". Try: pick-notes help`);
  } catch (e) {
    if (e instanceof StateError || e instanceof UsageError) {
      io.err(e.message);
      return 1;
    }
    throw e;
  }
}
