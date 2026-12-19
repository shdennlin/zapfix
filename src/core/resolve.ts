import type { SourceRef } from '../types.js';
import { resolveReact } from './resolvers/react.js';
import { resolveSvelte } from './resolvers/svelte.js';
import { resolveVue } from './resolvers/vue.js';

const RESOLVERS = [resolveSvelte, resolveReact, resolveVue];

/** The first framework that knows this element, else "none" (the page-level target still helps). */
export function resolveSource(el: Element): SourceRef {
  for (const resolve of RESOLVERS) {
    const found = resolve(el);
    if (found) return found;
  }
  return { framework: 'none', chain: [] };
}

/** "src/Foo.svelte:12" for a label or a prompt; null when the framework gave no file. */
export function sourceLabel(s: SourceRef): string | null {
  if (!s.file) return s.component ?? null;
  return s.line ? `${s.file}:${s.line}${s.column ? `:${s.column}` : ''}` : s.file;
}
