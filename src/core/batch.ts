import type { Batch, Note, SourceRef, Target } from '../types.js';

/** The notes collected so far. Pure state: no DOM, so it is easy to test. */
export function createCollector(saved?: { notes: readonly Note[]; next: number }) {
  let notes: Note[] = [...(saved?.notes ?? [])];
  let next = saved?.next ?? 1;
  const unsent = () => notes.filter((n) => n.sentAs === undefined);
  return {
    add(text: string, source: SourceRef, target: Target, page?: string): Note {
      const note: Note = { id: next++, text: text.trim(), source, target, ...(page === undefined ? {} : { page }) };
      notes = [...notes, note];
      return note;
    },
    update(id: number, text: string) {
      const trimmed = text.trim();
      // A sent note whose text changed is something new to send.
      notes = notes.map((n) => (n.id === id && n.text !== trimmed ? { ...n, text: trimmed, sentAs: undefined } : n));
    },
    /** `ids` were sent, and are `numbers` from now on. */
    markSent(ids: readonly number[], numbers: readonly number[]) {
      notes = notes.map((n) => (ids.includes(n.id) ? { ...n, sentAs: numbers[ids.indexOf(n.id)] } : n));
    },
    /** The element was found again: its facts may have moved. A known file is not given up for an unknown one. */
    retarget(id: number, source: SourceRef, target: Target) {
      notes = notes.map((n) => (n.id === id ? { ...n, source: source.file || !n.source.file ? source : n.source, target } : n));
    },
    remove(id: number) {
      notes = notes.filter((n) => n.id !== id);
    },
    clear() {
      notes = [];
      next = 1;
    },
    list: (): readonly Note[] => notes,
    snapshot: () => ({ notes: [...notes], next }),
    count: () => notes.length,
    unsent: () => unsent().length,
    toBatch(meta: Omit<Batch, 'notes' | 'createdAt'> & { createdAt?: string }): Batch {
      return { createdAt: meta.createdAt ?? new Date().toISOString(), url: meta.url, viewport: meta.viewport, theme: meta.theme, notes: unsent().map(({ sentAs: _, ...n }) => n) };
    },
  };
}
