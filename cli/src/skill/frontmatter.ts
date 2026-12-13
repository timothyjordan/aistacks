// YAML-frontmatter reader for SKILL.md files. Extracts the top-level `name`
// (used to confirm a file on disk is ours before touching it) and `description`
// (shown in the catalog picker). Uses the `yaml` package (failsafe schema so
// plain scalars stay strings) for quoted strings and multiline YAML scalars
// (`>`, `|`, indented continuations), while preserving single-line plain values
// (including unquoted colons like `description: Use when: X`) per the spec.
import { parseDocument } from 'yaml';

export interface SkillFrontmatter {
  name?: string;
  description?: string;
}

/** Extract the text between the leading `---` fences, or '' if there is none. */
export function frontmatterBlock(text: string): string {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  return m ? m[1]! : '';
}

function hasUnescapedClosingDoubleQuote(v: string): boolean {
  let backslashes = 0;
  for (let i = v.length - 2; i >= 1 && v[i] === '\\'; i--) backslashes++;
  return backslashes % 2 === 0;
}

function parseQuotedSingleLine(v: string): string {
  // Strip only a MATCHED surrounding quote pair (needs >= 2 chars so a lone
  // quote isn't mistaken for an empty pair).
  if (v.length >= 2 && v.startsWith('"') && v.endsWith('"')) {
    if (hasUnescapedClosingDoubleQuote(v)) {
      const doc = parseDocument(v, { schema: 'failsafe', logLevel: 'silent' });
      if (doc.errors.length === 0) {
        const parsed: unknown = doc.toJS();
        if (typeof parsed === 'string') return parsed.trim();
      }
    }
    return v.slice(1, -1);
  }
  if (v.length >= 2 && v.startsWith("'") && v.endsWith("'")) {
    const doc = parseDocument(v, { schema: 'failsafe', logLevel: 'silent' });
    if (doc.errors.length === 0) {
      const parsed: unknown = doc.toJS();
      if (typeof parsed === 'string') return parsed.trim();
    }
    return v.slice(1, -1);
  }
  return v;
}

function extractField(lines: string[], key: 'name' | 'description'): string | undefined {
  const prefix = new RegExp(`^${key}:[ \\t]*(.*)$`);
  for (let i = 0; i < lines.length; i++) {
    const match = prefix.exec(lines[i]!);
    if (!match) continue;

    // Collect indented continuation lines (including blank lines followed by
    // further indented lines) for YAML block scalars (`>`, `|`) and multiline values.
    const blockLines = [lines[i]!];
    let hasContinuation = false;
    let j = i + 1;
    while (j < lines.length) {
      const next = lines[j]!;
      if (/^[ \t]+\S/.test(next)) {
        blockLines.push(next);
        hasContinuation = true;
        j++;
        continue;
      }
      if (/^[ \t]*$/.test(next)) {
        // Peek ahead: include blank line(s) only if followed by another indented line.
        let k = j + 1;
        while (k < lines.length && /^[ \t]*$/.test(lines[k]!)) k++;
        if (k < lines.length && /^[ \t]+\S/.test(lines[k]!)) {
          while (j < k) {
            blockLines.push(lines[j]!);
            j++;
          }
          continue;
        }
      }
      break;
    }

    if (hasContinuation) {
      const doc = parseDocument(blockLines.join('\n'), {
        schema: 'failsafe',
        logLevel: 'silent',
      });
      if (doc.errors.length === 0) {
        const parsed: unknown = doc.toJS();
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          const val = (parsed as Record<string, unknown>)[key];
          if (typeof val === 'string') {
            const trimmed = val.trim();
            return trimmed || undefined;
          }
        }
      }
    }

    const raw = match[1]!.trim();
    if (!raw) return undefined;
    const unquoted = parseQuotedSingleLine(raw);
    return unquoted || undefined;
  }
  return undefined;
}

/** Read `name` and `description` from a SKILL.md's frontmatter. */
export function parseFrontmatter(text: string): SkillFrontmatter {
  const block = frontmatterBlock(text);
  if (!block) return {};

  const lines = block.split(/\r?\n/);
  const result: SkillFrontmatter = {};
  const name = extractField(lines, 'name');
  if (name !== undefined) result.name = name;
  const description = extractField(lines, 'description');
  if (description !== undefined) result.description = description;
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
