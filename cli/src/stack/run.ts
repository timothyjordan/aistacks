/**
 * `aistacks stack` command logic. Thin IO around the pure block module in
 * agents-md.ts: read the project's AGENTS.md, apply a stack definition (from a
 * file or stdin) by upserting our owned block, and report what changed.
 */
import { randomBytes } from 'node:crypto';
import {
  chmodSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import { nodeFs, type SkillFs } from '../skill/fsFacade.js';
import {
  upsertBlock,
  inspectStackBlock,
  isUpToDate,
  findBlock,
  normalizeStackObject,
  type Stack,
} from './agents-md.js';

export interface StackDeps {
  fs: SkillFs;
  cwd: string;
  readStdin: () => Promise<string>;
  log: (msg: string) => void;
}

const MAX_SYMLINK_DEPTH = 40;

/**
 * If `p` is a symlink (including a dangling symlink), resolve it to its target
 * path so updates write to the linked file while preserving the symlink itself.
 */
function resolveSymlinkTarget(p: string): string {
  try {
    if (!lstatSync(p).isSymbolicLink()) return p;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return p;
    throw err;
  }
  try {
    return realpathSync(p);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
    let current = p;
    const seen = new Set<string>();
    for (let depth = 0; depth < MAX_SYMLINK_DEPTH; depth++) {
      if (seen.has(current)) {
        throw new Error(`Symlink loop detected at ${p}`);
      }
      seen.add(current);
      let st;
      try {
        st = lstatSync(current);
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === 'ENOENT') return current;
        throw e;
      }
      if (!st.isSymbolicLink()) return current;
      const linkTarget = readlinkSync(current);
      current = isAbsolute(linkTarget) ? linkTarget : resolve(dirname(current), linkTarget);
    }
    throw new Error(`Too many levels of symbolic links at ${p}`);
  }
}

/**
 * Atomically write `content` to `p` via temp-file + rename in the destination
 * directory. When `p` is a symlink (e.g. `AGENTS.md -> CLAUDE.md`), writes to
 * the resolved target path so the symlink is preserved. Note that atomic rename
 * replaces the destination with a new inode (breaking hard links, if any).
 */
function writeFileAtomicPreservingSymlink(p: string, content: string): void {
  const dest = resolveSymlinkTarget(p);
  const dir = dirname(dest);
  mkdirSync(dir, { recursive: true });

  let mode: number | undefined;
  try {
    mode = statSync(dest).mode & 0o777;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
  }

  const tmp = join(dir, `.${basename(dest)}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`);
  try {
    if (mode !== undefined) {
      writeFileSync(tmp, content, { encoding: 'utf8', mode: 0o600 });
      // Apply exact permission bits via chmodSync so process.umask() does not mask them.
      chmodSync(tmp, mode);
    } else {
      writeFileSync(tmp, content, 'utf8');
    }
    renameSync(tmp, dest);
  } catch (err) {
    try {
      rmSync(tmp, { force: true });
    } catch {
      // Ignore cleanup failures after the primary error.
    }
    throw err;
  }
}

/**
 * Filesystem adapter for `aistacks stack`: atomic, symlink-preserving writes
 * and strict read errors (returns null only on ENOENT).
 */
export function stackFs(): SkillFs {
  const base = nodeFs();
  return {
    ...base,
    readText: (p) => {
      try {
        return readFileSync(p, 'utf8');
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
        throw err;
      }
    },
    writeText: writeFileAtomicPreservingSymlink,
  };
}

export function defaultStackDeps(): StackDeps {
  return {
    fs: stackFs(),
    cwd: process.cwd(),
    readStdin: async () => {
      if (process.stdin.isTTY) return '';
      const chunks: Buffer[] = [];
      for await (const c of process.stdin) chunks.push(c as Buffer);
      return Buffer.concat(chunks).toString('utf8');
    },
    log: (m) => console.log(m),
  };
}

export interface StackApplyOptions {
  file?: string;
  from?: string;
  check?: boolean;
  output?: 'text' | 'json';
}

function resolveAgentsFile(file: string | undefined, cwd: string): string {
  const f = file ?? 'AGENTS.md';
  return isAbsolute(f) ? f : join(cwd, f);
}

function emitError(
  output: 'text' | 'json' | undefined,
  log: (msg: string) => void,
  error: string,
  file?: string,
): number {
  if (output === 'json') {
    const payload: Record<string, unknown> = { ok: false, error };
    if (file !== undefined) payload.file = file;
    log(JSON.stringify(payload, null, 2));
  } else {
    log(error);
  }
  return 1;
}

/** Parse a stack definition (YAML or JSON) into a Stack. Throws on invalid input. */
export function parseStackInput(text: string): Stack {
  const data = parseYaml(text) as unknown;
  return normalizeStackObject(data);
}

export async function runStackApply(
  opts: StackApplyOptions,
  deps: StackDeps = defaultStackDeps(),
): Promise<number> {
  const { fs, cwd, readStdin, log } = deps;
  let raw: string | null;
  if (opts.from !== undefined) {
    const inputPath = resolveInput(opts.from, cwd);
    try {
      raw = fs.readText(inputPath);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return emitError(opts.output, log, `Could not read stack definition file ${inputPath}: ${msg}`, inputPath);
    }
    if (raw === null) {
      return emitError(opts.output, log, `Could not read stack definition file: ${inputPath}`, inputPath);
    }
    if (raw.trim() === '') {
      return emitError(opts.output, log, `Stack definition file is empty: ${inputPath}`, inputPath);
    }
  } else {
    raw = await readStdin();
    if (raw == null || raw.trim() === '') {
      return emitError(
        opts.output,
        log,
        'No stack definition provided (use --from <file> or pipe YAML/JSON on stdin).',
      );
    }
  }

  let stack: Stack;
  try {
    stack = parseStackInput(raw);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return emitError(opts.output, log, msg);
  }

  const target = resolveAgentsFile(opts.file, cwd);
  let before: string;
  try {
    before = fs.readText(target) ?? '';
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return emitError(opts.output, log, `Could not read ${target}: ${msg}`, target);
  }
  const existed = findBlock(before) != null;

  let after: string;
  try {
    if (isUpToDate(before, stack)) {
      if (opts.output === 'json') log(JSON.stringify({ status: 'up-to-date', file: target }, null, 2));
      else log(`= up to date  ${target}`);
      return 0;
    }
    after = upsertBlock(before, stack);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return emitError(opts.output, log, msg, target);
  }

  const status = existed ? 'updated' : before.trim() === '' ? 'created' : 'added';

  if (opts.check) {
    const verb = status === 'updated' ? 'update' : status === 'created' ? 'create' : 'add';
    if (opts.output === 'json') log(JSON.stringify({ status: `would-${status}`, file: target }, null, 2));
    else log(`~ would ${verb} the agent-stack block in ${target}`);
    return 1; // drift
  }

  try {
    fs.writeText(target, after);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return emitError(opts.output, log, `Could not write ${target}: ${msg}`, target);
  }
  if (opts.output === 'json') log(JSON.stringify({ status, file: target }, null, 2));
  else log(`${existed ? '~' : '+'} ${status} the agent-stack block in ${target}`);
  return 0;
}

export interface StackShowOptions {
  file?: string;
  output?: 'text' | 'json';
}

export function runStackShow(opts: StackShowOptions, deps: StackDeps = defaultStackDeps()): number {
  const { fs, cwd, log } = deps;
  const target = resolveAgentsFile(opts.file, cwd);
  let content: string;
  try {
    content = fs.readText(target) ?? '';
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return emitError(opts.output, log, `Could not read ${target}: ${msg}`, target);
  }
  const inspected = inspectStackBlock(content);
  if (inspected.kind === 'none') {
    return emitError(opts.output, log, `No agent-stack block found in ${target}.`, target);
  }
  if (inspected.kind === 'invalid') {
    const msg =
      inspected.reason === 'header'
        ? `Agent-stack block in ${target} has an invalid YAML header: ${inspected.error}`
        : `Agent-stack block in ${target} is malformed: ${inspected.error}`;
    return emitError(opts.output, log, msg, target);
  }
  const { stack } = inspected;
  log(opts.output === 'json' ? JSON.stringify(stack, null, 2) : stringifyYaml(stack, { lineWidth: 0 }).trimEnd());
  return 0;
}

function resolveInput(from: string, cwd: string): string {
  return isAbsolute(from) ? from : join(cwd, from);
}
