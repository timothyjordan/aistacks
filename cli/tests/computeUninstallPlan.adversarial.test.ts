import { describe, it, expect, beforeEach } from 'vitest';
import { computeUninstallPlan } from '../src/skill/plan.ts';

// ---------------------------------------------------------------------------
// Minimal façade-shaped types (kept local to avoid importing implementation
// internals). These mirror the public façade in the request.
// ---------------------------------------------------------------------------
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

// ---------------------------------------------------------------------------
// In-memory Map-backed SkillFs.
//
// Files are stored by absolute path -> content. Directories are tracked
// implicitly by the set of file paths that live beneath them (plus explicit
// mkdirp markers). Symlinks are tracked in a separate map.
// ---------------------------------------------------------------------------
function normalize(p: string): string {
  // collapse repeated slashes, drop trailing slash (except root)
  const collapsed = p.replace(/\/+/g, '/');
  if (collapsed.length > 1 && collapsed.endsWith('/')) return collapsed.slice(0, -1);
  return collapsed;
}

function dirname(p: string): string {
  const n = normalize(p);
  const idx = n.lastIndexOf('/');
  if (idx <= 0) return '/';
  return n.slice(0, idx);
}

function ancestors(p: string): string[] {
  const out: string[] = [];
  let cur = normalize(p);
  while (true) {
    const parent = dirname(cur);
    if (parent === cur) break;
    out.push(parent);
    if (parent === '/') break;
    cur = parent;
  }
  return out;
}

function createMemFs(): SkillFs {
  const files = new Map<string, string>(); // path -> content
  const symlinks = new Map<string, string>(); // path -> target
  const dirs = new Set<string>(); // explicitly created dirs
  dirs.add('/');

  function isDir(p: string): boolean {
    const n = normalize(p);
    if (dirs.has(n)) return true;
    // implicit dir: any file or symlink lives under it
    const prefix = n === '/' ? '/' : n + '/';
    for (const f of files.keys()) if (f.startsWith(prefix)) return true;
    for (const s of symlinks.keys()) if (s.startsWith(prefix)) return true;
    return false;
  }

  return {
    exists(p: string): boolean {
      const n = normalize(p);
      if (files.has(n)) return true;
      if (symlinks.has(n)) {
        // follow symlink for the final existence check
        const target = symlinks.get(n)!;
        return this.exists(target);
      }
      return isDir(n);
    },
    lstatKind(p: string): EntryKind {
      const n = normalize(p);
      if (symlinks.has(n)) return 'symlink';
      if (files.has(n)) return 'file';
      if (isDir(n)) return 'dir';
      return 'none';
    },
    readText(p: string): string | null {
      const n = normalize(p);
      if (files.has(n)) return files.get(n)!;
      if (symlinks.has(n)) return this.readText(symlinks.get(n)!);
      return null;
    },
    readlink(p: string): string | null {
      const n = normalize(p);
      return symlinks.has(n) ? symlinks.get(n)! : null;
    },
    writeText(p: string, content: string): void {
      const n = normalize(p);
      symlinks.delete(n);
      for (const a of ancestors(n)) dirs.add(a);
      files.set(n, content);
    },
    mkdirp(dir: string): void {
      const n = normalize(dir);
      dirs.add(n);
      for (const a of ancestors(n)) dirs.add(a);
    },
    symlinkDir(target: string, linkPath: string): void {
      const n = normalize(linkPath);
      files.delete(n);
      for (const a of ancestors(n)) dirs.add(a);
      symlinks.set(n, normalize(target));
    },
    rm(p: string): void {
      const n = normalize(p);
      files.delete(n);
      symlinks.delete(n);
      dirs.delete(n);
      const prefix = n + '/';
      for (const f of [...files.keys()]) if (f.startsWith(prefix)) files.delete(f);
      for (const s of [...symlinks.keys()]) if (s.startsWith(prefix)) symlinks.delete(s);
      for (const d of [...dirs]) if (d.startsWith(prefix)) dirs.delete(d);
    },
    listDir(dir: string): string[] {
      const n = normalize(dir);
      const prefix = n === '/' ? '/' : n + '/';
      const names = new Set<string>();
      const collect = (key: string) => {
        if (!key.startsWith(prefix)) return;
        const rest = key.slice(prefix.length);
        const seg = rest.split('/')[0];
        if (seg) names.add(seg);
      };
      for (const f of files.keys()) collect(f);
      for (const s of symlinks.keys()) collect(s);
      for (const d of dirs) collect(d);
      return [...names];
    },
  };
}

// ---------------------------------------------------------------------------
// Test fixtures
// ---------------------------------------------------------------------------
const ctx: PathCtx = { home: '/home/u', cwd: '/proj', env: {} };

// A single fake agent whose global skills dir is deterministic.
function makeAgent(name: string, skillsDir: string): AgentEntry {
  return {
    name,
    label: `Agent ${name}`,
    detectDirs: () => [skillsDir],
    globalSkillsDir: () => skillsDir,
    localDir: `.${name}/skills`,
  };
}

const AGENT_A_DIR = '/home/u/.agentA/skills';
const AGENT_B_DIR = '/home/u/.agentB/skills';
const agentA = makeAgent('agentA', AGENT_A_DIR);
const agentB = makeAgent('agentB', AGENT_B_DIR);

interface ManifestSkill {
  name: string;
  family: string;
}

function writeManifest(
  fs: SkillFs,
  skillsDir: string,
  skills: ManifestSkill[],
  extra: { version?: string; mode?: string } = {},
): void {
  const manifest = {
    version: extra.version ?? '1.0.0',
    mode: extra.mode ?? 'copy',
    skills,
  };
  fs.writeText(`${skillsDir}/.aistacks/installed.json`, JSON.stringify(manifest, null, 2));
}

function frontmatter(name: string): string {
  return `---\nname: ${name}\ndescription: a skill\n---\n\n# ${name}\nbody\n`;
}

// Write an owned skill: SKILL.md whose frontmatter name matches the dir name.
function writeOwnedSkill(fs: SkillFs, skillsDir: string, name: string): void {
  fs.writeText(`${skillsDir}/${name}/SKILL.md`, frontmatter(name));
}

// Write a FOREIGN skill: SKILL.md frontmatter name differs from the requested name.
function writeForeignSkill(fs: SkillFs, skillsDir: string, dirName: string, foreignName: string): void {
  fs.writeText(`${skillsDir}/${dirName}/SKILL.md`, frontmatter(foreignName));
}

describe('computeUninstallPlan (adversarial)', () => {
  let fs: SkillFs;

  beforeEach(() => {
    fs = createMemFs();
  });

  it('yields a remove entry per manifest-listed skill whose on-disk SKILL.md name matches', () => {
    writeManifest(fs, AGENT_A_DIR, [
      { name: 'alpha', family: 'core' },
      { name: 'beta', family: 'core' },
    ]);
    writeOwnedSkill(fs, AGENT_A_DIR, 'alpha');
    writeOwnedSkill(fs, AGENT_A_DIR, 'beta');

    const plan = computeUninstallPlan({ scope: 'global', ctx, fs, agents: [agentA] });

    expect(plan).toHaveLength(2);
    for (const entry of plan) {
      expect(entry.op).toBe('remove');
    }
    const byPath = new Set(plan.map((e) => e.path));
    expect(byPath.has(`${AGENT_A_DIR}/alpha`)).toBe(true);
    expect(byPath.has(`${AGENT_A_DIR}/beta`)).toBe(true);
  });

  it("a remove entry's op is 'remove' and path is the installed skill directory", () => {
    writeManifest(fs, AGENT_A_DIR, [{ name: 'alpha', family: 'core' }]);
    writeOwnedSkill(fs, AGENT_A_DIR, 'alpha');

    const plan = computeUninstallPlan({ scope: 'global', ctx, fs, agents: [agentA] });

    expect(plan).toHaveLength(1);
    expect(plan[0]!.op).toBe('remove');
    expect(plan[0]!.path).toBe(`${AGENT_A_DIR}/alpha`);
  });

  it('CRITICAL: never yields a remove for a dir holding a FOREIGN SKILL.md, even when the manifest lists that name', () => {
    // Manifest claims we own 'alpha', but the dir now holds someone else's skill.
    writeManifest(fs, AGENT_A_DIR, [{ name: 'alpha', family: 'core' }]);
    writeForeignSkill(fs, AGENT_A_DIR, 'alpha', 'somebody-elses-skill');

    const plan = computeUninstallPlan({ scope: 'global', ctx, fs, agents: [agentA] });

    expect(plan.some((e) => e.path === `${AGENT_A_DIR}/alpha`)).toBe(false);
    expect(plan).toHaveLength(0);
  });

  it('removes the owned skills and skips the foreign one in a mixed manifest', () => {
    writeManifest(fs, AGENT_A_DIR, [
      { name: 'alpha', family: 'core' },
      { name: 'gamma', family: 'core' },
    ]);
    writeOwnedSkill(fs, AGENT_A_DIR, 'alpha');
    writeForeignSkill(fs, AGENT_A_DIR, 'gamma', 'not-gamma');

    const plan = computeUninstallPlan({ scope: 'global', ctx, fs, agents: [agentA] });

    expect(plan).toHaveLength(1);
    expect(plan[0]!.path).toBe(`${AGENT_A_DIR}/alpha`);
    expect(plan.some((e) => e.path === `${AGENT_A_DIR}/gamma`)).toBe(false);
  });

  it('missing manifest contributes no entries (and does not throw)', () => {
    // No manifest written for agentA at all; even a stray owned SKILL.md should
    // not be removed because nothing records it as installed.
    writeOwnedSkill(fs, AGENT_A_DIR, 'alpha');

    let plan: any;
    expect(() => {
      plan = computeUninstallPlan({ scope: 'global', ctx, fs, agents: [agentA] });
    }).not.toThrow();
    expect(plan).toEqual([]);
  });

  it('does not throw when a manifest-listed skill directory is entirely missing', () => {
    writeManifest(fs, AGENT_A_DIR, [{ name: 'ghost', family: 'core' }]);
    // No SKILL.md / dir for 'ghost'.

    let plan: any;
    expect(() => {
      plan = computeUninstallPlan({ scope: 'global', ctx, fs, agents: [agentA] });
    }).not.toThrow();
    // A missing dir cannot have a matching frontmatter name, so no remove.
    expect(plan.some((e: any) => e.path === `${AGENT_A_DIR}/ghost`)).toBe(false);
  });

  it('skills filter restricts removals to the named skills', () => {
    writeManifest(fs, AGENT_A_DIR, [
      { name: 'alpha', family: 'core' },
      { name: 'beta', family: 'core' },
    ]);
    writeOwnedSkill(fs, AGENT_A_DIR, 'alpha');
    writeOwnedSkill(fs, AGENT_A_DIR, 'beta');

    const plan = computeUninstallPlan({
      scope: 'global',
      ctx,
      fs,
      agents: [agentA],
      skills: ['alpha'],
    });

    expect(plan).toHaveLength(1);
    expect(plan[0]!.path).toBe(`${AGENT_A_DIR}/alpha`);
    expect(plan.some((e) => e.path === `${AGENT_A_DIR}/beta`)).toBe(false);
  });

  it('agents filter restricts which skills directories are scanned', () => {
    writeManifest(fs, AGENT_A_DIR, [{ name: 'alpha', family: 'core' }]);
    writeOwnedSkill(fs, AGENT_A_DIR, 'alpha');
    writeManifest(fs, AGENT_B_DIR, [{ name: 'beta', family: 'core' }]);
    writeOwnedSkill(fs, AGENT_B_DIR, 'beta');

    const plan = computeUninstallPlan({ scope: 'global', ctx, fs, agents: [agentA] });

    expect(plan).toHaveLength(1);
    expect(plan[0]!.path).toBe(`${AGENT_A_DIR}/alpha`);
    expect(plan.some((e) => e.path.startsWith(AGENT_B_DIR))).toBe(false);
  });

  it('scans both directories when both agents are provided', () => {
    writeManifest(fs, AGENT_A_DIR, [{ name: 'alpha', family: 'core' }]);
    writeOwnedSkill(fs, AGENT_A_DIR, 'alpha');
    writeManifest(fs, AGENT_B_DIR, [{ name: 'beta', family: 'core' }]);
    writeOwnedSkill(fs, AGENT_B_DIR, 'beta');

    const plan = computeUninstallPlan({ scope: 'global', ctx, fs, agents: [agentA, agentB] });

    const paths = new Set(plan.map((e) => e.path));
    expect(paths.has(`${AGENT_A_DIR}/alpha`)).toBe(true);
    expect(paths.has(`${AGENT_B_DIR}/beta`)).toBe(true);
    expect(plan).toHaveLength(2);
  });

  it('is pure: does not mutate the fs (no writes/removes performed)', () => {
    writeManifest(fs, AGENT_A_DIR, [{ name: 'alpha', family: 'core' }]);
    writeOwnedSkill(fs, AGENT_A_DIR, 'alpha');

    const before = fs.readText(`${AGENT_A_DIR}/alpha/SKILL.md`);
    const manifestBefore = fs.readText(`${AGENT_A_DIR}/.aistacks/installed.json`);

    computeUninstallPlan({ scope: 'global', ctx, fs, agents: [agentA] });

    // The skill and manifest must still be present and unchanged: the planner
    // only computes, it must not perform the removal itself.
    expect(fs.exists(`${AGENT_A_DIR}/alpha/SKILL.md`)).toBe(true);
    expect(fs.readText(`${AGENT_A_DIR}/alpha/SKILL.md`)).toBe(before);
    expect(fs.readText(`${AGENT_A_DIR}/.aistacks/installed.json`)).toBe(manifestBefore);
  });

  it('is pure: returns the same result when invoked twice on an unchanged fs', () => {
    writeManifest(fs, AGENT_A_DIR, [
      { name: 'alpha', family: 'core' },
      { name: 'beta', family: 'core' },
    ]);
    writeOwnedSkill(fs, AGENT_A_DIR, 'alpha');
    writeOwnedSkill(fs, AGENT_A_DIR, 'beta');

    const first = computeUninstallPlan({ scope: 'global', ctx, fs, agents: [agentA] });
    const second = computeUninstallPlan({ scope: 'global', ctx, fs, agents: [agentA] });

    const norm = (p: typeof first) =>
      [...p]
        .map((e) => ({ op: e.op, path: e.path, skill: e.skill }))
        .sort((a, b) => a.path.localeCompare(b.path));
    expect(norm(first)).toEqual(norm(second));
  });
});
