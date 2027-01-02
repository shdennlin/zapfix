import { boxLines } from '../core/box.js';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { sourceLabel } from '../core/resolve.js';
import { StateError, counts, isOpen, isStatus, mark, pickNext, type MarkOptions, type State, type Status } from '../state/state.js';
import { readAll, saveState, type Stored } from '../state/store.js';
import type { Note } from '../types.js';

export interface Io {
  cwd: string;
  out: (text: string) => void;
  err: (text: string) => void;
  now?: Date;
}

const HELP = `zapfix: follow the progress of the notes you sent from the page.

  zapfix status [--all] [--json]      the batches with work left, and the latest one (--all: every batch)
  zapfix next [--for review|fix] [--json]
                                          the note to work on next, oldest batch first (nothing left: "done")
  zapfix mark <id> <status> [--summary <text>] [--evidence <text>]...
                                          status: reviewed | fixed | verified | failed
  zapfix drop <id>... [--summary <text>]
                                          notes that are not wanted any more

A note has one number in the whole project, whatever batch it was sent in.

Options: --dir <folder>  where the notes are (default .zapfix), --json  machine-readable output.
Exit codes: 0 ok, 1 a problem (the reason is on stderr).`;

/** The commands the CLI answers; the /pick skill may only name these (see test/skill.test.ts). */
export const COMMANDS = ['status', 'next', 'mark', 'drop', 'help'] as const;

class UsageError extends Error {}

interface Args {
  command: string | undefined;
  positional: string[];
  flags: { dir: string; json: boolean; all: boolean; summary?: string; evidence: string[]; for?: string };
}

function parse(argv: string[]): Args {
  const flags: Args['flags'] = { dir: '.zapfix', json: false, all: false, evidence: [] };
  const positional: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const value = () => {
      const v = argv[++i];
      if (v === undefined) throw new UsageError(`${a} needs a value.`);
      return v;
    };
    if (a === '--json') flags.json = true;
    else if (a === '--all') flags.all = true;
    else if (a === '--dir') flags.dir = value();
    else if (a === '--summary') flags.summary = value();
    else if (a === '--evidence') flags.evidence.push(value());
    else if (a === '--for') flags.for = value();
    else if (a.startsWith('--')) throw new UsageError(`Unknown option ${a}.`);
    else positional.push(a);
  }
  return { command: positional.shift(), positional, flags };
}

function load(io: Io, dir: string): Stored[] {
  const all = readAll(join(io.cwd, dir), io.now);
  if (all.length > 0) return all;
  const old = existsSync(join(io.cwd, dir, 'inbox.json')) ? ` (${dir}/inbox.json is from an older version and is not read.)` : '';
  throw new StateError(`No notes yet in ${dir}/: send a batch from the page first (Alt+Enter).${old}`);
}

/** Notes are named by their number alone: it is unique in the project, so it also tells the batch. */
function change(io: Io, dir: string, ids: number[], status: Status, opts: MarkOptions) {
  const all = load(io, dir);
  const changed = new Set<Stored>();
  for (const id of ids) {
    const s = all.find((b) => b.batch.notes.some((n) => n.id === id));
    if (!s) throw new StateError(`No note #${id}.`);
    s.state = mark(s.state, id, status, opts, io.now);
    changed.add(s);
  }
  // Saved only now: when one of the notes is refused, none is changed.
  for (const s of changed) saveState(join(io.cwd, dir), s.id, s.state);
}

function noteNumber(arg: string): number {
  if (!/^\d+$/.test(arg)) throw new UsageError(`"${arg}" is not a note number.`);
  return Number(arg);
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
      const all = load(io, flags.dir);
      const shown = flags.all ? all : all.filter((b, i) => isOpen(b.state) || i === all.length - 1);
      const batches = shown.map(({ id, batch, state }) => ({
        id, open: isOpen(state), sentAt: batch.createdAt, url: batch.url, counts: counts(state),
        notes: batch.notes.map((n) => describeNote(n, state.notes[String(n.id)])),
      }));
      if (flags.json) {
        io.out(JSON.stringify({ batches }, null, 2));
        return 0;
      }
      for (const b of batches) {
        const c = b.counts;
        io.out(`Batch ${b.id} · sent ${b.sentAt} · ${b.url} · ${b.notes.length} note${b.notes.length === 1 ? '' : 's'}`);
        io.out(`verified ${c.verified} · fixed ${c.fixed} · reviewed ${c.reviewed} · failed ${c.failed} · new ${c.new} · dropped ${c.dropped}`);
        for (const r of b.notes) {
          io.out(`#${r.id} [${r.status}] ${r.text} (${r.source})`);
          if (r.summary) io.out(`    ${r.summary}`);
          for (const e of r.evidence) io.out(`    evidence: ${e}`);
        }
      }
      return 0;
    }
    if (command === 'next') {
      if (flags.for && flags.for !== 'review' && flags.for !== 'fix') throw new UsageError('--for is "review" or "fix".');
      const rows = load(io, flags.dir).flatMap(({ batch, state }) =>
        batch.notes.map((note) => ({ note, url: batch.url, ...describeNote(note, state.notes[String(note.id)]) })),
      );
      const id = pickNext(rows, flags.for as 'review' | 'fix' | undefined);
      const found = rows.find((r) => r.id === id);
      if (!found) {
        io.out(flags.json ? JSON.stringify({ done: true }) : 'done: nothing left to work on.');
        return 0;
      }
      const { note, ...row } = found;
      if (flags.json) io.out(JSON.stringify({ done: false, ...row, source_detail: note.source, target: note.target }, null, 2));
      else {
        io.out(`#${row.id} [${row.status}] ${row.text}`);
        io.out(`  source: ${row.source}${note.source.chain.length > 1 ? ` (inside ${note.source.chain.slice(0, 4).join(' › ')})` : ''}`);
        io.out(`  element: ${note.target.selector} <${note.target.tag}> ${note.target.rect.width}×${note.target.rect.height}`);
        if (note.target.box) for (const line of boxLines(note.target.box)) io.out(`  spacing: ${line}`);
        if (row.summary) io.out(`  last note: ${row.summary}`);
      }
      return 0;
    }
    if (command === 'mark') {
      const [idArg, status] = positional;
      if (!idArg || !status) throw new UsageError('Usage: zapfix mark <id> <status> [--summary <text>] [--evidence <text>]...');
      const id = noteNumber(idArg);
      if (!isStatus(status)) throw new StateError(`Unknown status "${status}". Use one of: reviewed, fixed, verified, failed.`);
      if (status === 'dropped') throw new UsageError(`Use: zapfix drop ${id}`);
      change(io, flags.dir, [id], status, { summary: flags.summary, evidence: flags.evidence });
      io.out(flags.json ? JSON.stringify({ id, status }) : `#${id} → ${status}`);
      return 0;
    }
    if (command === 'drop') {
      if (positional.length === 0) throw new UsageError('Usage: zapfix drop <id>... [--summary <text>]');
      const ids = positional.map(noteNumber);
      change(io, flags.dir, ids, 'dropped', { summary: flags.summary });
      io.out(flags.json ? JSON.stringify({ ids, status: 'dropped' }) : ids.map((id) => `#${id} → dropped`).join('\n'));
      return 0;
    }
    throw new UsageError(`Unknown command "${command}". Try: zapfix help`);
  } catch (e) {
    if (e instanceof StateError || e instanceof UsageError) {
      io.err(e.message);
      return 1;
    }
    throw e;
  }
}
