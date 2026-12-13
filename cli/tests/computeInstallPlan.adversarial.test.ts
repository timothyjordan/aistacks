import { describe, it, expect, beforeEach } from 'vitest';
import { computeInstallPlan } from '../src/skill/plan.ts';

// ---------------------------------------------------------------------------
// Types (mirrored from the façade so the test compiles independently of impl).
// ---------------------------------------------------------------------------
type SkillMode = 'copy' | 'link';
type SkillScope = 'global' | 'local';
type EntryKind = 'file' | 'dir' | 'symlink' | 'none';

interface PathCtx {
  home: string;
  cwd: string;
  env: Record<string, string | undefined>;
}

interface SkillFs {
  exists(p: string): boolean;
  lstatKind(p: string): EntryKind;
  readText(p: string): string | null;
  readlink(p: string): string | null;
  writeText(p: string, content: string): void;
  mkdirp(dir: string): void;
  symlinkDir(target: string, linkPath: string): void;
  rm(p: string): void;
  listDir(dir: string): string[];
}

interface AgentEntry {
  name: string;
  label: string;
  detectDirs(ctx: PathCtx): string[];
  globalSkillsDir(ctx: PathCtx): string;
  localDir: string;
}

interface CatalogSkill {
  family: any;
  name: string;
  description: string;
  path: string;
}

interface PlanEntry {
  skill: string;
  family: any;
  agent: string;
  label: string;
  op: 'write' | 'symlink' | 'noop' | 'remove';
  path: string;
  linkTarget?: string;
  sourceText?: string;
  status: 'create' | 'update' | 'up-to-date' | 'blocked';
  reason?: string;
}

interface InstallPlanInput {
  agents: AgentEntry[];
  mode: SkillMode;
  scope: SkillScope;
  ctx: PathCtx;
  fs: SkillFs;
  skills: CatalogSkill[];
  force: boolean;
}

// ---------------------------------------------------------------------------
// In-memory SkillFs (Map-backed). Tracks files (text), symlinks (target) and
// implicitly the dirs that contain them. We record every mutation so we can
// assert purity (computeInstallPlan must perform NO writes).
// ---------------------------------------------------------------------------
interface MutationLog {
  writes: Array<{ path: string; content: string }>;
  mkdirs: string[];
  symlinks: Array<{ target: string; linkPath: string }>;
  removes: string[];
}

function normalize(p: string): string {
  // Collapse duplicate slashes, drop trailing slash (except root).
  const collapsed = p.replace(/\/+/g, '/');
  return collapsed.length > 1 ? collapsed.replace(/\/$/, '') : collapsed;
}

function parent(p: string): string {
  const n = normalize(p);
  const idx = n.lastIndexOf('/');
  if (idx <= 0) return '/';
  return n.slice(0, idx);
}

function makeFs() {
  const files = new Map<string, string>(); // path -> text content
  const links = new Map<string, string>(); // linkPath -> target
  const dirs = new Set<string>(['/']);

  const log: MutationLog = { writes: [], mkdirs: [], symlinks: [], removes: [] };

  function addDirChain(dir: string) {
    let cur = normalize(dir);
    while (cur && cur !== '/' && !dirs.has(cur)) {
      dirs.add(cur);
      cur = parent(cur);
    }
  }

  const fs: SkillFs = {
    exists(p: string): boolean {
      const n = normalize(p);
      // following symlinks for the final check
      if (links.has(n)) {
        const tgt = normalize(links.get(n)!);
        return files.has(tgt) || dirs.has(tgt) || links.has(tgt);
      }
      return files.has(n) || dirs.has(n);
    },
    lstatKind(p: string): EntryKind {
      const n = normalize(p);
      if (links.has(n)) return 'symlink';
      if (files.has(n)) return 'file';
      if (dirs.has(n)) return 'dir';
      return 'none';
    },
    readText(p: string): string | null {
      const n = normalize(p);
      if (links.has(n)) {
        const tgt = normalize(links.get(n)!);
        return files.has(tgt) ? files.get(tgt)! : null;
      }
      return files.has(n) ? files.get(n)! : null;
    },
    readlink(p: string): string | null {
      const n = normalize(p);
      return links.has(n) ? links.get(n)! : null;
    },
    writeText(p: string, content: string): void {
      const n = normalize(p);
      log.writes.push({ path: n, content });
      links.delete(n);
      addDirChain(parent(n));
      files.set(n, content);
    },
    mkdirp(dir: string): void {
      const n = normalize(dir);
      log.mkdirs.push(n);
      addDirChain(n);
    },
    symlinkDir(target: string, linkPath: string): void {
      const n = normalize(linkPath);
      log.symlinks.push({ target: normalize(target), linkPath: n });
      files.delete(n);
      addDirChain(parent(n));
      links.set(n, normalize(target));
    },
    rm(p: string): void {
      const n = normalize(p);
      log.removes.push(n);
      files.delete(n);
      links.delete(n);
      dirs.delete(n);
    },
    listDir(dir: string): string[] {
      const n = normalize(dir);
      if (!dirs.has(n)) return [];
      const out = new Set<string>();
      const prefix = n === '/' ? '/' : n + '/';
      const consider = (full: string) => {
        if (!full.startsWith(prefix)) return;
        const rest = full.slice(prefix.length);
        if (rest.length === 0) return;
        const seg = rest.split('/')[0];
        if (seg) out.add(seg);
      };
      for (const k of files.keys()) consider(k);
      for (const k of links.keys()) consider(k);
      for (const k of dirs.keys()) consider(k);
      return [...out];
    },
  };

  // Test helper: pre-plant a regular file directly (no mutation log entry).
  function plant(p: string, content: string) {
    const n = normalize(p);
    addDirChain(parent(n));
    files.set(n, content);
  }
  function plantDir(p: string) {
    addDirChain(normalize(p));
  }

  return { fs, log, plant, plantDir };
}

// ---------------------------------------------------------------------------
// Fake agents. Each agent declares a global skills dir under the fake home and
// a relative local dir. Two agents can be made to SHARE a skills dir so we can
// assert grouping (one plan entry per directory, not per agent).
// ---------------------------------------------------------------------------
function makeAgent(opts: {
  name: string;
  label: string;
  globalDir: string;
  localDir: string;
}): AgentEntry {
  return {
    name: opts.name,
    label: opts.label,
    detectDirs: () => [],
    globalSkillsDir: () => opts.globalDir,
    localDir: opts.localDir,
  };
}

const CTX: PathCtx = { home: '/home/u', cwd: '/proj', env: {} };

// ---------------------------------------------------------------------------
// Catalog skills. Their source SKILL.md text is planted in the fs at `path`.
// ---------------------------------------------------------------------------
function frontmatter(name: string, body = 'body'): string {
  return `---\nname: ${name}\ndescription: d\n---\n${body}\n`;
}

function makeSkill(name: string, family = 'core'): CatalogSkill {
  return {
    family: family as any,
    name,
    description: 'desc ' + name,
    path: `/bundle/skills/${family}/${name}/SKILL.md`,
  };
}

// Plant the source text for a catalog skill so the planner can read it.
function plantSource(plant: (p: string, c: string) => void, skill: CatalogSkill): string {
  const text = frontmatter(skill.name);
  plant(skill.path, text);
  return text;
}

// ---------------------------------------------------------------------------

describe('computeInstallPlan (adversarial, spec-driven)', () => {
  let env: ReturnType<typeof makeFs>;
  beforeEach(() => {
    env = makeFs();
  });

  it('returns [] for empty skills and writes nothing', () => {
    const agent = makeAgent({
      name: 'a',
      label: 'A',
      globalDir: '/home/u/.a/skills',
      localDir: '.a/skills',
    });
    const out = computeInstallPlan({
      agents: [agent],
      mode: 'copy',
      scope: 'global',
      ctx: CTX,
      fs: env.fs,
      skills: [],
      force: false,
    });
    expect(out).toEqual([]);
    expect(env.log.writes).toHaveLength(0);
    expect(env.log.symlinks).toHaveLength(0);
  });

  it('copy mode: create when nothing exists, path is <skillsDir>/<name>/SKILL.md, op write, carries sourceText', () => {
    const agent = makeAgent({
      name: 'a',
      label: 'Agent A',
      globalDir: '/home/u/.a/skills',
      localDir: '.a/skills',
    });
    const skill = makeSkill('alpha');
    const src = plantSource(env.plant, skill);

    const out = computeInstallPlan({
      agents: [agent],
      mode: 'copy',
      scope: 'global',
      ctx: CTX,
      fs: env.fs,
      skills: [skill],
      force: false,
    });

    const writes = out.filter((e) => e.op === 'write');
    expect(writes).toHaveLength(1);
    const e = writes[0]!;
    expect(e.path).toBe('/home/u/.a/skills/alpha/SKILL.md');
    expect(e.status).toBe('create');
    expect(e.skill).toBe('alpha');
    expect(e.sourceText).toBe(src);
    // pure
    expect(env.log.writes).toHaveLength(0);
    expect(env.log.symlinks).toHaveLength(0);
    expect(env.log.removes).toHaveLength(0);
  });

  it('copy mode: up-to-date when identical content already present (op not applied / noop write)', () => {
    const agent = makeAgent({
      name: 'a',
      label: 'A',
      globalDir: '/home/u/.a/skills',
      localDir: '.a/skills',
    });
    const skill = makeSkill('alpha');
    const src = plantSource(env.plant, skill);
    // pre-plant identical content at the target
    env.plant('/home/u/.a/skills/alpha/SKILL.md', src);

    const out = computeInstallPlan({
      agents: [agent],
      mode: 'copy',
      scope: 'global',
      ctx: CTX,
      fs: env.fs,
      skills: [skill],
      force: false,
    });

    const target = out.find(
      (e) => e.path === '/home/u/.a/skills/alpha/SKILL.md',
    );
    expect(target).toBeDefined();
    expect(target!.status).toBe('up-to-date');
    // up-to-date represents no change: writes are never applied here
    expect(env.log.writes).toHaveLength(0);
  });

  it('copy mode: update when our skill exists but content differs (stale)', () => {
    const agent = makeAgent({
      name: 'a',
      label: 'A',
      globalDir: '/home/u/.a/skills',
      localDir: '.a/skills',
    });
    const skill = makeSkill('alpha');
    plantSource(env.plant, skill);
    // pre-plant SAME name in frontmatter but DIFFERENT body => stale, ours.
    env.plant(
      '/home/u/.a/skills/alpha/SKILL.md',
      frontmatter('alpha', 'OLD STALE BODY'),
    );

    const out = computeInstallPlan({
      agents: [agent],
      mode: 'copy',
      scope: 'global',
      ctx: CTX,
      fs: env.fs,
      skills: [skill],
      force: false,
    });

    const target = out.find(
      (e) => e.path === '/home/u/.a/skills/alpha/SKILL.md',
    );
    expect(target).toBeDefined();
    expect(target!.status).toBe('update');
    expect(target!.op).toBe('write');
  });

  it('copy mode: blocked when a FOREIGN SKILL.md (different frontmatter name) is present and force=false', () => {
    const agent = makeAgent({
      name: 'a',
      label: 'A',
      globalDir: '/home/u/.a/skills',
      localDir: '.a/skills',
    });
    const skill = makeSkill('alpha');
    plantSource(env.plant, skill);
    // FOREIGN: a SKILL.md whose frontmatter name is something else.
    env.plant(
      '/home/u/.a/skills/alpha/SKILL.md',
      frontmatter('someone-elses-skill', 'foreign'),
    );

    const out = computeInstallPlan({
      agents: [agent],
      mode: 'copy',
      scope: 'global',
      ctx: CTX,
      fs: env.fs,
      skills: [skill],
      force: false,
    });

    const target = out.find(
      (e) => e.path === '/home/u/.a/skills/alpha/SKILL.md',
    );
    expect(target).toBeDefined();
    expect(target!.status).toBe('blocked');
    // must NOT plan a destructive write over a foreign file
    expect(target!.op).not.toBe('write');
    expect(env.log.writes).toHaveLength(0);
  });

  it('copy mode: force=true turns a would-be-blocked foreign target into a write/update (never blocked)', () => {
    const agent = makeAgent({
      name: 'a',
      label: 'A',
      globalDir: '/home/u/.a/skills',
      localDir: '.a/skills',
    });
    const skill = makeSkill('alpha');
    const src = plantSource(env.plant, skill);
    env.plant(
      '/home/u/.a/skills/alpha/SKILL.md',
      frontmatter('someone-elses-skill', 'foreign'),
    );

    const out = computeInstallPlan({
      agents: [agent],
      mode: 'copy',
      scope: 'global',
      ctx: CTX,
      fs: env.fs,
      skills: [skill],
      force: true,
    });

    const target = out.find(
      (e) => e.path === '/home/u/.a/skills/alpha/SKILL.md',
    );
    expect(target).toBeDefined();
    expect(target!.status).not.toBe('blocked');
    expect(['update', 'create']).toContain(target!.status);
    expect(target!.op).toBe('write');
    expect(target!.sourceText).toBe(src);
  });

  it('must not emit blocked for a target that already holds our own up-to-date skill', () => {
    const agent = makeAgent({
      name: 'a',
      label: 'A',
      globalDir: '/home/u/.a/skills',
      localDir: '.a/skills',
    });
    const skill = makeSkill('alpha');
    const src = plantSource(env.plant, skill);
    env.plant('/home/u/.a/skills/alpha/SKILL.md', src);

    const out = computeInstallPlan({
      agents: [agent],
      mode: 'copy',
      scope: 'global',
      ctx: CTX,
      fs: env.fs,
      skills: [skill],
      force: false,
    });

    const target = out.find(
      (e) => e.path === '/home/u/.a/skills/alpha/SKILL.md',
    );
    expect(target!.status).not.toBe('blocked');
    expect(target!.status).toBe('up-to-date');
  });

  it('agents sharing one skills dir are grouped: a skill is planned once per directory, not once per agent', () => {
    const shared = '/home/u/.shared/skills';
    const a1 = makeAgent({
      name: 'a1',
      label: 'A1',
      globalDir: shared,
      localDir: '.shared/skills',
    });
    const a2 = makeAgent({
      name: 'a2',
      label: 'A2',
      globalDir: shared,
      localDir: '.shared/skills',
    });
    const skill = makeSkill('alpha');
    plantSource(env.plant, skill);

    const out = computeInstallPlan({
      agents: [a1, a2],
      mode: 'copy',
      scope: 'global',
      ctx: CTX,
      fs: env.fs,
      skills: [skill],
      force: false,
    });

    const writesForTarget = out.filter(
      (e) => e.path === `${shared}/alpha/SKILL.md`,
    );
    expect(writesForTarget).toHaveLength(1);
  });

  it('distinct skills dirs get their own copy entry per directory', () => {
    const a1 = makeAgent({
      name: 'a1',
      label: 'A1',
      globalDir: '/home/u/.a1/skills',
      localDir: '.a1/skills',
    });
    const a2 = makeAgent({
      name: 'a2',
      label: 'A2',
      globalDir: '/home/u/.a2/skills',
      localDir: '.a2/skills',
    });
    const skill = makeSkill('alpha');
    plantSource(env.plant, skill);

    const out = computeInstallPlan({
      agents: [a1, a2],
      mode: 'copy',
      scope: 'global',
      ctx: CTX,
      fs: env.fs,
      skills: [skill],
      force: false,
    });

    const paths = out
      .filter((e) => e.op === 'write')
      .map((e) => e.path)
      .sort();
    expect(paths).toEqual(
      ['/home/u/.a1/skills/alpha/SKILL.md', '/home/u/.a2/skills/alpha/SKILL.md'].sort(),
    );
  });

  it('link mode: one shared write per skill plus a per-agent-dir symlink whose linkTarget is the shared skill dir', () => {
    const a1 = makeAgent({
      name: 'a1',
      label: 'A1',
      globalDir: '/home/u/.a1/skills',
      localDir: '.a1/skills',
    });
    const a2 = makeAgent({
      name: 'a2',
      label: 'A2',
      globalDir: '/home/u/.a2/skills',
      localDir: '.a2/skills',
    });
    const skill = makeSkill('alpha');
    const src = plantSource(env.plant, skill);

    const out = computeInstallPlan({
      agents: [a1, a2],
      mode: 'link',
      scope: 'global',
      ctx: CTX,
      fs: env.fs,
      skills: [skill],
      force: false,
    });

    // Exactly one shared write per skill, carrying sourceText.
    const writes = out.filter((e) => e.op === 'write');
    expect(writes).toHaveLength(1);
    const shared = writes[0]!;
    expect(shared.sourceText).toBe(src);
    // shared copy lives under a shared .agents/skills dir, ends in /alpha/SKILL.md
    expect(shared.path.endsWith('/alpha/SKILL.md')).toBe(true);
    // the shared skill dir is the SKILL.md's parent dir
    const sharedSkillDir = parent(shared.path);
    expect(sharedSkillDir.endsWith('/alpha')).toBe(true);

    // One symlink per agent dir, path = <agentSkillsDir>/<name>, target = shared skill dir.
    const symlinks = out.filter((e) => e.op === 'symlink');
    expect(symlinks).toHaveLength(2);
    const byPath = new Map(symlinks.map((s) => [s.path, s]));
    expect(byPath.has('/home/u/.a1/skills/alpha')).toBe(true);
    expect(byPath.has('/home/u/.a2/skills/alpha')).toBe(true);
    for (const s of symlinks) {
      expect(s.linkTarget).toBe(sharedSkillDir);
    }

    // pure: no actual writes/symlinks executed
    expect(env.log.writes).toHaveLength(0);
    expect(env.log.symlinks).toHaveLength(0);
  });

  it('link mode: agents sharing a dir get one symlink entry for that dir', () => {
    const shared = '/home/u/.shared/skills';
    const a1 = makeAgent({
      name: 'a1',
      label: 'A1',
      globalDir: shared,
      localDir: '.shared/skills',
    });
    const a2 = makeAgent({
      name: 'a2',
      label: 'A2',
      globalDir: shared,
      localDir: '.shared/skills',
    });
    const skill = makeSkill('alpha');
    plantSource(env.plant, skill);

    const out = computeInstallPlan({
      agents: [a1, a2],
      mode: 'link',
      scope: 'global',
      ctx: CTX,
      fs: env.fs,
      skills: [skill],
      force: false,
    });

    const symlinksForDir = out.filter(
      (e) => e.op === 'symlink' && e.path === `${shared}/alpha`,
    );
    expect(symlinksForDir).toHaveLength(1);
  });

  it('plans an entry covering every selected skill for the agent directory', () => {
    const agent = makeAgent({
      name: 'a',
      label: 'A',
      globalDir: '/home/u/.a/skills',
      localDir: '.a/skills',
    });
    const s1 = makeSkill('alpha');
    const s2 = makeSkill('beta');
    plantSource(env.plant, s1);
    plantSource(env.plant, s2);

    const out = computeInstallPlan({
      agents: [agent],
      mode: 'copy',
      scope: 'global',
      ctx: CTX,
      fs: env.fs,
      skills: [s1, s2],
      force: false,
    });

    const skills = new Set(
      out.filter((e) => e.op === 'write').map((e) => e.skill),
    );
    expect(skills).toEqual(new Set(['alpha', 'beta']));
    const paths = out.filter((e) => e.op === 'write').map((e) => e.path).sort();
    expect(paths).toEqual(
      [
        '/home/u/.a/skills/alpha/SKILL.md',
        '/home/u/.a/skills/beta/SKILL.md',
      ].sort(),
    );
  });

  it('does not throw and remains pure when targets are entirely missing (common create case)', () => {
    const agent = makeAgent({
      name: 'a',
      label: 'A',
      globalDir: '/home/u/.a/skills',
      localDir: '.a/skills',
    });
    const skill = makeSkill('alpha');
    plantSource(env.plant, skill);

    expect(() =>
      computeInstallPlan({
        agents: [agent],
        mode: 'copy',
        scope: 'global',
        ctx: CTX,
        fs: env.fs,
        skills: [skill],
        force: false,
      }),
    ).not.toThrow();

    expect(env.log.writes).toHaveLength(0);
    expect(env.log.symlinks).toHaveLength(0);
    expect(env.log.removes).toHaveLength(0);
  });

  it('link mode: blocks a foreign symlink at agent skill dir when force=false, allows replacement when force=true', () => {
    const agent = makeAgent({
      name: 'a',
      label: 'A',
      globalDir: '/home/u/.a/skills',
      localDir: '.a/skills',
    });
    const skill = makeSkill('alpha');
    plantSource(env.plant, skill);
    // Plant a foreign target and symlink agent's skill dir to it.
    env.plant('/home/u/custom/my-alpha/SKILL.md', frontmatter('someone-elses-skill', 'foreign'));
    env.fs.symlinkDir('/home/u/custom/my-alpha', '/home/u/.a/skills/alpha');
    env.log.symlinks.length = 0;

    const blockedPlan = computeInstallPlan({
      agents: [agent],
      mode: 'link',
      scope: 'global',
      ctx: CTX,
      fs: env.fs,
      skills: [skill],
      force: false,
    });
    const agentEntry = blockedPlan.find((e) => e.path === '/home/u/.a/skills/alpha');
    expect(agentEntry).toBeDefined();
    expect(agentEntry!.status).toBe('blocked');
    expect(agentEntry!.op).toBe('noop');
    expect(agentEntry!.reason).toContain('foreign symlink');

    const forcedPlan = computeInstallPlan({
      agents: [agent],
      mode: 'link',
      scope: 'global',
      ctx: CTX,
      fs: env.fs,
      skills: [skill],
      force: true,
    });
    const forcedEntry = forcedPlan.find((e) => e.path === '/home/u/.a/skills/alpha');
    expect(forcedEntry).toBeDefined();
    expect(forcedEntry!.status).toBe('update');
    expect(forcedEntry!.op).toBe('symlink');
  });

  it('link mode: when shared target is blocked, all dependent per-agent entries (including shared-dir agents) are blocked', () => {
    const a1 = makeAgent({
      name: 'a1',
      label: 'A1',
      globalDir: '/home/u/.a1/skills',
      localDir: '.a1/skills',
    });
    const sharedAgent = makeAgent({
      name: 'shared-agent',
      label: 'Shared Agent',
      globalDir: '/home/u/.agents/skills',
      localDir: '.agents/skills',
    });
    const skill = makeSkill('alpha');
    plantSource(env.plant, skill);
    // Plant a foreign SKILL.md in the shared skills directory.
    env.plant(
      '/home/u/.agents/skills/alpha/SKILL.md',
      frontmatter('someone-elses-skill', 'foreign'),
    );

    const plan = computeInstallPlan({
      agents: [a1, sharedAgent],
      mode: 'link',
      scope: 'global',
      ctx: CTX,
      fs: env.fs,
      skills: [skill],
      force: false,
    });

    expect(plan).toHaveLength(3);
    for (const entry of plan) {
      expect(entry.status).toBe('blocked');
      expect(entry.op).toBe('noop');
    }
    expect(plan.filter((e) => e.op === 'symlink')).toHaveLength(0);
  });

  it('copy mode: blocks when a regular file sits at skillDir and force=false, allows write when force=true', () => {
    const agent = makeAgent({
      name: 'a',
      label: 'A',
      globalDir: '/home/u/.a/skills',
      localDir: '.a/skills',
    });
    const skill = makeSkill('alpha');
    plantSource(env.plant, skill);
    // Plant a regular file at the skillDir path itself.
    env.plant('/home/u/.a/skills/alpha', 'not a directory');

    const blocked = computeInstallPlan({
      agents: [agent],
      mode: 'copy',
      scope: 'global',
      ctx: CTX,
      fs: env.fs,
      skills: [skill],
      force: false,
    });
    expect(blocked[0]!.status).toBe('blocked');
    expect(blocked[0]!.op).toBe('noop');

    const forced = computeInstallPlan({
      agents: [agent],
      mode: 'copy',
      scope: 'global',
      ctx: CTX,
      fs: env.fs,
      skills: [skill],
      force: true,
    });
    expect(forced[0]!.status).toBe('update');
    expect(forced[0]!.op).toBe('write');
  });

  it('throws when a catalog skill source SKILL.md cannot be read (never silently plans 0-byte writes)', () => {
    const agent = makeAgent({
      name: 'a',
      label: 'A',
      globalDir: '/home/u/.a/skills',
      localDir: '.a/skills',
    });
    const missingSkill = makeSkill('missing-source');

    expect(() =>
      computeInstallPlan({
        agents: [agent],
        mode: 'copy',
        scope: 'global',
        ctx: CTX,
        fs: env.fs,
        skills: [missingSkill],
        force: false,
      }),
    ).toThrow(/Unable to read source skill "missing-source"/);
  });
});
