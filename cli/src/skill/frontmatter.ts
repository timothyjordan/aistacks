// Minimal YAML-frontmatter reader for a SKILL.md. We only need two fields, so
// this deliberately avoids a YAML dependency: the top-level `name` (to confirm a
// file on disk is OURS before touching it) and `description` (shown in the
// catalog picker). Anything fancier is out of scope; the source of truth for the
// skill body is the file itself.

export interface SkillFrontmatter {
  name?: string;
  description?: string;
}

/** Extract the text between the leading `---` fences, or '' if there is none. */
export function frontmatterBlock(text: string): string {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  return m ? m[1]! : '';
}

function unquote(raw: string): string {
  const v = raw.trim();
  // Strip only a MATCHED surrounding quote pair (needs ≥2 chars so a lone
  // quote isn't mistaken for an empty pair).
  if (v.length >= 2 && ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'")))) {
    return v.slice(1, -1);
  }
  return v;
}

/** Read `name` and `description` from a SKILL.md's frontmatter. */
export function parseFrontmatter(text: string): SkillFrontmatter {
  const block = frontmatterBlock(text);
  if (!block) return {};
  const result: SkillFrontmatter = {};

  // Top-level `name:` (no leading indentation).
  const nameMatch = /^name:[ \t]*(.+)$/m.exec(block);
  if (nameMatch) result.name = unquote(nameMatch[1]!);

  // Top-level `description:` (no leading indentation).
  const descMatch = /^description:[ \t]*(.+)$/m.exec(block);
  if (descMatch) result.description = unquote(descMatch[1]!);

  return result;
}

/** Whether a file's content is one of OUR skills (by frontmatter name). */
export function isOwnedSkill(text: string, isOurs: (name: string) => boolean): boolean {
  const name = parseFrontmatter(text).name;
  return name !== undefined && isOurs(name);
}

/** Whether a file's content is the named skill exactly (by frontmatter name). */
export function isSkillNamed(text: string, skillName: string): boolean {
  return parseFrontmatter(text).name === skillName;
}
