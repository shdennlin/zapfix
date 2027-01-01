import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const json = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const pkg = json('package.json');

describe('the Claude Code plugin', () => {
  it('has a manifest that agrees with package.json', () => {
    const plugin = json('.claude-plugin/plugin.json');
    expect(plugin).toMatchObject({ name: pkg.name, version: pkg.version, license: pkg.license });
  });

  it('is listed by the marketplace of this repository', () => {
    const market = json('.claude-plugin/marketplace.json');
    expect(market.name).toBe(pkg.name);
    expect(market.owner.name).toBeTruthy();
    expect(market.plugins).toEqual([expect.objectContaining({ name: pkg.name, source: './' })]);
  });

  it('ships skills that only run when asked for, each named like its folder', () => {
    const names = readdirSync('skills').filter((n) => existsSync(`skills/${n}/SKILL.md`));
    expect(names.sort()).toEqual(['pick', 'setup']);
    for (const n of names) {
      const skill = readFileSync(`skills/${n}/SKILL.md`, 'utf8');
      expect(skill).toContain(`\nname: ${n}\n`);
      expect(skill).toContain('\ndisable-model-invocation: true\n');
    }
  });

  it('sets a project up so that it still builds where pick-notes is not linked', () => {
    const setup = readFileSync('skills/setup/SKILL.md', 'utf8');
    expect(setup).toContain('await import');
    expect(setup).toContain('PICK_NOTES');
    expect(setup).not.toMatch(/^import \{ pickNotes \}/m);
  });

  it('tells the agent the command name it has as a plugin', () => {
    expect(readFileSync('skills/pick/SKILL.md', 'utf8')).toContain('/pick-notes:pick');
  });
});
