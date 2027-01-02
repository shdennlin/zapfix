import type { Batch } from '../types.js';
import { boxLines } from './box.js';
import { sourceLabel } from './resolve.js';

const pathOf = (url: string): string | null => {
  try {
    return new URL(url).pathname;
  } catch {
    return null;
  }
};

/** The batch as markdown, for a person or an AI to read. */
export function toMarkdown(batch: Batch): string {
  const lines = [
    `# Page notes (${batch.notes.length})`,
    '',
    `Page: ${batch.url} · viewport ${batch.viewport.width}×${batch.viewport.height}${batch.theme ? ` · ${batch.theme} theme` : ''}`,
    '',
  ];
  const sentFrom = pathOf(batch.url);
  batch.notes.forEach((n) => {
    const where = sourceLabel(n.source);
    lines.push(`## ${n.id}. ${n.text}`, '');
    if (n.page && n.page !== sentFrom) lines.push(`- Page: ${n.page}`);
    if (where) lines.push(`- Source: \`${where}\`${n.source.framework !== 'none' ? ` (${n.source.framework})` : ''}`);
    if (n.source.chain.length > 1) lines.push(`- Inside: ${n.source.chain.slice(0, 5).join(' › ')}`);
    lines.push(`- Element: \`${n.target.selector}\` <${n.target.tag}>${n.target.classes.length ? ` .${n.target.classes.join('.')}` : ''}`);
    if (n.target.text) lines.push(`- Text: ${JSON.stringify(n.target.text)}`);
    lines.push(`- Box: ${n.target.rect.width}×${n.target.rect.height} at ${n.target.rect.x},${n.target.rect.y}`);
    if (n.target.box) for (const line of boxLines(n.target.box)) lines.push(`- Spacing: ${line}`);
    lines.push('');
  });
  return lines.join('\n');
}

/** The sentence a person pastes into the AI chat. */
export function agentPrompt(path: string, count: number): string {
  return `Please read ${path} (${count} note${count === 1 ? '' : 's'} on elements of my dev page) and make the changes, one by one. Ask me before guessing.`;
}
