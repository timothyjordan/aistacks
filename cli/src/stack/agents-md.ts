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
export const REPORIG_START = '<!-- reporig:start -->';
export const REPORIG_END = '<!-- reporig:end -->';
const END_MARKER_PREFIX = '<!-- aistacks:stack:end';
const REPORIG_START_LINE_RE = /^[ \t]*<!-- reporig:start -->[ \t]*$/;
const REPORIG_END_LINE_RE = /^[ \t]*<!-- reporig:end -->[ \t]*$/;
const FENCE_INFO = 'yaml aistacks-stack';
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const OPEN_FENCE_RE = /^[ ]{0,3}(`{3,}|~{3,})(.*)$/;
const CLOSE_FENCE_RE = /^[ ]{0,3}(`{3,}|~{3,})[ \t]*$/;
const HEADER_FENCE_RE = /^```yaml aistacks-stack\r?\n([\s\S]*?)\r?\n```[ \t]*\r?$/m;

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

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function assertNoForbiddenKeys(obj: Record<string, unknown>, context: string): void {
  for (const key of Object.getOwnPropertyNames(obj)) {
    if (FORBIDDEN_KEYS.has(key)) {
      throw new Error(`${context} cannot contain reserved key "${key}"`);
    }
  }
}

function assertNoBlockMarkers(value: string, field: string): void {
  if (value.includes(BEGIN_PREFIX) || value.includes(END_MARKER_PREFIX)) {
    throw new Error(`${field} cannot contain agent-stack block markers`);
  }
}

function optionalStringField(
  obj: Record<string, unknown>,
  key: string,
  fieldLabel: string,
): string | undefined {
  if (!Object.hasOwn(obj, key)) return undefined;
  const val = obj[key];
  if (val === undefined || val === null) return undefined;
  if (typeof val !== 'string') {
    throw new Error(`${fieldLabel} must be a string`);
  }
  assertNoBlockMarkers(val, fieldLabel);
  return val;
}

/**
 * Strictly validate and normalize a raw stack object (parsed from YAML/JSON or
 * supplied programmatically). Rejects non-plain objects, reserved prototype keys,
 * non-string fields, and embedded block markers.
 */
export function normalizeStackObject(data: unknown): Stack {
  if (!isPlainObject(data)) {
    throw new Error('stack definition must be an object with a `primitives` map');
  }
  assertNoForbiddenKeys(data, 'stack definition');

  if (!Object.hasOwn(data, 'primitives') || !isPlainObject(data.primitives)) {
    throw new Error('stack definition must be an object with a `primitives` map');
  }
  const rawPrimitives = data.primitives;
  assertNoForbiddenKeys(rawPrimitives, 'stack.primitives');

  let version = 1;
  if (Object.hasOwn(data, 'version') && data.version !== undefined && data.version !== null) {
    if (typeof data.version !== 'number' || !Number.isFinite(data.version)) {
      throw new Error('stack.version must be a finite number');
    }
    version = data.version;
  }

  const archetype = optionalStringField(data, 'archetype', 'stack.archetype');
  const strategy = optionalStringField(data, 'strategy', 'stack.strategy');

  const primitives: Record<string, StackChoice> = {};
  for (const key of Object.keys(rawPrimitives)) {
    if (FORBIDDEN_KEYS.has(key)) {
      throw new Error(`stack.primitives cannot contain reserved key "${key}"`);
    }
    assertNoBlockMarkers(key, `primitive key "${key}"`);
    const rawChoice = rawPrimitives[key];
    if (!isPlainObject(rawChoice)) {
      throw new Error(`primitive "${key}" must be an object`);
    }
    assertNoForbiddenKeys(rawChoice, `primitive "${key}"`);
    if (!Object.hasOwn(rawChoice, 'provider') || typeof rawChoice.provider !== 'string') {
      throw new Error(`primitive "${key}.provider" must be a string`);
    }
    assertNoBlockMarkers(rawChoice.provider, `primitive "${key}.provider"`);

    const entry: StackChoice = { provider: rawChoice.provider };
    const choice = optionalStringField(rawChoice, 'choice', `primitive "${key}.choice"`);
    const maturity = optionalStringField(rawChoice, 'maturity', `primitive "${key}.maturity"`);
    const source = optionalStringField(rawChoice, 'source', `primitive "${key}.source"`);
    const why = optionalStringField(rawChoice, 'why', `primitive "${key}.why"`);
    if (choice !== undefined) entry.choice = choice;
    if (maturity !== undefined) entry.maturity = maturity;
    if (source !== undefined) entry.source = source;
    if (why !== undefined) entry.why = why;
    primitives[key] = entry;
  }

  let build: string[] | undefined;
  if (Object.hasOwn(data, 'build') && data.build !== undefined && data.build !== null) {
    if (!Array.isArray(data.build)) {
      throw new Error('stack.build must be an array of strings');
    }
    build = data.build.map((item, idx) => {
      if (typeof item !== 'string') {
        throw new Error(`stack.build[${idx}] must be a string`);
      }
      assertNoBlockMarkers(item, `stack.build[${idx}]`);
      return item;
    });
  }

  const stack: Stack = { version, primitives };
  if (archetype !== undefined) stack.archetype = archetype;
  if (strategy !== undefined) stack.strategy = strategy;
  if (build !== undefined) stack.build = build;
  return stack;
}

type FenceState = { char: '`' | '~'; len: number } | null;

function matchOpenFence(line: string): FenceState {
  const m = OPEN_FENCE_RE.exec(line);
  if (!m) return null;
  const marker = m[1]!;
  const info = m[2]!;
  const char = marker[0] as '`' | '~';
  // CommonMark: backtick fence info strings cannot contain backticks.
  if (char === '`' && info.includes('`')) return null;
  return { char, len: marker.length };
}

function isCloseFence(line: string, fence: NonNullable<FenceState>): boolean {
  const m = CLOSE_FENCE_RE.exec(line);
  if (!m) return false;
  const marker = m[1]!;
  return marker[0] === fence.char && marker.length >= fence.len;
}

function isBeginMarkerLine(line: string): boolean {
  return (
    line.startsWith(BEGIN_PREFIX) &&
    line.endsWith('-->') &&
    line.indexOf('-->', BEGIN_PREFIX.length) === line.length - 3
  );
}

type BlockScanResult =
  | { kind: 'found'; start: number; end: number }
  | { kind: 'unclosed'; start: number }
  | { kind: 'unbalanced-fence'; start: number; hasBegin: boolean }
  | { kind: 'none' };

/**
 * Scan a document line-by-line for our managed block, ignoring fenced code
 * blocks outside the managed block and skipping fences (such as the YAML
 * header) inside it. Detects unclosed/nested begin markers and unbalanced
 * outer code fences.
 */
function scanBlock(content: string): BlockScanResult {
  let outerFence: FenceState = null;
  let outerFenceStart = -1;
  let innerFence: FenceState = null;
  let blockStart = -1;
  let fenceAnyBegin = false;
  let fenceOpenBegin = -1;
  let unmatchedFencedBegin = -1;

  let pos = 0;
  const len = content.length;
  while (pos <= len) {
    const nl = content.indexOf('\n', pos);
    const rawEnd = nl === -1 ? len : nl;
    const lineEnd = rawEnd > pos && content[rawEnd - 1] === '\r' ? rawEnd - 1 : rawEnd;
    const line = content.slice(pos, lineEnd);

    if (blockStart === -1) {
      if (outerFence) {
        if (isCloseFence(line, outerFence)) {
          if (fenceOpenBegin !== -1 && unmatchedFencedBegin === -1) {
            unmatchedFencedBegin = fenceOpenBegin;
          }
          outerFence = null;
          outerFenceStart = -1;
          fenceAnyBegin = false;
          fenceOpenBegin = -1;
        } else if (isBeginMarkerLine(line)) {
          fenceAnyBegin = true;
          if (fenceOpenBegin === -1) fenceOpenBegin = pos;
        } else if (line === END_MARKER) {
          fenceOpenBegin = -1;
        }
      } else {
        const opened = matchOpenFence(line);
        if (opened) {
          outerFence = opened;
          outerFenceStart = pos;
          fenceAnyBegin = false;
          fenceOpenBegin = -1;
        } else if (isBeginMarkerLine(line)) {
          blockStart = pos;
          innerFence = null;
        } else if (line === END_MARKER && unmatchedFencedBegin !== -1) {
          return { kind: 'unbalanced-fence', start: unmatchedFencedBegin, hasBegin: true };
        }
      }
    } else if (innerFence) {
      if (isCloseFence(line, innerFence)) innerFence = null;
    } else {
      const opened = matchOpenFence(line);
      if (opened) {
        innerFence = opened;
      } else if (line === END_MARKER) {
        return { kind: 'found', start: blockStart, end: lineEnd };
      } else if (isBeginMarkerLine(line)) {
        // A second begin marker before any end marker means the first was unclosed.
        return { kind: 'unclosed', start: blockStart };
      }
    }

    if (nl === -1) break;
    pos = nl + 1;
  }

  if (blockStart !== -1) return { kind: 'unclosed', start: blockStart };
  if (outerFence !== null) {
    return { kind: 'unbalanced-fence', start: outerFenceStart, hasBegin: fenceAnyBegin };
  }
  return { kind: 'none' };
}

const UNCLOSED_BLOCK_ERROR =
  'Found an unclosed agent-stack begin marker without a matching end marker. Fix or remove the stray marker before applying.';
const UNBALANCED_FENCE_ERROR =
  'Found an unbalanced code fence in the document. Close or remove the stray code fence before applying.';

export type StackBlockInspection =
  | { kind: 'ok'; stack: Stack; span: { start: number; end: number } }
  | { kind: 'none' }
  | { kind: 'invalid'; reason: 'header' | 'framing'; error: string };

/** Locate our block span (inclusive of both markers), or null if absent. */
export function findBlock(content: string): { start: number; end: number } | null {
  const res = scanBlock(content);
  return res.kind === 'found' ? { start: res.start, end: res.end } : null;
}

/**
 * Locate a well-formed `<!-- reporig:start -->` ... `<!-- reporig:end -->`
 * fence outside Markdown code blocks, or null if no reporig markers exist.
 * Throws if markers are unclosed, reversed, or duplicated.
 */
export function findReporigFence(content: string): { start: number; end: number } | null {
  const starts: { start: number; line: number }[] = [];
  const ends: { end: number; line: number }[] = [];
  let outerFence: FenceState = null;

  let pos = 0;
  let lineNum = 1;
  const len = content.length;
  while (pos <= len) {
    const nl = content.indexOf('\n', pos);
    const rawEnd = nl === -1 ? len : nl;
    const lineEnd = rawEnd > pos && content[rawEnd - 1] === '\r' ? rawEnd - 1 : rawEnd;
    const line = content.slice(pos, lineEnd);

    if (outerFence) {
      if (isCloseFence(line, outerFence)) outerFence = null;
    } else {
      const opened = matchOpenFence(line);
      if (opened) {
        outerFence = opened;
      } else if (REPORIG_START_LINE_RE.test(line)) {
        starts.push({ start: pos, line: lineNum });
      } else if (REPORIG_END_LINE_RE.test(line)) {
        ends.push({ end: lineEnd, line: lineNum });
      }
    }

    if (nl === -1) break;
    pos = nl + 1;
    lineNum += 1;
  }

  if (starts.length === 0 && ends.length === 0) return null;
  if (starts.length > 1) {
    throw new Error(
      `Malformed reporig fence in AGENTS.md: found ${starts.length} start markers on lines ${starts.map((m) => m.line).join(', ')} (expected 1).`,
    );
  }
  if (ends.length > 1) {
    throw new Error(
      `Malformed reporig fence in AGENTS.md: found ${ends.length} end markers on lines ${ends.map((m) => m.line).join(', ')} (expected 1).`,
    );
  }
  if (starts.length === 1 && ends.length === 0) {
    throw new Error(
      `Malformed reporig fence in AGENTS.md: found start marker on line ${starts[0]!.line} without a matching end marker.`,
    );
  }
  if (starts.length === 0 && ends.length === 1) {
    throw new Error(
      `Malformed reporig fence in AGENTS.md: found end marker on line ${ends[0]!.line} without a matching start marker.`,
    );
  }
  const start = starts[0]!;
  const end = ends[0]!;
  if (end.end < start.start) {
    throw new Error(
      `Malformed reporig fence in AGENTS.md: end marker on line ${end.line} appears before start marker on line ${start.line}.`,
    );
  }
  return { start: start.start, end: end.end };
}

/**
 * Inspect an AGENTS.md document for an agent-stack block, distinguishing
 * absent blocks (`none`), valid blocks (`ok`), and present-but-invalid blocks
 * or malformed framing (`invalid` with the exact error message). Never throws.
 */
export function inspectStackBlock(content: string): StackBlockInspection {
  const scan = scanBlock(content);
  if (scan.kind === 'none') return { kind: 'none' };
  if (scan.kind === 'unclosed') {
    return { kind: 'invalid', reason: 'framing', error: UNCLOSED_BLOCK_ERROR };
  }
  if (scan.kind === 'unbalanced-fence') {
    if (!scan.hasBegin) return { kind: 'none' };
    return { kind: 'invalid', reason: 'framing', error: UNBALANCED_FENCE_ERROR };
  }
  const block = content.slice(scan.start, scan.end);
  const m = HEADER_FENCE_RE.exec(block);
  if (!m) {
    return { kind: 'invalid', reason: 'header', error: `missing \`\`\`${FENCE_INFO} fenced YAML header` };
  }
  try {
    const data = parseYaml(m[1]!);
    const stack = normalizeStackObject(data);
    return { kind: 'ok', stack, span: { start: scan.start, end: scan.end } };
  } catch (err) {
    return {
      kind: 'invalid',
      reason: 'header',
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/** Parse the stack from a full AGENTS.md document, or null if no block. */
export function parseStack(content: string): Stack | null {
  const res = inspectStackBlock(content);
  return res.kind === 'ok' ? res.stack : null;
}

/**
 * Present primitive keys in render order: the 12 canonical primitives (in
 * taxonomy order) first, then any other keys present in the stack (in insertion
 * order) so nothing the user put in the stack is ever silently dropped.
 */
function orderedKeys(stack: Stack): string[] {
  const canonical = PRIMITIVES.map((p) => p.key).filter(
    (k) => Object.hasOwn(stack.primitives, k) && stack.primitives[k] !== undefined,
  );
  const extras = Object.keys(stack.primitives).filter(
    (k) => !PRIMITIVE_KEYS.includes(k) && stack.primitives[k] !== undefined,
  );
  return [...canonical, ...extras];
}

/** Canonical header object: primitives in render order, undefined fields dropped. */
function headerObject(stack: Stack): Record<string, unknown> {
  const primitives: Record<string, Record<string, unknown>> = Object.create(null);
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

function inlineCode(text: string): string {
  let maxRun = 0;
  for (const m of text.matchAll(/`+/g)) {
    if (m[0].length > maxRun) maxRun = m[0].length;
  }
  const fence = '`'.repeat(maxRun + 1);
  const pad =
    text.startsWith('`') ||
    text.endsWith('`') ||
    (text.startsWith(' ') && text.endsWith(' ') && text.trim() !== '')
      ? ' '
      : '';
  return `${fence}${pad}${text}${pad}${fence}`;
}

function formatSource(source: string): string {
  const cleaned = oneLine(source);
  if (!cleaned) return '';
  if (!/\s/.test(cleaned)) {
    try {
      const parsed = new URL(cleaned);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        const safeHref = parsed.href.replace(/\(/g, '%28').replace(/\)/g, '%29');
        return ` · [details](${safeHref})`;
      }
    } catch {
      // Fall through to safe plain text.
    }
  }
  return ` · ${inlineCode(cleaned)}`;
}

function detectEol(content: string): '\r\n' | '\n' {
  const firstNl = content.indexOf('\n');
  return firstNl > 0 && content[firstNl - 1] === '\r' ? '\r\n' : '\n';
}

/** Render the full owned block (markers included) deterministically from a Stack. */
export function renderBlock(stack: Stack): string {
  const normalized = normalizeStackObject(stack);
  // Force string scalars to stay single-line double-quoted (with \n escapes) so
  // values like "", "yes", "123", or long multiline strings containing ```
  // round-trip losslessly and never emit a literal fence line inside the YAML header.
  const yaml = stringifyYaml(headerObject(normalized), {
    lineWidth: 0,
    defaultStringType: 'QUOTE_DOUBLE',
    defaultKeyType: 'PLAIN',
    blockQuote: false,
    doubleQuotedMinMultiLineLength: Number.POSITIVE_INFINITY,
  }).trimEnd();

  const proseLines: string[] = [];
  for (const key of orderedKeys(normalized)) {
    const c = normalized.primitives[key];
    if (!c) continue;
    const def = primitiveDef(key);
    const heading = def ? `${def.num}. ${def.label}` : oneLine(key); // non-canonical keys keep their name
    const why = c.why ? ` ${oneLine(c.why)}` : '';
    if (c.provider === 'none') {
      proseLines.push(`- **${heading}: not used.**${why}`);
      continue;
    }
    const name = oneLine(c.choice ? c.choice : c.provider);
    const maturity = c.maturity ? ` _${oneLine(c.maturity)}._` : '';
    const src = c.source ? formatSource(c.source) : '';
    proseLines.push(`- **${heading}: ${name}.**${why}${maturity}${src}`);
  }

  const build = (normalized.build ?? []).map((step) => `- ${oneLine(step)}`);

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

function normalizePointerPath(stackRelPath: string): string {
  const posixPath = oneLine(stackRelPath).replace(/\\/g, '/');
  if (!posixPath) {
    throw new Error('stackRelPath cannot be empty');
  }
  assertNoBlockMarkers(posixPath, 'stackRelPath');
  if (posixPath.includes('-->')) {
    throw new Error('stackRelPath cannot contain HTML comment close "-->"');
  }
  return posixPath;
}

/**
 * Render the 6-line Tier 1 pointer block for `AGENTS.md`, linking to the Tier 3
 * canonical stack file at `stackRelPath` (normalized to POSIX slashes).
 */
export function renderPointerBlock(stack: Stack, stackRelPath: string): string {
  const normalized = normalizeStackObject(stack);
  const posixPath = normalizePointerPath(stackRelPath);

  const entries = Object.values(normalized.primitives);
  const skipped = entries.filter((c) => c.provider === 'none').length;
  const selected = entries.length - skipped;
  const total = Math.max(PRIMITIVES.length, entries.length);

  const strategy = normalized.strategy ? oneLine(normalized.strategy) : '';
  const archetype = normalized.archetype ? oneLine(normalized.archetype) : '';
  const metaParts = [strategy, archetype ? `(${archetype})` : ''].filter(Boolean);
  const prefix = metaParts.length > 0 ? `${metaParts.join(' ')}; ` : '';
  const summary = `${prefix}${selected} of ${total} primitives selected, ${skipped} skipped.`;

  return [
    `${BEGIN_PREFIX}: managed by aistacks; edit ${posixPath} or run \`aistacks stack apply\` -->`,
    '## Agent stack',
    '',
    `- **Summary:** ${summary}`,
    `- **Details:** Read ${inlineCode(posixPath)} before adding providers, SDKs, or agent infrastructure (canonical YAML config, per-primitive rationale, and build steps).`,
    END_MARKER,
  ].join('\n');
}

function applyEol(raw: string, eol: '\r\n' | '\n'): string {
  return eol === '\r\n' ? raw.replace(/\n/g, '\r\n') : raw;
}

function scanValidatedBlock(
  content: string,
): { kind: 'found'; start: number; end: number } | { kind: 'none' } {
  const scan = scanBlock(content);
  if (scan.kind === 'unclosed') {
    throw new Error(UNCLOSED_BLOCK_ERROR);
  }
  if (scan.kind === 'unbalanced-fence') {
    throw new Error(UNBALANCED_FENCE_ERROR);
  }
  return scan;
}

function appendOrCreateBlock(
  content: string,
  block: string,
  eol: '\r\n' | '\n',
  emptyHeading: string,
): string {
  if (content.trim() === '') {
    return `${emptyHeading}${eol}${eol}${block}${eol}`;
  }
  const sep = content.endsWith('\n') ? eol : `${eol}${eol}`;
  return `${content}${sep}${block}${eol}`;
}

function upsertBlockWithHeading(content: string, stack: Stack, emptyHeading: string): string {
  const rawBlock = renderBlock(stack);
  const scan = scanValidatedBlock(content);
  const eol = detectEol(content);
  const block = applyEol(rawBlock, eol);
  if (scan.kind === 'found') {
    return content.slice(0, scan.start) + block + content.slice(scan.end);
  }
  return appendOrCreateBlock(content, block, eol, emptyHeading);
}

/**
 * Insert or replace our block in an AGENTS.md document, leaving everything else
 * untouched. Missing file (empty string) -> a new doc with a heading. No existing
 * block -> appended after a blank line. Existing block -> replaced in place.
 * Throws if an unclosed begin marker or unbalanced code fence overlapping a
 * managed block is found.
 */
export function upsertBlock(content: string, stack: Stack): string {
  return upsertBlockWithHeading(content, stack, '# AGENTS.md');
}

/**
 * Insert or replace the full canonical stack block in a Tier 3 stack file
 * (such as `.agents/references/agent-stack.md`), creating `# Agent stack` when
 * empty and preserving user notes outside the markers.
 */
export function upsertStackDocument(content: string, stack: Stack): string {
  return upsertBlockWithHeading(content, stack, '# Agent stack');
}

/**
 * Insert or replace the Tier 1 pointer block in `AGENTS.md` safely alongside
 * `reporig` fences. Replaces any existing `aistacks` block outside `reporig`
 * in place, throws if the block sits inside `reporig` or if `reporig` markers
 * are malformed, inserts immediately above `<!-- reporig:start -->` when present,
 * or creates/appends when absent.
 */
export function upsertPointerBlock(
  agentsContent: string,
  stack: Stack,
  stackRelPath: string,
): string {
  const rawBlock = renderPointerBlock(stack, stackRelPath);
  const fence = findReporigFence(agentsContent);
  const scan = scanValidatedBlock(agentsContent);
  const eol = detectEol(agentsContent);
  const block = applyEol(rawBlock, eol);

  if (scan.kind === 'found') {
    if (fence && scan.start < fence.end && scan.end > fence.start) {
      throw new Error(
        'Existing agent-stack block is inside the <!-- reporig:start --> ... <!-- reporig:end --> fence; move it outside the reporig fence before applying.',
      );
    }
    return agentsContent.slice(0, scan.start) + block + agentsContent.slice(scan.end);
  }

  if (fence) {
    const before = agentsContent.slice(0, fence.start);
    const after = agentsContent.slice(fence.start);
    const prefix = before.replace(/(?:\r?\n[ \t]*)+$/, '');
    if (prefix.trim() === '') {
      return `${block}${eol}${eol}${after}`;
    }
    return `${prefix}${eol}${eol}${block}${eol}${eol}${after}`;
  }

  return appendOrCreateBlock(agentsContent, block, eol, '# AGENTS.md');
}

/** True when the document already contains exactly this rendered block. */
export function isUpToDate(content: string, stack: Stack): boolean {
  const span = findBlock(content);
  if (!span) return false;
  const actual = content.slice(span.start, span.end).replace(/\r\n/g, '\n');
  return actual === renderBlock(stack);
}

/**
 * True when `AGENTS.md` already contains exactly this Tier 1 pointer block
 * outside any valid `reporig` fence.
 */
export function isPointerUpToDate(
  agentsContent: string,
  stack: Stack,
  stackRelPath: string,
): boolean {
  const expected = renderPointerBlock(stack, stackRelPath);
  let fence: { start: number; end: number } | null;
  try {
    fence = findReporigFence(agentsContent);
  } catch {
    return false;
  }
  const span = findBlock(agentsContent);
  if (!span) return false;
  if (fence && span.start < fence.end && span.end > fence.start) return false;
  const actual = agentsContent.slice(span.start, span.end).replace(/\r\n/g, '\n');
  return actual === expected;
}

export { PRIMITIVES, PRIMITIVE_KEYS, primitiveDef };
