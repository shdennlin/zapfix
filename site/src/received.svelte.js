import { agentPrompt, toMarkdown } from '../../src/core/format.ts';

/** What was sent last, as the AI would read it. */
export const received = $state({ batch: 0, markdown: '' });

let next = 1;

/** Does what the dev server does with a batch, but keeps it on the page. */
export async function receive(batch) {
  const notes = batch.notes.map((note) => ({ ...note, id: next++ }));
  received.batch += 1;
  received.markdown = toMarkdown({ ...batch, notes });
  const file = `.zapfix/batches/${received.batch}/notes.md`;
  return {
    path: 'see “What your AI gets”',
    count: notes.length,
    ids: notes.map((n) => n.id),
    // There is no such file here, so what is copied has the notes in it.
    prompt: `${agentPrompt(file, notes.length)}\n\n${received.markdown}`,
  };
}
