import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { computeUninstallPlan } from '../src/skill/plan.ts';

// ---------------------------------------------------------------------------
// Spec recap (from spec.md, NOT the implementation):
//  - Reads a per-directory manifest at <skillsDir>/.aistacks/installed.json.
//  - Yields a `remove` PlanEntry for each installed skill the manifest lists,
//    whose path is the installed skill directory.
//  - BEFORE yielding a remove, verifies the target dir's SKILL.md frontmatter
//    `name` matches the skill the manifest claims. A FOREIGN SKILL.md
//    (different frontmatter name) is NEVER yielded for removal, even if the
//    manifest still lists that name (stale manifest must not delete a foreigner).
//  - Missing manifest => no entries.
// ---------------------------------------------------------------------------

type EntryKind = 'file' | 'dir' | 'symlink' | 'none';

// A Map-backed in-memory SkillFs. Keys are absolute paths; values are file
// contents. We model a directory as existing if any key is the dir itself or
// is prefixed by `<dir>/`.
function makeFs(files: Map<string, string>) {
  const norm = (p: string) => p.replace(/\/+$/, '');

  const isDir = (p: string): boolean => {
    const d = norm(p);
    for (const k of files.keys()) {
      if (k === d) continue; // a file at this exact path is not a dir
      if (k.startsWith(d + '/')) return true;
    }
    return false;
  };

  const fs = {
    exists(p: string): boolean {
      const d = norm(p);
      return files.has(d) || isDir(d);
    },
    lstatKind(p: string): EntryKind {
      const d = norm(p);
      if (files.has(d)) return 'file';
      if (isDir(d)) return 'dir';
      return 'none';
    },
    readText(p: string): string | null {
      const d = norm(p);
      return files.has(d) ? (files.get(d) as string) : null;
    },
    readlink(_p: string): string | null {
      return null;
    },
    writeText(p: string, content: string): void {
      files.set(norm(p), content);
    },
    mkdirp(_dir: string): void {
      /* dirs are implicit in this model */
    },
    symlinkDir(_target: string, _linkPath: string): void {
      /* not exercised */
    },
    rm(p: string): void {
      const d = norm(p);
      files.delete(d);
      for (const k of [...files.keys()]) {
        if (k.startsWith(d + '/')) files.delete(k);
      }
    },
    listDir(dir: string): string[] {
      const d = norm(dir);
      const names = new Set<string>();
      for (const k of files.keys()) {
        if (k.startsWith(d + '/')) {
          const rest = k.slice(d.length + 1);
          const seg = rest.split('/')[0];
          if (seg) names.add(seg);
        }
      }
      return [...names];
    },
  };
  return fs;
}

// Minimal fake AgentEntry per the façade. A single agent whose global skills
// dir is a fixed, known location so the manifest/SKILL.md paths are predictable.
function makeAgent(skillsDir: string) {
  return {
    name: 'fake',
    label: 'Fake Agent',
    detectDirs: (_ctx: any) => [skillsDir],
    globalSkillsDir: (_ctx: any) => skillsDir,
    localDir: '.fake/skills',
  };
}

const CTX = { home: '/home/u', cwd: '/proj', env: {} as Record<string, string | undefined> };
const SKILLS_DIR = '/home/u/.fake/skills';
const MANIFEST_PATH = `${SKILLS_DIR}/.aistacks/installed.json`;

function skillMd(name: string): string {
  return `---\nname: ${name}\ndescription: a skill\n---\n\nbody\n`;
}

function writeManifest(
  files: Map<string, string>,
  skills: Array<{ name: string; family: string }>,
) {
  files.set(
    MANIFEST_PATH,
    JSON.stringify({ version: 1, mode: 'copy', skills }),
  );
}

// Arbitrary set of distinct skill names.
const skillNamesArb = fc
  .uniqueArray(
    fc.stringMatching(/^[a-z][a-z0-9-]{0,11}$/),
    { minLength: 0, maxLength: 6 },
  );

const FC_OPTS = { seed: 42, numRuns: 100 } as const;

describe('computeUninstallPlan (property)', () => {
  it('every yielded entry is a `remove` for a manifest skill whose on-disk frontmatter name matches', () => {
    fc.assert(
      fc.property(skillNamesArb, (names) => {
        const files = new Map<string, string>();
        const manifest = names.map((n) => ({ name: n, family: 'core' }));
        writeManifest(files, manifest);
        // Write a matching SKILL.md for each manifest skill.
        for (const n of names) {
          files.set(`${SKILLS_DIR}/${n}/SKILL.md`, skillMd(n));
        }
        const fs = makeFs(files);
        const agent = makeAgent(SKILLS_DIR);

        const plan = computeUninstallPlan({
          scope: 'global',
          ctx: CTX,
          fs,
          agents: [agent],
        });

        const manifestNames = new Set(names);
        for (const entry of plan) {
          // Op is always remove.
          expect(entry.op).toBe('remove');
          // Corresponds to a manifest skill.
          expect(manifestNames.has(entry.skill)).toBe(true);
          // Path is the installed skill directory.
          expect(entry.path).toBe(`${SKILLS_DIR}/${entry.skill}`);
          // On-disk frontmatter name matches.
          const md = fs.readText(`${entry.path}/SKILL.md`);
          expect(md).not.toBeNull();
          expect(md as string).toContain(`name: ${entry.skill}`);
        }
        // All matching skills are accounted for exactly once.
        const yielded = plan.map((e) => e.skill).sort();
        expect(yielded).toEqual([...names].sort());
      }),
      FC_OPTS,
    );
  });

  it('CRITICAL: a target whose SKILL.md was replaced by a foreign one is NEVER in the remove set', () => {
    fc.assert(
      fc.property(
        skillNamesArb.filter((ns) => ns.length > 0),
        fc.nat(),
        (names, pick) => {
          const files = new Map<string, string>();
          const manifest = names.map((n) => ({ name: n, family: 'core' }));
          writeManifest(files, manifest);
          // Choose one manifest skill whose on-disk SKILL.md is FOREIGN.
          const foreignIdx = pick % names.length;
          const foreignName = names[foreignIdx]!;
          for (const n of names) {
            if (n === foreignName) {
              // A different, foreign frontmatter name occupies this path.
              files.set(`${SKILLS_DIR}/${n}/SKILL.md`, skillMd(`foreign-${n}`));
            } else {
              files.set(`${SKILLS_DIR}/${n}/SKILL.md`, skillMd(n));
            }
          }
          const fs = makeFs(files);
          const agent = makeAgent(SKILLS_DIR);

          const plan = computeUninstallPlan({
            scope: 'global',
            ctx: CTX,
            fs,
            agents: [agent],
          });

          // The foreign-occupied target must never be removed.
          const removedSkills = new Set(plan.map((e) => e.skill));
          const removedPaths = new Set(plan.map((e) => e.path));
          expect(removedSkills.has(foreignName)).toBe(false);
          expect(removedPaths.has(`${SKILLS_DIR}/${foreignName}`)).toBe(false);
        },
      ),
      FC_OPTS,
    );
  });

  it('missing manifest yields no entries', () => {
    fc.assert(
      fc.property(skillNamesArb, (names) => {
        const files = new Map<string, string>();
        // NO manifest written. Optionally stray SKILL.md files exist on disk,
        // but with nothing recorded as installed there is nothing to remove.
        for (const n of names) {
          files.set(`${SKILLS_DIR}/${n}/SKILL.md`, skillMd(n));
        }
        const fs = makeFs(files);
        const agent = makeAgent(SKILLS_DIR);

        const plan = computeUninstallPlan({
          scope: 'global',
          ctx: CTX,
          fs,
          agents: [agent],
        });

        expect(plan).toEqual([]);
      }),
      FC_OPTS,
    );
  });
});
