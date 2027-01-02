import type { SourceRef } from '../../types.js';

type Place = { fileName?: string; lineNumber?: number; columnNumber?: number };
type Fiber = {
  type?: unknown;
  return?: Fiber | null;
  memoizedProps?: object | null;
  _debugSource?: Place;
};

/** Where the plugin keeps the places of React 19's elements, by their props: see vite/jsx.ts. */
export const JSX_SOURCE_KEY = 'zapfix.jsx';
export const JSX_SOURCES = Symbol.for(JSX_SOURCE_KEY);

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
 * file and line in `_debugSource`; React 19 removed it, so there the plugin keeps them.
 */
export function resolveReact(el: Element): SourceRef | null {
  const key = Object.keys(el).find((k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$'));
  if (!key) return null;
  const fiber = (el as unknown as Record<string, Fiber>)[key];
  const chain: string[] = [];
  const kept = (globalThis as { [JSX_SOURCES]?: WeakMap<object, Place> })[JSX_SOURCES];
  let source: Place | undefined;
  for (let f: Fiber | null | undefined = fiber, n = 0; f && n < 200; f = f.return, n++) {
    source ??= f._debugSource ?? (f.memoizedProps ? kept?.get(f.memoizedProps) : undefined);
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
