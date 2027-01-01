import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));

describe('what would be published to npm', () => {
  it('is built from a clean dist just before it is packed, so nothing stale or missing goes out', () => {
    expect(pkg.scripts.prepack).toBe('rm -rf dist && bun run build');
  });

  it('says where it comes from', () => {
    expect(pkg.repository).toEqual({ type: 'git', url: 'git+https://github.com/shdennlin/zapfix.git' });
  });

  it('carries the build and the skills, and no tests or pictures', () => {
    expect(pkg.files).toEqual(['dist', 'plugin']);
  });
});
