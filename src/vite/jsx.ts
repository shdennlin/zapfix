import { SourceMap, type SourceMapPayload } from 'node:module';
import { JSX_SOURCE_KEY } from '../core/resolvers/react.js';

const JSX_DEV = /\bjsxDEV\s*=\s*function\s*\(\s*(\w+),\s*(\w+),\s*(\w+),\s*(\w+)(?:,\s*(\w+),\s*(\w+))?\s*\)\s*\{/;

/**
 * Compiled JSX tells React the file, line and column of every element, and React 19 throws them away. This adds
 * to React's `jsxDEV` that it notes them down first, by the element's props, which its fiber has too.
 * It is done inside that function, since one around it would show up in the stacks of React's own messages.
 * Null when the code is not React's, or is from a version that does it otherwise.
 */
export function keepJsxSource(code: string): string | null {
  if (!code.includes('jsxDEV')) return null;
  const found = JSX_DEV.exec(code);
  if (!found) return null;
  const [all, , props, , , given] = found;
  const source = given ?? 'zapfixSource';
  const head = given ? all : all.replace(/\s*\)\s*\{$/, `, ${source}) {`);
  const note = ` if (${source} && ${props}) (globalThis[Symbol.for("${JSX_SOURCE_KEY}")] ??= new WeakMap()).set(${props}, ${source});`;
  return code.slice(0, found.index) + head + note + code.slice(found.index + all.length);
}

interface Node {
  type: string;
  start: number;
  end: number;
  [key: string]: unknown;
}
const isNode = (x: unknown): x is Node => !!x && typeof x === 'object' && typeof (x as Node).type === 'string';

/** Every call that was made from JSX: where it starts, and the two numbers it gives for its place. */
function jsxCalls(ast: unknown): { start: number; line: Node; column: Node }[] {
  const found: { start: number; line: Node; column: Node }[] = [];
  const visit = (x: unknown): void => {
    if (Array.isArray(x)) return x.forEach(visit);
    if (!isNode(x)) return;
    if (x.type === 'CallExpression') {
      const place = (x.arguments as Node[])[4];
      if (place?.type === 'ObjectExpression') {
        const value = (name: string) => (place.properties as Node[]).find((p) => (p.key as Node | undefined)?.name === name)?.value as Node | undefined;
        const [line, column] = [value('lineNumber'), value('columnNumber')];
        if (line && column) found.push({ start: x.start, line, column });
      }
    }
    for (const key in x) if (key !== 'type') visit(x[key]);
  };
  visit(ast);
  return found;
}

/**
 * Puts the lines in compiled JSX right. @vitejs/plugin-react 5 adds code in front of a file before its JSX is
 * compiled, so every line is some 20 too far. The source map knows better. What is at the place has to be a `<`
 * in the original; when that is not so, the line is left out, since a wrong one misleads.
 * Null when nothing has to change.
 */
export function correctPlaces(code: string, map: SourceMapPayload, original: string, parse: (code: string) => unknown): string | null {
  if (!code.includes('columnNumber')) return null;
  const calls = jsxCalls(parse(code));
  if (calls.length === 0) return null;
  const sourceMap = new SourceMap(map);
  const lines = original.split('\n');
  const isTag = (line: number, column: number) => lines[line - 1]?.[column - 1] === '<';
  const starts = [0];
  for (let i = code.indexOf('\n'); i >= 0; i = code.indexOf('\n', i + 1)) starts.push(i + 1);
  const edits: { node: Node; text: string }[] = [];
  let row = 0;
  for (const call of calls.sort((a, b) => a.start - b.start)) {
    while (row + 1 < starts.length && starts[row + 1] <= call.start) row++;
    const entry = sourceMap.findEntry(row, call.start - starts[row]);
    const given = [Number(call.line.value), Number(call.column.value)] as const;
    const mapped = 'originalLine' in entry ? ([entry.originalLine + 1, entry.originalColumn + 1] as const) : null;
    // A map that only knows lines is enough: what is put in front of a file does not move its columns.
    const right = [mapped, mapped && ([mapped[0], given[1]] as const), given].find((p) => p && isTag(p[0], p[1]));
    if (right && right[0] === given[0] && right[1] === given[1]) continue;
    edits.push({ node: call.line, text: right ? String(right[0]) : 'void 0' }, { node: call.column, text: right ? String(right[1]) : 'void 0' });
  }
  if (edits.length === 0) return null;
  let out = '';
  let at = 0;
  for (const { node, text } of edits.sort((a, b) => a.node.start - b.node.start)) {
    out += code.slice(at, node.start) + text;
    at = node.end;
  }
  return out + code.slice(at);
}
