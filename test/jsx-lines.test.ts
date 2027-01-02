import { parseAst, transformWithEsbuild } from 'vite';
import { describe, expect, it } from 'vitest';
import { correctPlaces } from '../src/vite/jsx.js';

describe('the line of an element', () => {
  const original = 'export default function Card() {\n  return (\n    <section>\n      <h2>x</h2>\n    </section>\n  );\n}\n';
  const lines = original.split('\n').length;
  // What @vitejs/plugin-react 5 does: lines are put in front before the JSX is compiled, so its numbers are off.
  async function compiled(before: number, mapped = true) {
    const shifted = '0;\n'.repeat(before) + original;
    const map = { version: 3, sources: ['/app/Card.jsx'], sourcesContent: [original], names: [], mappings: ';'.repeat(before) + 'AAAA' + ';AACA'.repeat(lines - 1) };
    const out = await transformWithEsbuild(shifted, '/app/Card.jsx', { jsx: 'automatic', jsxDev: true, sourcemap: true }, mapped ? map : undefined);
    return { code: out.code, map: out.map as any };
  }
  const places = (code: string) => [...code.matchAll(/lineNumber: (\d+|void 0),\s*columnNumber: (\d+|void 0)/g)].map((m) => `${m[1]}:${m[2]}`);

  it('is put right when code was added in front of it', async () => {
    const { code, map } = await compiled(19);
    expect(places(code)).toEqual(['23:7', '22:5']);
    expect(places(correctPlaces(code, map, original, parseAst)!)).toEqual(['4:7', '3:5']);
  });
  it('is left as it is when it was right', async () => {
    const { code, map } = await compiled(0);
    expect(correctPlaces(code, map, original, parseAst)).toBeNull();
  });
  it('is left out when it cannot be told: no line is better than a wrong one', async () => {
    const { code } = await compiled(19);
    const useless = { version: 3, sources: ['/app/Card.jsx'], names: [], mappings: 'AAAA' } as any;
    expect(places(correctPlaces(code, useless, original, parseAst)!)).toEqual(['void 0:void 0', 'void 0:void 0']);
  });
  it('is not looked for in code without JSX', () => {
    expect(correctPlaces('const columnNumber = 1;', { version: 3, sources: [], names: [], mappings: '' } as any, '', parseAst)).toBeNull();
  });
});
