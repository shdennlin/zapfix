import { existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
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

  it('sets a project up so that it still builds where zapfix is not linked', () => {
    const setup = readFileSync('skills/setup/SKILL.md', 'utf8');
    expect(setup).toContain('await import');
    expect(setup).toContain('ZAPFIX');
    expect(setup).not.toMatch(/^import \{ zapfix \}/m);
  });

  it('tells the agent the command name it has as a plugin', () => {
    expect(readFileSync('skills/pick/SKILL.md', 'utf8')).toContain('/zapfix:pick');
  });
});

describe('the Codex plugin', () => {
  it('has a manifest that agrees with package.json and points at the same skills', () => {
    expect(json('.codex-plugin/plugin.json')).toMatchObject({ name: pkg.name, version: pkg.version, license: pkg.license, skills: './skills/' });
  });

  it('is listed by a marketplace of this repository', () => {
    const market = json('.agents/plugins/marketplace.json');
    expect(market.name).toBe(pkg.name);
    expect(market.plugins).toEqual([expect.objectContaining({ name: pkg.name, source: { source: 'local', path: './' } })]);
  });

  it('finds the skills in .agents/skills too, as one copy, and runs them only when named', () => {
    for (const n of ['pick', 'setup']) {
      expect(realpathSync(`.agents/skills/${n}`)).toBe(realpathSync(`skills/${n}`));
      const meta = readFileSync(`skills/${n}/agents/openai.yaml`, 'utf8');
      expect(meta).toContain('allow_implicit_invocation: false');
      expect(meta).toMatch(/display_name: .+\n\s+short_description: .+/);
    }
  });
});
