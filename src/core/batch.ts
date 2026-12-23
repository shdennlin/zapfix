import type { Batch, Note, SourceRef, Target } from '../types.js';

/** The notes collected so far. Pure state: no DOM, so it is easy to test. */
export function createCollector(saved?: { notes: readonly Note[]; next: number }) {
  let notes: Note[] = [...(saved?.notes ?? [])];
  let next = saved?.next ?? 1;
  return {
    add(text: string, source: SourceRef, target: Target, page?: string): Note {
      const note: Note = { id: next++, text: text.trim(), source, target, ...(page === undefined ? {} : { page }) };
      notes = [...notes, note];
      return note;
    },
    update(id: number, text: string) {
      notes = notes.map((n) => (n.id === id ? { ...n, text: text.trim() } : n));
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
    toBatch(meta: Omit<Batch, 'notes' | 'createdAt'> & { createdAt?: string }): Batch {
      return { createdAt: meta.createdAt ?? new Date().toISOString(), url: meta.url, viewport: meta.viewport, theme: meta.theme, notes: [...notes] };
    },
  };
}
