import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  assertLocalContainment,
  isPathInside,
  isSafeSkillName,
  LocalContainmentError,
  nodeFs,
  type EntryKind,
  type SkillFs,
} from '../src/skill/fsFacade.ts';
import { readManifest, isSafeSkillName as manifestIsSafeSkillName, isPathInside as manifestIsPathInside } from '../src/skill/manifest.ts';
import { loadCatalog, type CatalogSkill } from '../src/skill/catalog.ts';
import { computeInstallPlan, computeUninstallPlan } from '../src/skill/plan.ts';
import { computeCommandPlan, loadCommands, planCommandUninstall, withMarker } from '../src/skill/commands.ts';
import { agentByName, type PathCtx } from '../src/skill/registry.ts';
import { runSkill, type SkillRunDeps } from '../src/skill/run.ts';
import { resolveSkillsRoot } from '../src/skill/source.ts';

function normalizeMemPath(p: string): string {
  const collapsed = p.replace(/\/+/g, '/');
  return collapsed.length > 1 ? collapsed.replace(/\/$/, '') : collapsed;
}

function parentPath(p: string): string {
  const n = normalizeMemPath(p);
  const idx = n.lastIndexOf('/');
  return idx <= 0 ? '/' : n.slice(0, idx);
}

/** In-memory SkillFs without `realpath` to verify pure lstatKind+readlink containment. */
function makeMemFs() {
  const files = new Map<string, string>();
  const links = new Map<string, string>();
  const dirs = new Set<string>(['/']);

  function ensureParents(p: string) {
    let cur = parentPath(p);
    while (cur && cur !== '/' && !dirs.has(cur)) {
      dirs.add(cur);
      cur = parentPath(cur);
    }
  }

  function isDir(p: string): boolean {
    const n = normalizeMemPath(p);
    if (dirs.has(n)) return true;
    const prefix = n === '/' ? '/' : `${n}/`;
    for (const k of files.keys()) if (k.startsWith(prefix)) return true;
    for (const k of links.keys()) if (k.startsWith(prefix)) return true;
    return false;
  }

  const fs: SkillFs = {
    exists(p: string): boolean {
      const n = normalizeMemPath(p);
      if (files.has(n)) return true;
      if (links.has(n)) return this.exists(links.get(n)!);
      return isDir(n);
    },
    lstatKind(p: string): EntryKind {
      const n = normalizeMemPath(p);
      if (links.has(n)) return 'symlink';
      if (files.has(n)) return 'file';
      if (isDir(n)) return 'dir';
      return 'none';
    },
    readText(p: string): string | null {
      const n = normalizeMemPath(p);
      if (files.has(n)) return files.get(n)!;
      if (links.has(n)) return this.readText(links.get(n)!);
      return null;
    },
    readlink(p: string): string | null {
      const n = normalizeMemPath(p);
      return links.has(n) ? links.get(n)! : null;
    },
    writeText(p: string, content: string): void {
      const n = normalizeMemPath(p);
      links.delete(n);
      ensureParents(n);
      files.set(n, content);
    },
    mkdirp(dir: string): void {
      const n = normalizeMemPath(dir);
      ensureParents(n);
      dirs.add(n);
    },
    symlinkDir(target: string, linkPath: string): void {
      const n = normalizeMemPath(linkPath);
      files.delete(n);
      dirs.delete(n);
      ensureParents(n);
      links.set(n, normalizeMemPath(target));
    },
    rm(p: string): void {
      const n = normalizeMemPath(p);
      files.delete(n);
      links.delete(n);
      dirs.delete(n);
      const prefix = `${n}/`;
      for (const k of [...files.keys()]) if (k.startsWith(prefix)) files.delete(k);
      for (const k of [...links.keys()]) if (k.startsWith(prefix)) links.delete(k);
      for (const k of [...dirs]) if (k.startsWith(prefix)) dirs.delete(k);
    },
    listDir(dir: string): string[] {
      const n = normalizeMemPath(dir);
      const prefix = n === '/' ? '/' : `${n}/`;
      const out = new Set<string>();
      const collect = (k: string) => {
        if (!k.startsWith(prefix)) return;
        const head = k.slice(prefix.length).split('/')[0];
        if (head) out.add(head);
      };
      for (const k of files.keys()) collect(k);
      for (const k of links.keys()) collect(k);
      for (const k of dirs) collect(k);
      return [...out];
    },
  };

  return { fs, files, links, dirs };
}

const skillMd = (name: string) => `---\nname: ${name}\ndescription: test\n---\nbody\n`;

describe('AUD-001: isSafeSkillName and isPathInside validators', () => {
  it('re-exports validators from manifest.ts', () => {
    expect(manifestIsSafeSkillName).toBe(isSafeSkillName);
    expect(manifestIsPathInside).toBe(isPathInside);
  });

  it('accepts valid skill names', () => {
    for (const valid of ['a', 'build-on-aws', 'skill_1.2', 'A9.foo-bar_baz', '0-test']) {
      expect(isSafeSkillName(valid), valid).toBe(true);
    }
  });

  it('rejects traversal, separators, dots, NUL, empty, and non-strings', () => {
    const unsafe: unknown[] = [
      '',
      '.',
      '..',
      '../..',
      '.aistacks',
      '.hidden',
      '-leading-dash',
      '_leading-underscore',
      'a/b',
      'a\\b',
      '/abs',
      '\\abs',
      'foo\0bar',
      'has space',
      'new\nline',
      123,
      null,
      undefined,
      {},
      ['build-on-aws'],
    ];
    for (const bad of unsafe) {
      expect(isSafeSkillName(bad), String(bad)).toBe(false);
    }
  });

  it('enforces strict path containment in isPathInside', () => {
    expect(isPathInside('/a/b/c', '/a/b')).toBe(true);
    expect(isPathInside('/a/b/c/d', '/a/b')).toBe(true);
    expect(isPathInside('/foo', '/')).toBe(true);
    // Equal path is not strictly inside
    expect(isPathInside('/a/b', '/a/b')).toBe(false);
    expect(isPathInside('/', '/')).toBe(false);
    // Sibling prefix collision
    expect(isPathInside('/a/bc', '/a/b')).toBe(false);
    // Traversal out
    expect(isPathInside('/a/b/..', '/a/b')).toBe(false);
    expect(isPathInside('/a/b/../c', '/a/b')).toBe(false);
    expect(isPathInside('/a/b/../../etc/passwd', '/a/b')).toBe(false);
    // NUL byte
    expect(isPathInside('/a/b/c\0d', '/a/b')).toBe(false);
  });
});

describe('AUD-001: manifest, catalog, plan, and command traversal defenses', () => {
  it('readManifest drops unsafe, empty, and non-string entries without throwing', () => {
    const { fs } = makeMemFs();
    const dir = '/proj/.claude/skills';
    fs.writeText(
      `${dir}/.aistacks/installed.json`,
      JSON.stringify({
        version: '0.1.0',
        mode: 'copy',
        skills: [
          { name: '../..', family: 'providers' },
          { name: '..', family: 'providers' },
          { name: '.', family: 'providers' },
          { name: '', family: 'providers' },
          { name: 'a/b', family: 'providers' },
          { name: 'a\\b', family: 'providers' },
          { name: 'bad\0name', family: 'providers' },
          { name: '.aistacks', family: 'providers' },
          { name: 123, family: 'providers' },
          { name: 'missing-family' },
          null,
          'raw-string',
          { name: 'build-on-aws', family: 'providers' },
        ],
      }),
    );

    const manifest = readManifest(fs, dir);
    expect(manifest).not.toBeNull();
    expect(manifest!.skills).toEqual([{ name: 'build-on-aws', family: 'providers' }]);
  });

  it('computeUninstallPlan emits zero removals outside skillsDir even when matching SKILL.md exists at parent', () => {
    const { fs } = makeMemFs();
    const ctx: PathCtx = { home: '/home/u', cwd: '/proj', env: {} };
    const claude = agentByName('claude')!;
    const skillsDir = '/proj/.claude/skills';

    // Attacker plants matching SKILL.md at /proj/SKILL.md and traversal manifest entry '../..'
    fs.writeText('/proj/SKILL.md', skillMd('../..'));
    fs.writeText('/proj/.claude/SKILL.md', skillMd('..'));
    fs.writeText(
      `${skillsDir}/.aistacks/installed.json`,
      JSON.stringify({
        version: '0.1.0',
        mode: 'copy',
        skills: [
          { name: '../..', family: 'providers' },
          { name: '..', family: 'providers' },
          { name: '', family: 'providers' },
          { name: 123, family: 'providers' },
        ],
      }),
    );

    const plan = computeUninstallPlan({ scope: 'local', ctx, fs, agents: [claude] });
    expect(plan).toEqual([]);
  });

  it('loadCatalog skips skills with unsafe frontmatter names or unsafe directory names', () => {
    const { fs } = makeMemFs();
    fs.writeText('/src/providers/evil-up/SKILL.md', skillMd('../../escaped'));
    fs.writeText('/src/providers/evil-slash/SKILL.md', skillMd('foo/bar'));
    fs.writeText('/src/providers/evil-backslash/SKILL.md', skillMd('foo\\bar'));
    fs.writeText('/src/providers/evil-dot/SKILL.md', skillMd('..'));
    fs.writeText('/src/providers/evil-hidden/SKILL.md', skillMd('.aistacks'));
    fs.writeText('/src/providers/good/SKILL.md', skillMd('build-on-aws'));

    const catalog = loadCatalog(fs, '/src');
    expect(catalog.map((s) => s.name)).toEqual(['build-on-aws']);
  });

  it('computeInstallPlan emits zero entries for crafted unsafe skill names (copy & link modes)', () => {
    const { fs } = makeMemFs();
    const ctx: PathCtx = { home: '/home/u', cwd: '/proj', env: {} };
    const claude = agentByName('claude')!;
    const evilSkills: CatalogSkill[] = [
      { family: 'providers', name: '../../escaped', description: '', path: '/src/a/SKILL.md' },
      { family: 'providers', name: '..', description: '', path: '/src/b/SKILL.md' },
      { family: 'providers', name: 'a/b', description: '', path: '/src/c/SKILL.md' },
      { family: 'providers', name: '', description: '', path: '/src/d/SKILL.md' },
    ];
    for (const s of evilSkills) fs.writeText(s.path, skillMd(s.name));

    expect(
      computeInstallPlan({ agents: [claude], mode: 'copy', scope: 'local', ctx, fs, skills: evilSkills, force: true }),
    ).toEqual([]);
    expect(
      computeInstallPlan({ agents: [claude], mode: 'link', scope: 'local', ctx, fs, skills: evilSkills, force: true }),
    ).toEqual([]);
  });

  it('commands loader and planners skip unsafe command names', () => {
    const { fs } = makeMemFs();
    const ctx: PathCtx = { home: '/home/u', cwd: '/proj', env: {} };
    const claude = agentByName('claude')!;
    fs.writeText('/cmds/..md', 'bad');
    fs.writeText('/cmds/.hidden.md', 'bad');
    fs.writeText('/cmds/valid-cmd.md', 'good\n');

    expect(loadCommands(fs, '/cmds').map((c) => c.name)).toEqual(['valid-cmd']);
    expect(
      computeCommandPlan({
        agents: [claude],
        scope: 'local',
        ctx,
        fs,
        commands: [{ name: '../../escaped', content: 'evil' }],
        force: true,
      }),
    ).toEqual([]);
    expect(planCommandUninstall([claude], 'local', ctx, fs, ['../../escaped', '..'])).toEqual([]);
  });
});

describe('AUD-002: assertLocalContainment on in-memory SkillFs', () => {
  it('allows normal paths and in-project symlinks', () => {
    const { fs } = makeMemFs();
    fs.mkdirp('/proj/.claude/skills');
    fs.mkdirp('/proj/.agents/skills/build-on-aws');
    fs.symlinkDir('/proj/.agents/skills/build-on-aws', '/proj/.claude/skills/build-on-aws');

    expect(() => assertLocalContainment(fs, '/proj', '/proj/.claude/skills')).not.toThrow();
    expect(() =>
      assertLocalContainment(fs, '/proj', '/proj/.claude/skills/build-on-aws/SKILL.md'),
    ).not.toThrow();
  });

  it('rejects direct ancestor symlink escaping cwd', () => {
    const { fs } = makeMemFs();
    fs.symlinkDir('/outside', '/proj/.claude');

    expect(() => assertLocalContainment(fs, '/proj', '/proj/.claude/skills')).toThrow(LocalContainmentError);
  });

  it('rejects sibling-prefix symlink escape (/proj -> /proj-evil)', () => {
    const { fs } = makeMemFs();
    fs.symlinkDir('/proj-evil', '/proj/.claude');

    expect(() => assertLocalContainment(fs, '/proj', '/proj/.claude/skills')).toThrow(LocalContainmentError);
  });

  it('rejects chained symlinks where an intermediate symlink stays inside cwd but the next escapes', () => {
    const { fs } = makeMemFs();
    fs.symlinkDir('/proj/real-claude', '/proj/.claude');
    fs.symlinkDir('/outside', '/proj/real-claude/skills');

    expect(() =>
      assertLocalContainment(fs, '/proj', '/proj/.claude/skills/build-on-aws/SKILL.md'),
    ).toThrow(LocalContainmentError);
  });

  it('rejects dangling double-symlink escape through another escaping directory symlink', () => {
    const { fs } = makeMemFs();
    fs.symlinkDir('/outside', '/proj/.agents');
    fs.symlinkDir('/proj/.agents/skills/build-on-aws', '/proj/.claude/skills/build-on-aws');

    expect(() =>
      assertLocalContainment(fs, '/proj', '/proj/.claude/skills/build-on-aws/SKILL.md'),
    ).toThrow(LocalContainmentError);
  });

  it('rejects symlink loops without hanging', () => {
    const { fs } = makeMemFs();
    fs.symlinkDir('/proj/.claude', '/proj/.claude');

    expect(() => assertLocalContainment(fs, '/proj', '/proj/.claude/skills')).toThrow(LocalContainmentError);
  });

  it('blocks computeInstallPlan, computeUninstallPlan, computeCommandPlan, and planCommandUninstall on local escape', () => {
    const { fs } = makeMemFs();
    const ctx: PathCtx = { home: '/home/u', cwd: '/proj', env: {} };
    const claude = agentByName('claude')!;
    fs.symlinkDir('/outside', '/proj/.claude');
    const skill: CatalogSkill = {
      family: 'providers',
      name: 'build-on-aws',
      description: 'aws',
      path: '/src/providers/build-on-aws/SKILL.md',
    };
    fs.writeText(skill.path, skillMd('build-on-aws'));

    expect(() =>
      computeInstallPlan({ agents: [claude], mode: 'copy', scope: 'local', ctx, fs, skills: [skill], force: false }),
    ).toThrow(LocalContainmentError);
    expect(() => computeUninstallPlan({ scope: 'local', ctx, fs, agents: [claude] })).toThrow(LocalContainmentError);
    expect(() =>
      computeCommandPlan({
        agents: [claude],
        scope: 'local',
        ctx,
        fs,
        commands: [{ name: 'define-agent-stack', content: 'body\n' }],
        force: false,
      }),
    ).toThrow(LocalContainmentError);
    expect(() => planCommandUninstall([claude], 'local', ctx, fs, ['define-agent-stack'])).toThrow(
      LocalContainmentError,
    );
  });
});

describe('AUD-001 & AUD-002: real-filesystem integration tests', () => {
  const realFs = nodeFs();
  const catalog = loadCatalog(realFs, resolveSkillsRoot(process.env));
  const failPicker = {
    selectSkills: () => {
      throw new Error('picker should not be called');
    },
    selectAgents: () => {
      throw new Error('picker should not be called');
    },
    selectMode: () => {
      throw new Error('picker should not be called');
    },
    confirm: () => {
      throw new Error('picker should not be called');
    },
  } as unknown as SkillRunDeps['picker'];

  let tmpRoot: string;
  let home: string;
  let proj: string;
  let outside: string;

  beforeEach(() => {
    tmpRoot = mkdtempSync(join(tmpdir(), 'aistacks-safety-'));
    home = join(tmpRoot, 'home');
    proj = join(tmpRoot, 'proj');
    outside = join(tmpRoot, 'outside');
    mkdirSync(home, { recursive: true });
    mkdirSync(proj, { recursive: true });
    mkdirSync(outside, { recursive: true });
  });

  afterEach(() => {
    rmSync(tmpRoot, { recursive: true, force: true });
  });

  function makeDeps(cwd = proj, logs: string[] = []): SkillRunDeps {
    return {
      ctx: { home, cwd, env: {} },
      fs: realFs,
      picker: failPicker,
      catalog,
      log: (m) => logs.push(m),
      interactive: false,
    };
  }

  it('refuses --local install (copy & link) when proj/.claude symlinks outside proj, leaving outside untouched', async () => {
    symlinkSync(outside, join(proj, '.claude'));
    const logs: string[] = [];

    const copyRes = await runSkill(
      { action: 'install', local: true, yes: true, agent: ['claude'], skills: ['build-on-aws'] },
      makeDeps(proj, logs),
    );
    expect(copyRes.exitCode).toBe(1);
    expect(copyRes.applied).toEqual([]);
    expect(logs.join('\n')).toMatch(/Refusing to traverse symlink/);
    expect(existsSync(join(outside, 'skills'))).toBe(false);
    expect(existsSync(join(outside, 'commands'))).toBe(false);

    const linkLogs: string[] = [];
    const linkRes = await runSkill(
      { action: 'install', local: true, link: true, yes: true, agent: ['claude'], skills: ['build-on-aws'] },
      makeDeps(proj, linkLogs),
    );
    expect(linkRes.exitCode).toBe(1);
    expect(linkRes.applied).toEqual([]);
    expect(existsSync(join(outside, 'skills'))).toBe(false);
    expect(existsSync(join(proj, '.agents'))).toBe(false);
  });

  it('emits valid JSON with error field when --local escape is detected under -o json', async () => {
    symlinkSync(outside, join(proj, '.claude'));
    const logs: string[] = [];

    const res = await runSkill(
      { action: 'install', local: true, yes: true, agent: ['claude'], skills: ['build-on-aws'], output: 'json' },
      makeDeps(proj, logs),
    );
    expect(res.exitCode).toBe(1);
    expect(logs).toHaveLength(1);
    const parsed = JSON.parse(logs[0]!);
    expect(parsed.error).toMatch(/Refusing to traverse symlink/);
    expect(parsed.applied).toEqual([]);
  });

  it('refuses --local uninstall when proj/.claude symlinks to outside containing owned skills, manifest, and commands', async () => {
    // Seed outside with what looks like a real aistacks install.
    const outSkillDir = join(outside, 'skills', 'build-on-aws');
    const outManifestDir = join(outside, 'skills', '.aistacks');
    const outCmdDir = join(outside, 'commands');
    mkdirSync(outSkillDir, { recursive: true });
    mkdirSync(outManifestDir, { recursive: true });
    mkdirSync(outCmdDir, { recursive: true });
    writeFileSync(join(outSkillDir, 'SKILL.md'), skillMd('build-on-aws'));
    writeFileSync(
      join(outManifestDir, 'installed.json'),
      JSON.stringify({ version: '0.1.0', mode: 'copy', skills: [{ name: 'build-on-aws', family: 'providers' }] }),
    );
    writeFileSync(join(outCmdDir, 'define-agent-stack.md'), withMarker('cmd\n'));

    symlinkSync(outside, join(proj, '.claude'));
    const logs: string[] = [];

    const res = await runSkill(
      { action: 'uninstall', local: true, yes: true, agent: ['claude'] },
      makeDeps(proj, logs),
    );
    expect(res.exitCode).toBe(1);
    expect(res.applied).toEqual([]);
    expect(logs.join('\n')).toMatch(/Refusing to traverse symlink/);
    // Everything in outside must be completely untouched.
    expect(existsSync(join(outSkillDir, 'SKILL.md'))).toBe(true);
    expect(existsSync(join(outManifestDir, 'installed.json'))).toBe(true);
    expect(existsSync(join(outCmdDir, 'define-agent-stack.md'))).toBe(true);
  });

  it('refuses --local install when proj/.claude/commands or proj/.claude/skills/.aistacks symlinks outside', async () => {
    mkdirSync(join(proj, '.claude', 'skills'), { recursive: true });
    symlinkSync(outside, join(proj, '.claude', 'commands'));

    const cmdEscape = await runSkill(
      { action: 'install', local: true, yes: true, agent: ['claude'], skills: ['build-on-aws'] },
      makeDeps(proj),
    );
    expect(cmdEscape.exitCode).toBe(1);
    expect(existsSync(join(outside, 'define-agent-stack.md'))).toBe(false);
    expect(existsSync(join(proj, '.claude', 'skills', 'build-on-aws'))).toBe(false);

    rmSync(join(proj, '.claude', 'commands'));
    symlinkSync(outside, join(proj, '.claude', 'skills', '.aistacks'));

    const manifestEscape = await runSkill(
      { action: 'install', local: true, yes: true, agent: ['claude'], skills: ['build-on-aws'] },
      makeDeps(proj),
    );
    expect(manifestEscape.exitCode).toBe(1);
    expect(existsSync(join(outside, 'installed.json'))).toBe(false);
  });

  it('refuses --local --link install when proj/.agents symlinks outside', async () => {
    symlinkSync(outside, join(proj, '.agents'));

    const res = await runSkill(
      { action: 'install', local: true, link: true, yes: true, agent: ['claude'], skills: ['build-on-aws'] },
      makeDeps(proj),
    );
    expect(res.exitCode).toBe(1);
    expect(existsSync(join(outside, 'skills'))).toBe(false);
  });

  it('prevents crafted manifest traversal (name: "../..") from deleting project root during --local uninstall', async () => {
    const manifestDir = join(proj, '.claude', 'skills', '.aistacks');
    mkdirSync(manifestDir, { recursive: true });
    writeFileSync(join(proj, 'SKILL.md'), skillMd('../..'));
    writeFileSync(join(proj, 'important.txt'), 'keep me');
    writeFileSync(
      join(manifestDir, 'installed.json'),
      JSON.stringify({ version: '0.1.0', mode: 'copy', skills: [{ name: '../..', family: 'providers' }] }),
    );

    const res = await runSkill(
      { action: 'uninstall', local: true, yes: true, agent: ['claude'] },
      makeDeps(proj),
    );
    expect(res.exitCode).toBe(0);
    expect(res.applied).toEqual([]);
    expect(existsSync(proj)).toBe(true);
    expect(readFileSync(join(proj, 'important.txt'), 'utf8')).toBe('keep me');
    expect(existsSync(join(proj, 'SKILL.md'))).toBe(true);
  });

  it('refuses --local install when proj/.claude/skills symlinks outside proj, leaving outside untouched', async () => {
    mkdirSync(join(proj, '.claude'), { recursive: true });
    symlinkSync(outside, join(proj, '.claude', 'skills'));
    const logs: string[] = [];

    const res = await runSkill(
      { action: 'install', local: true, yes: true, agent: ['claude'], skills: ['build-on-aws'] },
      makeDeps(proj, logs),
    );
    expect(res.exitCode).toBe(1);
    expect(res.applied).toEqual([]);
    expect(logs.join('\n')).toMatch(/Refusing to traverse symlink/);
    expect(existsSync(join(outside, 'build-on-aws'))).toBe(false);
    expect(existsSync(join(outside, '.aistacks'))).toBe(false);
  });

  it('reports a foreign per-skill symlink as blocked without aborting other skills, and --force replaces only the symlink', async () => {
    const outsideSkill = join(outside, 'my-custom-aws');
    mkdirSync(outsideSkill, { recursive: true });
    writeFileSync(join(outsideSkill, 'SKILL.md'), '---\nname: my-custom-aws\n---\nkeep outside\n');

    const localSkills = join(proj, '.claude', 'skills');
    mkdirSync(localSkills, { recursive: true });
    symlinkSync(outsideSkill, join(localSkills, 'build-on-aws'));

    // Without --force: build-on-aws is blocked (exits 1), build-on-vercel still installs cleanly, outside untouched.
    const r1 = await runSkill(
      { action: 'install', local: true, yes: true, agent: ['claude'], skills: ['build-on-aws', 'build-on-vercel'] },
      makeDeps(proj),
    );
    expect(r1.exitCode).toBe(1);
    const awsEntry = r1.plan.find((e) => e.skill === 'build-on-aws');
    const vercelEntry = r1.plan.find((e) => e.skill === 'build-on-vercel');
    expect(awsEntry?.status).toBe('blocked');
    expect(vercelEntry?.status).toBe('create');
    expect(existsSync(join(localSkills, 'build-on-vercel', 'SKILL.md'))).toBe(true);
    expect(lstatSync(join(localSkills, 'build-on-aws')).isSymbolicLink()).toBe(true);
    expect(readFileSync(join(outsideSkill, 'SKILL.md'), 'utf8')).toContain('keep outside');

    // With --force: unlinks only the symlink and writes a real copy inside proj, leaving outsideSkill intact.
    const r2 = await runSkill(
      {
        action: 'install',
        local: true,
        yes: true,
        force: true,
        agent: ['claude'],
        skills: ['build-on-aws'],
      },
      makeDeps(proj),
    );
    expect(r2.exitCode).toBe(0);
    expect(lstatSync(join(localSkills, 'build-on-aws')).isSymbolicLink()).toBe(false);
    expect(readFileSync(join(localSkills, 'build-on-aws', 'SKILL.md'), 'utf8')).toContain('name: build-on-aws');
    expect(readFileSync(join(outsideSkill, 'SKILL.md'), 'utf8')).toContain('keep outside');
  });

  it('uninstall --local safely unlinks an owned per-skill symlink without following it or modifying the target', async () => {
    const outsideSkill = join(outside, 'shared-aws');
    mkdirSync(outsideSkill, { recursive: true });
    writeFileSync(join(outsideSkill, 'SKILL.md'), skillMd('build-on-aws'));
    writeFileSync(join(outsideSkill, 'sentinel.txt'), 'do not delete');

    const localSkills = join(proj, '.claude', 'skills');
    mkdirSync(join(localSkills, '.aistacks'), { recursive: true });
    symlinkSync(outsideSkill, join(localSkills, 'build-on-aws'));
    writeFileSync(
      join(localSkills, '.aistacks', 'installed.json'),
      JSON.stringify({ version: '0.1.0', mode: 'link', skills: [{ name: 'build-on-aws', family: 'providers' }] }),
    );

    const res = await runSkill(
      { action: 'uninstall', local: true, yes: true, agent: ['claude'], skills: ['build-on-aws'] },
      makeDeps(proj),
    );
    expect(res.exitCode).toBe(0);
    expect(res.applied).toHaveLength(1);
    expect(existsSync(join(localSkills, 'build-on-aws'))).toBe(false);
    // Target directory and files outside proj must remain completely intact.
    expect(existsSync(join(outsideSkill, 'SKILL.md'))).toBe(true);
    expect(readFileSync(join(outsideSkill, 'sentinel.txt'), 'utf8')).toBe('do not delete');
  });

  it('allows legitimate --local copy and link installs + uninstall, even when cwd itself is behind a symlink', async () => {
    const cwdLink = join(tmpRoot, 'proj-alias');
    symlinkSync(proj, cwdLink);

    // Copy install through symlinked cwd
    const rCopy = await runSkill(
      { action: 'install', local: true, yes: true, agent: ['claude'], skills: ['build-on-aws'] },
      makeDeps(cwdLink),
    );
    expect(rCopy.exitCode).toBe(0);
    expect(existsSync(join(proj, '.claude', 'skills', 'build-on-aws', 'SKILL.md'))).toBe(true);

    // Switch to --link mode (creates in-repo symlink)
    const rLink = await runSkill(
      { action: 'install', local: true, link: true, yes: true, agent: ['claude'], skills: ['build-on-aws'] },
      makeDeps(cwdLink),
    );
    expect(rLink.exitCode).toBe(0);
    expect(lstatSync(join(proj, '.claude', 'skills', 'build-on-aws')).isSymbolicLink()).toBe(true);
    expect(existsSync(join(proj, '.agents', 'skills', 'build-on-aws', 'SKILL.md'))).toBe(true);

    // Switch back to --copy mode (replaces in-repo symlink)
    const rCopyAgain = await runSkill(
      { action: 'install', local: true, copy: true, yes: true, agent: ['claude'], skills: ['build-on-aws'] },
      makeDeps(cwdLink),
    );
    expect(rCopyAgain.exitCode).toBe(0);
    expect(lstatSync(join(proj, '.claude', 'skills', 'build-on-aws')).isSymbolicLink()).toBe(false);

    // Uninstall cleanly
    const rUninstall = await runSkill(
      { action: 'uninstall', local: true, yes: true, agent: ['claude'] },
      makeDeps(cwdLink),
    );
    expect(rUninstall.exitCode).toBe(0);
    expect(existsSync(join(proj, '.claude', 'skills', 'build-on-aws'))).toBe(false);
  });
});
