import { join } from 'node:path';
import { parseFrontmatter } from './frontmatter.js';
import { SKILL_FILENAME } from './registry.js';
import { isPathInside, isSafeSkillName, type SkillFs } from './fsFacade.js';

/** The three skill families AI Stacks ships, in display order. */
export const FAMILIES = ['providers', 'composition', 'applications'] as const;
export type Family = (typeof FAMILIES)[number];

export interface CatalogSkill {
  /** Family directory the skill lives in. */
  family: Family;
  /** Frontmatter `name` (also the install directory name). */
  name: string;
  /** Frontmatter `description`, for the picker. */
  description: string;
  /** Absolute path to the source SKILL.md in the bundled skills root. */
  path: string;
}

/**
 * Scan `skillsRoot/<family>/<skill>/SKILL.md`, parse each frontmatter, and
 * return the catalog ordered by family then name. Pure over the injected
 * `SkillFs`. Skills without a frontmatter `name` are skipped.
 */
export function loadCatalog(fs: SkillFs, skillsRoot: string): CatalogSkill[] {
  const catalog: CatalogSkill[] = [];
  for (const family of FAMILIES) {
    const familyDir = join(skillsRoot, family);
    const found: CatalogSkill[] = [];
    for (const dir of fs.listDir(familyDir)) {
      if (!isSafeSkillName(dir)) continue;
      const path = join(familyDir, dir, SKILL_FILENAME);
      if (!isPathInside(path, familyDir)) continue;
      const text = fs.readText(path);
      if (text === null) continue;
      const fm = parseFrontmatter(text);
      if (!isSafeSkillName(fm.name)) continue;
      found.push({ family, name: fm.name, description: fm.description ?? '', path });
    }
    // Order within a family by the skill's name (what the picker shows), not by
    // the directory name. For shipped skills the two are identical.
    found.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    catalog.push(...found);
  }
  return catalog;
}

/** Group a catalog by family, preserving the canonical family order. */
export function groupByFamily(catalog: CatalogSkill[]): { family: Family; skills: CatalogSkill[] }[] {
  return FAMILIES.map((family) => ({
    family,
    skills: catalog.filter((s) => s.family === family),
  })).filter((g) => g.skills.length > 0);
}
