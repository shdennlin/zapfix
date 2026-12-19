import type { SourceRef } from '../../types.js';

type SvelteMeta = {
  loc?: { file?: string; line?: number; column?: number };
  parent?: StackEntry | null;
};
type StackEntry = { type?: string; file?: string; componentTag?: string; parent?: StackEntry | null };

const base = (file: string) => file.split('/').pop() ?? file;

/** Svelte (dev build) tags each element with `__svelte_meta.loc` and a parent stack. */
export function resolveSvelte(el: Element): SourceRef | null {
  const meta = (el as unknown as { __svelte_meta?: SvelteMeta }).__svelte_meta;
  if (!meta?.loc?.file) return null;
  const chain: string[] = [];
  for (let p = meta.parent, n = 0; p && n < 20; p = p.parent, n++) {
    if (p.type === 'component' && p.file) chain.push(p.componentTag || base(p.file));
  }
  const { file, line, column } = meta.loc;
  return { framework: 'svelte', file, line, column, component: base(file!), chain };
}
