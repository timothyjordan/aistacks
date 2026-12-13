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
  /** Optional per-skill mode recorded when a directory mixes copy and link installs. */
  mode?: SkillMode;
}

export interface Manifest {
  version: string;
  mode: SkillMode;
  skills: ManifestSkill[];
}

/** Effective install mode for a skill entry, falling back to the manifest-level mode. */
export function effectiveSkillMode(manifest: Pick<Manifest, 'mode'>, skill: ManifestSkill): SkillMode {
  return skill.mode === 'copy' || skill.mode === 'link' ? skill.mode : manifest.mode;
}

/** Absolute path to the manifest file under a skills directory. */
export function manifestPath(skillsDir: string): string {
  return join(skillsDir, MANIFEST_DIR, MANIFEST_FILE);
}

/** Sort + dedupe skills by name for a stable, deterministic on-disk order. */
function normalizeSkills(skills: ManifestSkill[], manifestMode: SkillMode): ManifestSkill[] {
  const byName = new Map<string, { name: string; family: Family; mode: SkillMode }>();
  for (const s of skills) {
    const m: SkillMode = s.mode === 'copy' || s.mode === 'link' ? s.mode : manifestMode;
    byName.set(s.name, { name: s.name, family: s.family, mode: m });
  }
  const sorted = [...byName.values()].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const isUniform = sorted.every((s) => s.mode === manifestMode);
  return sorted.map((s) =>
    isUniform ? { name: s.name, family: s.family } : { name: s.name, family: s.family, mode: s.mode },
  );
}

/** Read the manifest, or null when absent / unparseable. Invalid skill entries are dropped. */
export function readManifest(fs: SkillFs, skillsDir: string): Manifest | null {
  const text = fs.readText(manifestPath(skillsDir));
  if (text === null) return null;
  try {
    const data = JSON.parse(text) as Partial<Manifest>;
    if (!data || typeof data !== 'object' || !Array.isArray(data.skills)) return null;
    const manifestMode: SkillMode = data.mode === 'link' ? 'link' : 'copy';
    const validSkills: ManifestSkill[] = [];
    for (const entry of data.skills as unknown[]) {
      if (
        entry &&
        typeof entry === 'object' &&
        isSafeSkillName((entry as { name?: unknown }).name) &&
        typeof (entry as { family?: unknown }).family === 'string'
      ) {
        const rawMode = (entry as { mode?: unknown }).mode;
        const skillMode: SkillMode | undefined =
          rawMode === 'copy' || rawMode === 'link' ? rawMode : undefined;
        validSkills.push(
          skillMode
            ? {
                name: (entry as { name: string }).name,
                family: (entry as { family: Family }).family,
                mode: skillMode,
              }
            : {
                name: (entry as { name: string }).name,
                family: (entry as { family: Family }).family,
              },
        );
      }
    }
    return {
      version: typeof data.version === 'string' ? data.version : '0.0.0',
      mode: manifestMode,
      skills: normalizeSkills(validSkills, manifestMode),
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
    skills: normalizeSkills(data.skills, data.mode),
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
  const existing: ManifestSkill[] = (base?.skills ?? []).map((s) => ({
    name: s.name,
    family: s.family,
    mode: effectiveSkillMode(base!, s),
  }));
  const incoming: ManifestSkill[] = skills.map((s) => ({
    name: s.name,
    family: s.family,
    mode: s.mode === 'copy' || s.mode === 'link' ? s.mode : mode,
  }));
  return {
    version,
    mode,
    skills: normalizeSkills([...existing, ...incoming], mode),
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

  const firstMode = effectiveSkillMode(base, remaining[0]!);
  const allSameMode = remaining.every((s) => effectiveSkillMode(base, s) === firstMode);
  if (allSameMode) {
    const hasAnyExplicitMode = remaining.some((s) => s.mode !== undefined);
    return {
      version: base.version,
      mode: firstMode,
      skills: hasAnyExplicitMode
        ? remaining.map((s) => ({ name: s.name, family: s.family }))
        : remaining,
    };
  }
  return {
    version: base.version,
    mode: base.mode,
    skills: remaining.map((s) => ({
      name: s.name,
      family: s.family,
      mode: effectiveSkillMode(base, s),
    })),
  };
}
