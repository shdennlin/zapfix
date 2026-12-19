import type { SourceRef } from '../../types.js';

type Fiber = {
  type?: unknown;
  return?: Fiber | null;
  _debugSource?: { fileName?: string; lineNumber?: number; columnNumber?: number };
};

const nameOf = (type: unknown): string | null => {
  if (typeof type === 'function') {
    const t = type as { displayName?: string; name?: string };
    return t.displayName || t.name || null;
  }
  if (type && typeof type === 'object') {
    // memo / forwardRef wrappers
    const t = type as { displayName?: string; render?: unknown; type?: unknown };
    return t.displayName || nameOf(t.render) || nameOf(t.type);
  }
  return null;
};

/**
 * React (dev build): the element carries a `__reactFiber$…` key. React 18 and older give the
 * file and line in `_debugSource`; React 19 removed it, so there only the component names remain.
 */
export function resolveReact(el: Element): SourceRef | null {
  const key = Object.keys(el).find((k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$'));
  if (!key) return null;
  const fiber = (el as unknown as Record<string, Fiber>)[key];
  const chain: string[] = [];
  let source: Fiber['_debugSource'];
  for (let f: Fiber | null | undefined = fiber, n = 0; f && n < 200; f = f.return, n++) {
    source ??= f._debugSource;
    const name = nameOf(f.type);
    if (name && !chain.includes(name)) chain.push(name);
  }
  return {
    framework: 'react',
    file: source?.fileName,
    line: source?.lineNumber,
    column: source?.columnNumber,
    component: chain[0],
    chain: chain.slice(0, 12),
  };
}
