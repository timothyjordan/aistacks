/**
 * The agent-stack block inside a project's `AGENTS.md`.
 *
 * The block is a single, marker-delimited span we own; everything outside the
 * markers belongs to the user and is never touched. Inside it:
 *   - a fenced `yaml aistacks-stack` header: the machine-readable config (the
 *     source of truth: a provider per primitive + maturity + source + why);
 *   - one prose line per primitive: the human decision record;
 *   - a "Build this" list: the runtime-agnostic build spec.
 *
 * These functions are PURE string transforms (no fs, no clock): `parseStack`
 * reads the header back, `renderBlock` regenerates the block from a Stack, and
 * `upsertBlock` replaces our span (or appends it) while leaving the rest of the
 * file intact. `renderBlock` is deterministic, so re-running converges (the
 * header is canonical; prose + build steps are derived from it).
 */
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import { PRIMITIVES, PRIMITIVE_KEYS, primitiveDef } from './primitives.js';

export const BEGIN_PREFIX = '<!-- aistacks:stack:begin';
export const BEGIN_MARKER = `${BEGIN_PREFIX}: managed by the agent-stack composer; edit the YAML below to change choices -->`;
export const END_MARKER = '<!-- aistacks:stack:end -->';
const FENCE_INFO = 'yaml aistacks-stack';

export interface StackChoice {
  /** Provider slug, or 'none' when the primitive is intentionally skipped. */
  provider: string;
  /** Human label, e.g. "Claude Opus 4.x". */
  choice?: string;
  /** Maturity flag: GA | preview | partner | none. */
  maturity?: string;
  /** Link to the provider's directory page. */
  source?: string;
  /** One-line rationale (the decision record). */
  why?: string;
}

export interface Stack {
  version: number;
  archetype?: string;
  strategy?: string;
  primitives: Record<string, StackChoice>;
  /** Runtime-agnostic build steps (the build spec). */
  build?: string[];
}

/** Locate our block span (inclusive of both markers), or null if absent. */
export function findBlock(content: string): { start: number; end: number } | null {
  const start = content.indexOf(BEGIN_PREFIX);
  if (start === -1) return null;
  const endMarker = content.indexOf(END_MARKER, start);
  if (endMarker === -1) return null;
  return { start, end: endMarker + END_MARKER.length };
}

/** Extract and parse the YAML header from a block string, or null. */
function parseHeader(block: string): Stack | null {
  const fence = new RegExp('```' + FENCE_INFO + '\\r?\\n([\\s\\S]*?)\\r?\\n```');
  const m = fence.exec(block);
  if (!m) return null;
  let data: unknown;
  try {
    data = parseYaml(m[1]!);
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object') return null;
  const obj = data as Record<string, unknown>;
  const has = (k: string) => Object.prototype.hasOwnProperty.call(obj, k);
  const primitives = (obj.primitives ?? {}) as Record<string, StackChoice>;
  return {
    version: typeof obj.version === 'number' ? obj.version : 1,
    // Read by key-presence so an explicit empty string / empty build round-trips.
    archetype: has('archetype') ? String(obj.archetype) : undefined,
    strategy: has('strategy') ? String(obj.strategy) : undefined,
    primitives,
    build: has('build') ? (Array.isArray(obj.build) ? (obj.build as string[]) : []) : undefined,
  };
}

/** Parse the stack from a full AGENTS.md document, or null if no block. */
export function parseStack(content: string): Stack | null {
  const span = findBlock(content);
  if (!span) return null;
  return parseHeader(content.slice(span.start, span.end));
}

/**
 * Present primitive keys in render order: the 12 canonical primitives (in
 * taxonomy order) first, then any other keys present in the stack (in insertion
 * order) so nothing the user put in the stack is ever silently dropped.
 */
function orderedKeys(stack: Stack): string[] {
  const canonical = PRIMITIVES.map((p) => p.key).filter((k) => stack.primitives[k] !== undefined);
  const extras = Object.keys(stack.primitives).filter((k) => !PRIMITIVE_KEYS.includes(k));
  return [...canonical, ...extras];
}

/** Canonical header object: primitives in render order, undefined fields dropped. */
function headerObject(stack: Stack): Record<string, unknown> {
  const primitives: Record<string, Record<string, unknown>> = {};
  for (const key of orderedKeys(stack)) {
    const c = stack.primitives[key];
    if (!c) continue;
    // Preserve presence exactly (an explicit empty string is kept) so the block
    // round-trips losslessly; only genuinely-undefined fields are dropped.
    const entry: Record<string, unknown> = { provider: c.provider };
    if (c.choice !== undefined) entry.choice = c.choice;
    if (c.maturity !== undefined) entry.maturity = c.maturity;
    if (c.source !== undefined) entry.source = c.source;
    if (c.why !== undefined) entry.why = c.why;
    primitives[key] = entry;
  }
  const header: Record<string, unknown> = { version: stack.version === undefined ? 1 : stack.version };
  if (stack.archetype !== undefined) header.archetype = stack.archetype;
  if (stack.strategy !== undefined) header.strategy = stack.strategy;
  header.primitives = primitives;
  if (stack.build !== undefined) header.build = stack.build;
  return header;
}

/** Collapse any whitespace/newlines to single spaces so a value stays on one line. */
function oneLine(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

/** Render the full owned block (markers included) deterministically from a Stack. */
export function renderBlock(stack: Stack): string {
  // Force string scalars to be double-quoted so values like "", "yes", or "123"
  // round-trip through YAML as strings (no type coercion on parse).
  const yaml = stringifyYaml(headerObject(stack), {
    lineWidth: 0,
    defaultStringType: 'QUOTE_DOUBLE',
    defaultKeyType: 'PLAIN',
  }).trimEnd();

  const proseLines: string[] = [];
  for (const key of orderedKeys(stack)) {
    const c = stack.primitives[key];
    if (!c) continue;
    const def = primitiveDef(key);
    const heading = def ? `${def.num}. ${def.label}` : key; // non-canonical keys keep their name
    const why = c.why ? ` ${oneLine(c.why)}` : '';
    if (c.provider === 'none') {
      proseLines.push(`- **${heading}: not used.**${why}`);
      continue;
    }
    const name = oneLine(c.choice ? c.choice : c.provider);
    const maturity = c.maturity ? ` _${oneLine(c.maturity)}._` : '';
    const src = c.source ? ` · [details](${oneLine(c.source)})` : '';
    proseLines.push(`- **${heading}: ${name}.**${why}${maturity}${src}`);
  }

  const build = (stack.build ?? []).map((step) => `- ${step}`);

  return [
    BEGIN_MARKER,
    '## Agent stack',
    '',
    `\`\`\`${FENCE_INFO}`,
    yaml,
    '```',
    '',
    ...proseLines,
    ...(build.length ? ['', '### Build this', ...build] : []),
    END_MARKER,
  ].join('\n');
}

/**
 * Insert or replace our block in an AGENTS.md document, leaving everything else
 * untouched. Missing file (empty string) → a new doc with a heading. No existing
 * block → appended after a blank line. Existing block → replaced in place.
 */
export function upsertBlock(content: string, stack: Stack): string {
  const block = renderBlock(stack);
  const span = findBlock(content);
  if (span) {
    return content.slice(0, span.start) + block + content.slice(span.end);
  }
  if (content.trim() === '') {
    return `# AGENTS.md\n\n${block}\n`;
  }
  const sep = content.endsWith('\n') ? '\n' : '\n\n';
  return `${content}${sep}${block}\n`;
}

/** True when the document already contains exactly this rendered block. */
export function isUpToDate(content: string, stack: Stack): boolean {
  const span = findBlock(content);
  if (!span) return false;
  return content.slice(span.start, span.end) === renderBlock(stack);
}

export { PRIMITIVES, PRIMITIVE_KEYS, primitiveDef };
