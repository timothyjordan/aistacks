import { describe, it, expect, beforeEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, lstatSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runSkill, type SkillRunDeps, type SkillRunOptions } from '../src/skill/run.ts';
import { nodeFs } from '../src/skill/fsFacade.ts';
import { loadCatalog } from '../src/skill/catalog.ts';
import { resolveSkillsRoot } from '../src/skill/source.ts';

/**
 * End-to-end integration over the real node filesystem in throwaway temp dirs.
 * Exercises the whole install/update/uninstall flow (the unit tests cover the
 * pure planning in isolation). The picker is a stub that throws if reached;
 * these runs are fully non-interactive (explicit agents + yes), so prompting
 * here would be a bug.
 */

const fs = nodeFs();
const catalog = loadCatalog(fs, resolveSkillsRoot(process.env));
const failPicker = {
  selectSkills: () => { throw new Error('picker.selectSkills should not be called'); },
  selectAgents: () => { throw new Error('picker.selectAgents should not be called'); },
  selectMode: () => { throw new Error('picker.selectMode should not be called'); },
  confirm: () => { throw new Error('picker.confirm should not be called'); },
} as unknown as SkillRunDeps['picker'];

let home: string;
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'aistacks-it-'));
});

function deps(): SkillRunDeps {
  return { ctx: { home, cwd: home, env: {} }, fs, picker: failPicker, catalog, log: () => {}, interactive: false };
}
function run(opts: SkillRunOptions) {
  return runSkill({ global: true, yes: true, agent: ['claude'], ...opts }, deps());
}
const skillsDir = () => join(home, '.claude', 'skills');

it('bundles the full catalog (26 skills across 3 families)', () => {
  expect(catalog.length).toBe(27); // 26 generated + the authored composer
  expect(catalog.filter((s) => s.family === 'providers').length).toBe(15);
  expect(catalog.filter((s) => s.family === 'composition').length).toBe(6); // incl. define-agent-stack
  expect(catalog.filter((s) => s.family === 'applications').length).toBe(6);
});

describe('install (copy mode)', () => {
  it('writes every selected skill plus a manifest, idempotently', async () => {
    const r1 = await run({ action: 'install' });
    expect(r1.exitCode).toBe(0);
    // Every catalog skill is on disk.
    for (const s of catalog) {
      expect(existsSync(join(skillsDir(), s.name, 'SKILL.md'))).toBe(true);
    }
    const manifest = JSON.parse(readFileSync(join(skillsDir(), '.aistacks', 'installed.json'), 'utf8'));
    expect(manifest.skills.length).toBe(27);
    expect(manifest.mode).toBe('copy');

    // Re-install is idempotent: nothing applied, nothing stale.
    const r2 = await run({ action: 'install' });
    expect(r2.applied.length).toBe(0);
    expect(r2.plan.every((e) => e.status === 'up-to-date')).toBe(true);
  });

  it('installs only the named subset and couples slash commands to their matching skill', async () => {
    const cmdPath = join(home, '.claude', 'commands', 'define-agent-stack.md');

    await run({ action: 'install', skills: ['build-on-aws'] });
    expect(existsSync(join(skillsDir(), 'build-on-aws', 'SKILL.md'))).toBe(true);
    expect(existsSync(join(skillsDir(), 'build-on-vercel', 'SKILL.md'))).toBe(false);
    // Unrelated skill install must NOT install /define-agent-stack.md.
    expect(existsSync(cmdPath)).toBe(false);

    // Installing define-agent-stack installs its paired /define-agent-stack.md command.
    await run({ action: 'install', skills: ['define-agent-stack'] });
    expect(existsSync(join(skillsDir(), 'define-agent-stack', 'SKILL.md'))).toBe(true);
    expect(existsSync(cmdPath)).toBe(true);

    // Uninstalling build-on-aws keeps /define-agent-stack.md intact.
    await run({ action: 'uninstall', skills: ['build-on-aws'] });
    expect(existsSync(cmdPath)).toBe(true);

    // Uninstalling define-agent-stack removes both the skill and /define-agent-stack.md.
    await run({ action: 'uninstall', skills: ['define-agent-stack'] });
    expect(existsSync(join(skillsDir(), 'define-agent-stack'))).toBe(false);
    expect(existsSync(cmdPath)).toBe(false);
  });
});

describe('uninstall', () => {
  it('removes our skills, manifest, and legacy marked commands but never foreign skills/commands', async () => {
    await run({ action: 'install' });
    // Plant a foreign skill the installer must not touch.
    const foreign = join(skillsDir(), 'my-own-skill');
    mkdirSync(foreign, { recursive: true });
    writeFileSync(join(foreign, 'SKILL.md'), '---\nname: my-own-skill\n---\nmine\n');

    // Plant a legacy marked command and a foreign user command.
    const cmdsDir = join(home, '.claude', 'commands');
    writeFileSync(join(cmdsDir, 'legacy-cmd.md'), 'old command\n<!-- installed by aistacks -->\n');
    writeFileSync(join(cmdsDir, 'my-cmd.md'), '# user command\n');

    await run({ action: 'uninstall' });

    expect(existsSync(join(skillsDir(), 'build-on-aws'))).toBe(false);
    expect(existsSync(join(skillsDir(), '.aistacks', 'installed.json'))).toBe(false);
    expect(existsSync(join(foreign, 'SKILL.md'))).toBe(true); // foreign untouched
    expect(existsSync(join(cmdsDir, 'define-agent-stack.md'))).toBe(false);
    expect(existsSync(join(cmdsDir, 'legacy-cmd.md'))).toBe(false); // legacy marker-owned removed
    expect(existsSync(join(cmdsDir, 'my-cmd.md'))).toBe(true); // foreign command untouched
  });
});

describe('link mode', () => {
  it('creates a shared copy and symlinks each agent dir to it', async () => {
    await run({ action: 'install', link: true });
    const shared = join(home, '.agents', 'skills', 'build-on-aws', 'SKILL.md');
    expect(existsSync(shared)).toBe(true); // real file in the shared dir
    const link = join(skillsDir(), 'build-on-aws');
    expect(lstatSync(link).isSymbolicLink()).toBe(true); // agent dir is a symlink
  });
});

describe('blocked foreign target', () => {
  it('blocks overwriting a foreign file without --force, and overwrites with it', async () => {
    const dir = join(skillsDir(), 'build-on-aws');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'SKILL.md'), '---\nname: someone-elses-thing\n---\nnot ours\n');

    const blocked = await run({ action: 'install', skills: ['build-on-aws'] });
    expect(blocked.exitCode).toBe(1);
    expect(blocked.plan.some((e) => e.status === 'blocked')).toBe(true);
    expect(readFileSync(join(dir, 'SKILL.md'), 'utf8')).toContain('not ours'); // untouched
    expect(existsSync(join(skillsDir(), '.aistacks', 'installed.json'))).toBe(false);

    const forced = await run({ action: 'install', skills: ['build-on-aws'], force: true });
    expect(forced.exitCode).toBe(0);
    expect(forced.plan.some((e) => e.status === 'blocked')).toBe(false);
    expect(readFileSync(join(dir, 'SKILL.md'), 'utf8')).toContain('build-on-aws'); // now ours
  });
});
