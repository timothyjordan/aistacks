import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { computeInstallPlan, skillsDirFor, type PlanEntry, type InstallPlanInput } from '../src/skill/plan.ts';
import type { AgentEntry, PathCtx } from '../src/skill/registry.ts';
import type { SkillFs, EntryKind } from '../src/skill/fsFacade.ts';
import type { CatalogSkill } from '../src/skill/catalog.ts';

// ---------------------------------------------------------------------------
// Test doubles (built only from the façade contract, never the implementation).
// ---------------------------------------------------------------------------

/** Normalize a path: collapse duplicate slashes (keep it dumb but stable). */
function norm(p: string): string {
  return p.replace(/\/+/g, '/');
}

/** Parent directory of a path. */
function dirname(p: string): string {
  const n = norm(p);
  const idx = n.lastIndexOf('/');
  if (idx <= 0) return '/';
  return n.slice(0, idx);
}

/**
 * A Map-backed in-memory SkillFs.
 *
 * Files live in `files` (path -> content). Symlinks live in `links`
 * (linkPath -> absolute target). Directories are implied by their children and
 * tracked explicitly in `dirs` so `exists`/`lstatKind` can answer for empty
 * dirs created via mkdirp.
 */
class FakeFs implements SkillFs {
  files = new Map<string, string>();
  links = new Map<string, string>();
  dirs = new Set<string>();

  private ensureParents(p: string): void {
    let d = dirname(p);
    while (d && d !== '/' && !this.dirs.has(d)) {
      this.dirs.add(d);
      const next = dirname(d);
      if (next === d) break;
      d = next;
    }
  }

  exists(p: string): boolean {
    const n = norm(p);
    if (this.files.has(n)) return true;
    if (this.dirs.has(n)) return true;
    // following symlinks for the final check
    if (this.links.has(n)) {
      const target = this.links.get(n)!;
      return this.exists(target);
    }
    return false;
  }

  lstatKind(p: string): EntryKind {
    const n = norm(p);
    if (this.links.has(n)) return 'symlink';
    if (this.files.has(n)) return 'file';
    if (this.dirs.has(n)) return 'dir';
    return 'none';
  }

  readText(p: string): string | null {
    const n = norm(p);
    if (this.files.has(n)) return this.files.get(n)!;
    if (this.links.has(n)) return this.readText(this.links.get(n)!);
    return null;
  }

  readlink(p: string): string | null {
    const n = norm(p);
    return this.links.has(n) ? this.links.get(n)! : null;
  }

  writeText(p: string, content: string): void {
    const n = norm(p);
    this.links.delete(n);
    this.ensureParents(n);
    this.files.set(n, content);
  }

  mkdirp(dir: string): void {
    const n = norm(dir);
    this.ensureParents(n);
    this.dirs.add(n);
  }

  symlinkDir(target: string, linkPath: string): void {
    const n = norm(linkPath);
    this.files.delete(n);
    this.dirs.delete(n);
    this.ensureParents(n);
    this.links.set(n, norm(target));
  }

  rm(p: string): void {
    const n = norm(p);
    this.files.delete(n);
    this.links.delete(n);
    this.dirs.delete(n);
    for (const k of [...this.files.keys()]) {
      if (k.startsWith(n + '/')) this.files.delete(k);
    }
    for (const k of [...this.links.keys()]) {
      if (k.startsWith(n + '/')) this.links.delete(k);
    }
    for (const k of [...this.dirs]) {
      if (k.startsWith(n + '/')) this.dirs.delete(k);
    }
  }

  listDir(dir: string): string[] {
    const n = norm(dir);
    const out = new Set<string>();
    const prefix = n.endsWith('/') ? n : n + '/';
    const collect = (path: string) => {
      if (!path.startsWith(prefix)) return;
      const rest = path.slice(prefix.length);
      const name = rest.split('/')[0];
      if (name) out.add(name);
    };
    for (const k of this.files.keys()) collect(k);
    for (const k of this.links.keys()) collect(k);
    for (const k of this.dirs) collect(k);
    return [...out];
  }
}

const FAMILY = 'core' as unknown as CatalogSkill['family'];

/** A minimal fake AgentEntry per the façade. */
function makeAgent(name: string, baseDir: string): AgentEntry {
  return {
    name,
    label: name + ' Label',
    detectDirs: () => [baseDir],
    globalSkillsDir: () => norm(baseDir + '/skills'),
    localDir: '.' + name + '/skills',
  };
}

const CTX: PathCtx = { home: '/home/u', cwd: '/proj', env: {} };

/** Build SKILL.md frontmatter text for a skill with the given name. */
function skillText(name: string, body = 'content'): string {
  return `---\nname: ${name}\ndescription: ${name} desc\n---\n${body}\n`;
}

/**
 * Build a CatalogSkill and plant its source text in `fs` at its path.
 * Source paths are kept well away from any agent skills dir.
 */
function makeSkill(fs: FakeFs, name: string, body = 'content'): CatalogSkill {
  const path = norm(`/src/skills/${name}/SKILL.md`);
  fs.writeText(path, skillText(name, body));
  return { family: FAMILY, name, description: name + ' desc', path };
}

interface Built {
  fs: FakeFs;
  agent: AgentEntry;
  skills: CatalogSkill[];
  skillsDir: string;
}

/** Set up a single-agent install scenario with N distinct skills. */
function buildScenario(skillNames: string[]): Built {
  const fs = new FakeFs();
  const agent = makeAgent('claude', '/home/u/.claude');
  const skills = skillNames.map((n) => makeSkill(fs, n));
  const skillsDir = skillsDirFor(agent, 'global', CTX);
  return { fs, agent, skills, skillsDir };
}

function runPlan(b: Built, force: boolean): PlanEntry[] {
  const input: InstallPlanInput = {
    agents: [b.agent],
    mode: 'copy',
    scope: 'global',
    ctx: CTX,
    fs: b.fs,
    skills: b.skills,
    force,
  };
  return computeInstallPlan(input);
}

// Distinct, fs-safe skill names.
const skillNameArb = fc
  .stringMatching(/^[a-z][a-z0-9-]{0,11}$/)
  .filter((s) => s.length > 0);

const skillNamesArb = fc
  .uniqueArray(skillNameArb, { minLength: 1, maxLength: 5 })
  .map((arr) => [...new Set(arr)]);

const ASSERT_OPTS = { seed: 42, numRuns: 100 } as const;

// ---------------------------------------------------------------------------
// Properties
// ---------------------------------------------------------------------------

describe('computeInstallPlan (property)', () => {
  it('empty target fs: every selected skill yields a create at <skillsDir>/<name>/SKILL.md (copy mode)', () => {
    fc.assert(
      fc.property(skillNamesArb, (names) => {
        const b = buildScenario(names);
        const plan = runPlan(b, false);

        for (const name of names) {
          const expectedPath = norm(`${b.skillsDir}/${name}/SKILL.md`);
          const entry = plan.find(
            (e) => e.skill === name && e.path === expectedPath,
          );
          expect(entry, `entry for ${name} at ${expectedPath}`).toBeDefined();
          expect(entry!.op).toBe('write');
          expect(entry!.status).toBe('create');
        }
      }),
      ASSERT_OPTS,
    );
  });

  it('a write entry carries the source SKILL.md text in sourceText', () => {
    fc.assert(
      fc.property(skillNamesArb, (names) => {
        const b = buildScenario(names);
        const plan = runPlan(b, false);
        for (const e of plan) {
          if (e.op === 'write') {
            expect(e.sourceText).toBe(b.fs.readText(
              b.skills.find((s) => s.name === e.skill)!.path,
            ));
          }
        }
      }),
      ASSERT_OPTS,
    );
  });

  it('a planted foreign file always yields blocked when force=false', () => {
    fc.assert(
      fc.property(skillNamesArb, (names) => {
        const b = buildScenario(names);
        // Plant a foreign SKILL.md (frontmatter name differs) at every target.
        for (const name of names) {
          const target = norm(`${b.skillsDir}/${name}/SKILL.md`);
          b.fs.writeText(target, skillText('SOMEONE-ELSE', 'foreign body'));
        }
        const plan = runPlan(b, false);
        for (const name of names) {
          const target = norm(`${b.skillsDir}/${name}/SKILL.md`);
          const entry = plan.find(
            (e) => e.skill === name && e.path === target,
          );
          expect(entry, `entry for ${name}`).toBeDefined();
          expect(entry!.status).toBe('blocked');
        }
      }),
      ASSERT_OPTS,
    );
  });

  it('a planted foreign file is never blocked when force=true', () => {
    fc.assert(
      fc.property(skillNamesArb, (names) => {
        const b = buildScenario(names);
        for (const name of names) {
          const target = norm(`${b.skillsDir}/${name}/SKILL.md`);
          b.fs.writeText(target, skillText('SOMEONE-ELSE', 'foreign body'));
        }
        const plan = runPlan(b, true);
        for (const e of plan) {
          expect(e.status).not.toBe('blocked');
        }
      }),
      ASSERT_OPTS,
    );
  });

  it('no entry ever writes over a foreign file unless force is set', () => {
    fc.assert(
      fc.property(skillNamesArb, fc.boolean(), (names, force) => {
        const b = buildScenario(names);
        const foreignTargets = new Set<string>();
        for (const name of names) {
          const target = norm(`${b.skillsDir}/${name}/SKILL.md`);
          b.fs.writeText(target, skillText('SOMEONE-ELSE', 'foreign body'));
          foreignTargets.add(target);
        }
        const plan = runPlan(b, force);
        for (const e of plan) {
          if (!foreignTargets.has(e.path)) continue;
          if (e.op === 'write') {
            // A destructive write over a foreign file is only allowed with force.
            expect(force).toBe(true);
          }
        }
      }),
      ASSERT_OPTS,
    );
  });

  it('empty skills list returns []', () => {
    fc.assert(
      fc.property(fc.constant(null), () => {
        const fs = new FakeFs();
        const agent = makeAgent('claude', '/home/u/.claude');
        const plan = computeInstallPlan({
          agents: [agent],
          mode: 'copy',
          scope: 'global',
          ctx: CTX,
          fs,
          skills: [],
          force: false,
        });
        expect(plan).toEqual([]);
      }),
      ASSERT_OPTS,
    );
  });

  it('an existing identical SKILL.md is reported up-to-date, not blocked', () => {
    fc.assert(
      fc.property(skillNamesArb, (names) => {
        const b = buildScenario(names);
        // Plant OUR identical content at every target.
        for (const skill of b.skills) {
          const target = norm(`${b.skillsDir}/${skill.name}/SKILL.md`);
          b.fs.writeText(target, b.fs.readText(skill.path)!);
        }
        const plan = runPlan(b, false);
        for (const name of names) {
          const target = norm(`${b.skillsDir}/${name}/SKILL.md`);
          const entry = plan.find(
            (e) => e.skill === name && e.path === target,
          );
          expect(entry, `entry for ${name}`).toBeDefined();
          expect(entry!.status).toBe('up-to-date');
          expect(entry!.status).not.toBe('blocked');
        }
      }),
      ASSERT_OPTS,
    );
  });
});
