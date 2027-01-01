import { existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const json = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const pkg = json('package.json');

describe('the Claude Code plugin', () => {
  it('has a manifest that agrees with package.json', () => {
    const plugin = json('plugin/.claude-plugin/plugin.json');
    expect(plugin).toMatchObject({ name: pkg.name, version: pkg.version, license: pkg.license });
  });

  it('is listed by the marketplace of this repository', () => {
    const market = json('.claude-plugin/marketplace.json');
    expect(market.name).toBe(pkg.name);
    expect(market.owner.name).toBeTruthy();
    expect(market.plugins).toEqual([expect.objectContaining({ name: pkg.name, source: './plugin' })]);
  });

  it('ships skills that only run when asked for, each named like its folder', () => {
    const names = readdirSync('plugin/skills').filter((n) => existsSync(`plugin/skills/${n}/SKILL.md`));
    expect(names.sort()).toEqual(['pick', 'setup']);
    for (const n of names) {
      const skill = readFileSync(`plugin/skills/${n}/SKILL.md`, 'utf8');
      expect(skill).toContain(`\nname: ${n}\n`);
      expect(skill).toContain('\ndisable-model-invocation: true\n');
    }
  });

  it('sets a project up from npm, with a plain import and no link to a local copy', () => {
    const setup = readFileSync('plugin/skills/setup/SKILL.md', 'utf8');
    expect(setup).toContain('bun add -d zapfix');
    expect(setup).toContain('npm i -D zapfix');
    expect(setup).toMatch(/^import \{ zapfix \} from 'zapfix\/vite';$/m);
    expect(setup).not.toMatch(/ln -s|ZAPFIX=1|await import/);
  });

  it('tells the agent the command name it has as a plugin', () => {
    expect(readFileSync('plugin/skills/pick/SKILL.md', 'utf8')).toContain('/zapfix:pick');
  });
});

describe('the Codex plugin', () => {
  it('has a manifest that agrees with package.json and points at the same skills', () => {
    expect(json('plugin/.codex-plugin/plugin.json')).toMatchObject({ name: pkg.name, version: pkg.version, license: pkg.license, skills: './skills/' });
  });

  it('is listed by a marketplace of this repository', () => {
    const market = json('.agents/plugins/marketplace.json');
    expect(market.name).toBe(pkg.name);
    expect(market.plugins).toEqual([expect.objectContaining({ name: pkg.name, source: { source: 'local', path: './plugin' } })]);
  });

  it('finds the skills in .agents/skills too, as one copy, and runs them only when named', () => {
    for (const n of ['pick', 'setup']) {
      expect(realpathSync(`.agents/skills/${n}`)).toBe(realpathSync(`plugin/skills/${n}`));
      const meta = readFileSync(`plugin/skills/${n}/agents/openai.yaml`, 'utf8');
      expect(meta).toContain('allow_implicit_invocation: false');
      expect(meta).toMatch(/display_name: .+\n\s+short_description: .+/);
    }
  });
});

describe('what a plugin install copies', () => {
  it('is only the manifests and the skills: no package.json, so nothing else is installed with it', () => {
    expect(readdirSync('plugin').sort()).toEqual(['.claude-plugin', '.codex-plugin', 'skills']);
  });
});
