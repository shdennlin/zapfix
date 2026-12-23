import type { Note, SourceRef, Target } from '../types.js';

/** The note box as it was: a new note (`id: null`) or an edit of one that exists. */
export interface OpenNote {
  id: number | null;
  text: string;
  source: SourceRef;
  target: Target;
  page?: string;
}

/** What is not sent yet, as it is kept for the next page load. */
export interface Draft {
  version: 1;
  notes: Note[];
  /** The number the next note gets. */
  next: number;
  open: OpenNote | null;
}

const isObject = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object';

function isPlaced(x: unknown): x is { text: string; source: SourceRef; target: Target } {
  if (!isObject(x) || typeof x.text !== 'string' || !isObject(x.source) || !isObject(x.target)) return false;
  const t = x.target;
  return (
    Array.isArray(x.source.chain) && Array.isArray(t.classes) && isObject(t.rect) &&
    typeof t.selector === 'string' && typeof t.tag === 'string' && typeof t.text === 'string'
  );
}

/** The saved draft, or null when there is none or it is not one of ours. */
export function parseDraft(raw: string | null): Draft | null {
  let d: unknown;
  try {
    d = JSON.parse(raw ?? 'null');
  } catch {
    return null;
  }
  if (!isObject(d) || d.version !== 1 || typeof d.next !== 'number' || !Array.isArray(d.notes)) return null;
  if (!d.notes.every((n) => isPlaced(n) && typeof (n as Partial<Note>).id === 'number')) return null;
  const o = d.open;
  const open = isPlaced(o) && ((o as OpenNote).id === null || typeof (o as OpenNote).id === 'number') ? (o as OpenNote) : null;
  return { version: 1, notes: d.notes as Note[], next: d.next, open };
}

export const textOf = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);

/**
 * The element a note was written on, in a page that was rendered again. Null when it is not there or when
 * it is not clear which one it is: a pin on the wrong element is worse than no pin.
 */
export function locate(target: Target, doc: Document): Element | null {
  let found: Element[];
  try {
    found = [...doc.querySelectorAll(target.selector)].filter((el) => el.tagName.toLowerCase() === target.tag);
  } catch {
    return null;
  }
  const same = found.filter((el) => textOf(el) === target.text);
  if (same.length > 0) return same.length === 1 ? same[0] : null;
  // The text changed. A position ("the second li") may now be the neighbour of an element that was removed.
  return found.length === 1 && !target.selector.includes(':nth-of-type(') ? found[0] : null;
}
