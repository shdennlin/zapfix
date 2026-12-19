import type { Batch, Note, SourceRef, Target } from '../types.js';

/** The notes collected so far. Pure state: no DOM, so it is easy to test. */
export function createCollector() {
  let notes: Note[] = [];
  let next = 1;
  return {
    add(text: string, source: SourceRef, target: Target): Note {
      const note: Note = { id: next++, text: text.trim(), source, target };
      notes = [...notes, note];
      return note;
    },
    update(id: number, text: string) {
      notes = notes.map((n) => (n.id === id ? { ...n, text: text.trim() } : n));
    },
    remove(id: number) {
      notes = notes.filter((n) => n.id !== id);
    },
    clear() {
      notes = [];
      next = 1;
    },
    list: (): readonly Note[] => notes,
    count: () => notes.length,
    toBatch(meta: Omit<Batch, 'notes' | 'createdAt'> & { createdAt?: string }): Batch {
      return { createdAt: meta.createdAt ?? new Date().toISOString(), url: meta.url, viewport: meta.viewport, theme: meta.theme, notes: [...notes] };
    },
  };
}
