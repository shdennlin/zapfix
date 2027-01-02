// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { JSX_SOURCES } from '../src/core/resolvers/react.js';
import { resolveSource } from '../src/core/resolve.js';
import { keepJsxSource } from '../src/vite/jsx.js';

const source = { fileName: '/app/src/Card.jsx', lineNumber: 4, columnNumber: 7 };
const props = { children: 'x' };
const store = () => (globalThis as any)[JSX_SOURCES] as WeakMap<object, unknown> | undefined;
afterEach(() => delete (globalThis as any)[JSX_SOURCES]);

/** Runs a piece of React's runtime, calls its jsxDEV as compiled JSX does, and gives what it returned. */
function call(code: string, args: unknown[] = ['h2', props, undefined, false, source, null]) {
  const exports: any = {};
  new Function('exports', code)(exports);
  return exports.jsxDEV(...args);
}

describe('the place that React 19 throws away', () => {
  it.each([
    ['19.2 and later', 'exports.jsxDEV = function (type, config, maybeKey, isStaticChildren) {\n  return [type, config, maybeKey, isStaticChildren];\n};'],
    ['19.0 and 19.1', 'exports.jsxDEV = function (\n  type,\n  config,\n  maybeKey,\n  isStaticChildren,\n  source,\n  self\n) {\n  return [type, config, maybeKey, isStaticChildren];\n};'],
    ['as Vite packs it', 'exports.jsxDEV = function(type, config, maybeKey, isStaticChildren) {\n  return [type, config, maybeKey, isStaticChildren];\n};'],
  ])('is kept for the props of the element: React %s', (_v, code) => {
    const kept = keepJsxSource(code)!;
    expect(kept.split('\n')).toHaveLength(code.split('\n').length); // the lines of React's own code stay where they are
    expect(call(kept)).toEqual(['h2', props, undefined, false]);
    expect(store()!.get(props)).toBe(source);
  });
  it('does not stop a call that has no place, or no props', () => {
    const kept = keepJsxSource('exports.jsxDEV = function (type, config, maybeKey, isStaticChildren) { return type; };')!;
    expect(call(kept, ['h2', props])).toBe('h2');
    expect(call(kept, ['h2', null, undefined, false, source])).toBe('h2');
    expect(store()?.has(props) ?? false).toBe(false);
  });
  it('leaves everything else alone', () => {
    expect(keepJsxSource('exports.jsxDEV = jsxDEV$1;')).toBeNull(); // React 18, which keeps it by itself
    expect(keepJsxSource('export const a = 1;')).toBeNull();
  });
});

describe('a React element', () => {
  const element = (fiber: object) => Object.assign(document.createElement('h2'), { __reactFiber$x: fiber });
  function Card() {}
  it('has the place that was kept for its props', () => {
    (globalThis as any)[JSX_SOURCES] = new WeakMap([[props, source]]);
    expect(resolveSource(element({ type: 'h2', memoizedProps: props, return: { type: Card, memoizedProps: {} } }))).toMatchObject({
      framework: 'react', file: '/app/src/Card.jsx', line: 4, column: 7, component: 'Card',
    });
  });
  it('has only its component when nothing was kept', () => {
    expect(resolveSource(element({ type: 'h2', memoizedProps: props, return: { type: Card } }))).toMatchObject({ component: 'Card', file: undefined });
  });
});
