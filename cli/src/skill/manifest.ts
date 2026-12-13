import { join } from 'node:path';
import { isSafeSkillName, isPathInside, type SkillFs } from './fsFacade.js';
import type { Family } from './catalog.js';
import type { SkillMode } from './plan.js';

export { isSafeSkillName, isPathInside };

// A per-skills-directory manifest recording which skills aistacks installed and
// in which mode. It lets uninstall find OUR installs precisely. It is written to
// `<skillsDir>/.aistacks/installed.json`. IMPORTANT: the manifest holds no
// timestamps or other nondeterministic data, so its bytes are stable for given
// inputs (keeping tests deterministic).

export const MANIFEST_DIR = '.aistacks';
export const MANIFEST_FILE = 'installed.json';

export interface ManifestSkill {
  name: string;
  family: Family;
}

export interface Manifest {
  version: string;
  mode: SkillMode;
  skills: ManifestSkill[];
}

/** Absolute path to the manifest file under a skills directory. */
export function manifestPath(skillsDir: string): string {
  return join(skillsDir, MANIFEST_DIR, MANIFEST_FILE);
}

/** Sort + dedupe skills by name for a stable, deterministic on-disk order. */
function normalizeSkills(skills: ManifestSkill[]): ManifestSkill[] {
  const byName = new Map<string, ManifestSkill>();
  for (const s of skills) byName.set(s.name, { name: s.name, family: s.family });
  return [...byName.values()].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

/** Read the manifest, or null when absent / unparseable. Invalid skill entries are dropped. */
export function readManifest(fs: SkillFs, skillsDir: string): Manifest | null {
  const text = fs.readText(manifestPath(skillsDir));
  if (text === null) return null;
  try {
    const data = JSON.parse(text) as Partial<Manifest>;
    if (!data || typeof data !== 'object' || !Array.isArray(data.skills)) return null;
    const validSkills: ManifestSkill[] = [];
    for (const entry of data.skills as unknown[]) {
      if (
        entry &&
        typeof entry === 'object' &&
        isSafeSkillName((entry as { name?: unknown }).name) &&
        typeof (entry as { family?: unknown }).family === 'string'
      ) {
        validSkills.push({
          name: (entry as { name: string }).name,
          family: (entry as { family: Family }).family,
        });
      }
    }
    return {
      version: typeof data.version === 'string' ? data.version : '0.0.0',
      mode: data.mode === 'link' ? 'link' : 'copy',
      skills: normalizeSkills(validSkills),
    };
  } catch {
    return null;
  }
}

/** Serialize a manifest to its canonical (sorted, pretty) JSON form. */
export function serializeManifest(data: Manifest): string {
  const normalized: Manifest = {
    version: data.version,
    mode: data.mode,
    skills: normalizeSkills(data.skills),
  };
  return JSON.stringify(normalized, null, 2) + '\n';
}

/** Write the manifest under `skillsDir` in canonical form. */
export function writeManifest(fs: SkillFs, skillsDir: string, data: Manifest): void {
  fs.writeText(manifestPath(skillsDir), serializeManifest(data));
}

/** Remove the manifest file (and its `.aistacks` dir) under `skillsDir`. */
export function removeManifest(fs: SkillFs, skillsDir: string): void {
  fs.rm(join(skillsDir, MANIFEST_DIR));
}

/** Add (or update) skills in a manifest, returning the new manifest value. */
export function addSkills(
  base: Manifest | null,
  version: string,
  mode: SkillMode,
  skills: ManifestSkill[],
): Manifest {
  const existing = base?.skills ?? [];
  return {
    version,
    mode,
    skills: normalizeSkills([...existing, ...skills]),
  };
}

/** Remove the named skills from a manifest, returning the new value (or null if empty). */
export function removeSkills(base: Manifest | null, names: string[]): Manifest | null {
  if (!base) return null;
  const drop = new Set(names);
  // The base manifest is already normalized (addSkills sorts + dedupes on write),
  // so filtering preserves both order and uniqueness; don't re-normalize.
  const remaining = base.skills.filter((s) => !drop.has(s.name));
  if (remaining.length === 0) return null;
  return { version: base.version, mode: base.mode, skills: remaining };
}
