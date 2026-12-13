/**
 * `aistacks stack` command logic. Thin IO around the pure block module in
 * agents-md.ts: apply a stack definition (from a file or stdin) to the Tier 3
 * canonical stack document (`.agents/references/agent-stack.md`) and Tier 1
 * pointer block (`AGENTS.md`), or read the active stack back.
 */
import { dirname, isAbsolute, join, normalize, relative, resolve } from 'node:path';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import { stackFs, nodeStackFs, type StackFs } from './fs.js';
import {
  BEGIN_PREFIX,
  findBlock,
  inspectStackBlock,
  isPointerUpToDate,
  isUpToDate,
  normalizeStackObject,
  renderBlock,
  upsertBlock,
  upsertPointerBlock,
  upsertStackDocument,
  type Stack,
  type StackBlockInspection,
} from './agents-md.js';

export const DEFAULT_STACK_REL_PATH = '.agents/references/agent-stack.md';

export { stackFs, nodeStackFs, type StackFs };

export interface StackDeps {
  fs: StackFs;
  cwd: string;
  readStdin: () => Promise<string>;
  log: (msg: string) => void;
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
  from?: string;
  stackFile?: string;
  agentsFile?: string;
  file?: string;
  inline?: boolean;
  noAgentsMd?: boolean;
  check?: boolean;
  output?: 'text' | 'json';
}

export interface StackShowOptions {
  stackFile?: string;
  agentsFile?: string;
  file?: string;
  inline?: boolean;
  output?: 'text' | 'json';
}

type ChangeStatus = 'up-to-date' | 'created' | 'added' | 'updated';
type OverallApplyStatus = ChangeStatus | 'would-change';

interface PlannedWrite {
  kind: 'stackFile' | 'agentsFile';
  path: string;
  label: string;
  existed: boolean;
  status: ChangeStatus;
  after: string | null;
}

class StackTargetError extends Error {
  readonly path: string;
  constructor(path: string, message: string) {
    super(message);
    this.path = path;
  }
}

function resolveFromCwd(p: string, cwd: string): string {
  return isAbsolute(p) ? normalize(p) : join(cwd, p);
}

function resolveTargets(
  opts: { stackFile?: string; agentsFile?: string; file?: string },
  cwd: string,
): { agentsFile: string; stackFile: string; stackRelPath: string } {
  const agentsFile = resolveFromCwd(opts.agentsFile ?? opts.file ?? 'AGENTS.md', cwd);
  const stackFile =
    opts.stackFile !== undefined
      ? resolveFromCwd(opts.stackFile, cwd)
      : join(dirname(agentsFile), DEFAULT_STACK_REL_PATH);
  const stackRelPath = relative(dirname(agentsFile), stackFile).replace(/\\/g, '/');
  return { agentsFile, stackFile, stackRelPath };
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

function readOptionalTarget(fs: StackFs, path: string): string {
  try {
    return fs.readText(path) ?? '';
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new StackTargetError(path, `Could not read ${path}: ${msg}`);
  }
}

function planTarget(
  fs: StackFs,
  kind: 'stackFile' | 'agentsFile',
  path: string,
  label: string,
  checkUpToDate: (content: string) => boolean,
  renderNext: (content: string) => string,
): PlannedWrite {
  const before = readOptionalTarget(fs, path);
  try {
    if (checkUpToDate(before)) {
      return { kind, path, label, existed: true, status: 'up-to-date', after: null };
    }
    const existed = findBlock(before) !== null;
    const after = renderNext(before);
    const status: ChangeStatus = existed ? 'updated' : before.trim() === '' ? 'created' : 'added';
    return { kind, path, label, existed, status, after };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new StackTargetError(path, msg);
  }
}

function overallStatus(plans: PlannedWrite[], isCheck: boolean): OverallApplyStatus {
  const changed = plans.filter((p) => p.status !== 'up-to-date');
  if (changed.length === 0) return 'up-to-date';
  if (isCheck) return 'would-change';
  if (changed.some((p) => p.status === 'updated')) return 'updated';
  if (changed.some((p) => p.status === 'added')) return 'added';
  return 'created';
}

function perFileJsonStatus(plan: PlannedWrite, isCheck: boolean): string {
  if (plan.status === 'up-to-date') return 'up-to-date';
  return isCheck ? `would-${plan.status}` : plan.status;
}

function formatApplyJson(plans: PlannedWrite[], isCheck: boolean): string {
  const payload: Record<string, unknown> = {
    status: overallStatus(plans, isCheck),
  };
  for (const plan of plans) {
    payload[plan.kind] = {
      path: plan.path,
      status: perFileJsonStatus(plan, isCheck),
    };
  }
  return JSON.stringify(payload, null, 2);
}

function logApplyText(plans: PlannedWrite[], isCheck: boolean, log: (msg: string) => void): void {
  for (const plan of plans) {
    if (plan.status === 'up-to-date') {
      log(`= up to date  ${plan.path}`);
      continue;
    }
    if (isCheck) {
      const verb = plan.status === 'updated' ? 'update' : plan.status === 'created' ? 'create' : 'add';
      log(`~ would ${verb} ${plan.label} in ${plan.path}`);
    } else {
      log(`${plan.existed ? '~' : '+'} ${plan.status} ${plan.label} in ${plan.path}`);
    }
  }
}

export async function runStackApply(
  opts: StackApplyOptions,
  deps: StackDeps = defaultStackDeps(),
): Promise<number> {
  const { fs, cwd, readStdin, log } = deps;

  if (opts.inline && opts.noAgentsMd) {
    return emitError(
      opts.output,
      log,
      'Conflicting flags: cannot combine --inline and --no-agents-md.',
    );
  }

  const resolved = resolveTargets(opts, cwd);
  const agentsFile = resolved.agentsFile;
  let stackFile = resolved.stackFile;
  let stackRelPath = resolved.stackRelPath;
  const writeStack = !opts.inline;
  const writeAgents = !opts.noAgentsMd;

  if (writeStack && opts.stackFile === undefined) {
    try {
      const existingAgents = inspectTarget(fs, agentsFile);
      const pointerTarget = parseTier1PointerTarget(existingAgents.content, existingAgents.inspected);
      if (pointerTarget) {
        const baseDir = dirname(agentsFile);
        const isAbsPointer =
          isAbsolute(pointerTarget) ||
          pointerTarget.startsWith('/') ||
          pointerTarget.startsWith('\\') ||
          /^[a-zA-Z]:/.test(pointerTarget);
        const candidateStackFile = resolve(baseDir, pointerTarget);
        const relFromBase = relative(baseDir, candidateStackFile);
        const escapesBase =
          isAbsPointer ||
          relFromBase === '..' ||
          relFromBase.startsWith(`..${'/'}`) ||
          relFromBase.startsWith('..\\') ||
          isAbsolute(relFromBase);
        if (escapesBase) {
          return emitError(
            opts.output,
            log,
            `Refusing to write to Tier 1 pointer path "${pointerTarget}" outside ${baseDir}. Pass --stack-file explicitly if you intend to write there.`,
            agentsFile,
          );
        }
        stackFile = candidateStackFile;
        stackRelPath = relFromBase.replace(/\\/g, '/');
      }
    } catch (err) {
      if (err instanceof StackTargetError) {
        return emitError(opts.output, log, err.message, err.path);
      }
      const msg = err instanceof Error ? err.message : String(err);
      return emitError(opts.output, log, msg, agentsFile);
    }
  }

  if (writeStack && writeAgents && stackFile === agentsFile) {
    return emitError(
      opts.output,
      log,
      `Cannot use the same file for --stack-file and --agents-file (${stackFile}); pass --inline to write directly to AGENTS.md.`,
      stackFile,
    );
  }

  let raw: string | null;
  if (opts.from !== undefined) {
    const inputPath = resolveFromCwd(opts.from, cwd);
    try {
      raw = fs.readText(inputPath);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return emitError(
        opts.output,
        log,
        `Could not read stack definition file ${inputPath}: ${msg}`,
        inputPath,
      );
    }
    if (raw === null) {
      return emitError(
        opts.output,
        log,
        `Could not read stack definition file: ${inputPath}`,
        inputPath,
      );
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

  // Evaluate all active target files before writing anything so --check and
  // validation/fence errors never leave partial edits across files.
  const plans: PlannedWrite[] = [];
  try {
    if (writeStack) {
      plans.push(
        planTarget(
          fs,
          'stackFile',
          stackFile,
          'the agent-stack document',
          (before) => isUpToDate(before, stack),
          (before) => upsertStackDocument(before, stack),
        ),
      );
    }
    if (writeAgents) {
      if (opts.inline) {
        plans.push(
          planTarget(
            fs,
            'agentsFile',
            agentsFile,
            'the agent-stack block',
            (before) => isUpToDate(before, stack),
            (before) => upsertBlock(before, stack),
          ),
        );
      } else {
        plans.push(
          planTarget(
            fs,
            'agentsFile',
            agentsFile,
            'the agent-stack pointer',
            (before) => isPointerUpToDate(before, stack, stackRelPath),
            (before) => upsertPointerBlock(before, stack, stackRelPath),
          ),
        );
      }
    }
  } catch (err) {
    if (err instanceof StackTargetError) {
      return emitError(opts.output, log, err.message, err.path);
    }
    const msg = err instanceof Error ? err.message : String(err);
    return emitError(opts.output, log, msg);
  }

  const hasDrift = plans.some((p) => p.status !== 'up-to-date');

  if (opts.check) {
    if (opts.output === 'json') log(formatApplyJson(plans, true));
    else logApplyText(plans, true, log);
    return hasDrift ? 1 : 0;
  }

  for (const plan of plans) {
    if (plan.after === null) continue;
    try {
      fs.writeText(plan.path, plan.after);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return emitError(opts.output, log, `Could not write ${plan.path}: ${msg}`, plan.path);
    }
  }

  if (opts.output === 'json') log(formatApplyJson(plans, false));
  else logApplyText(plans, false, log);
  return 0;
}

function formatInspectError(
  target: string,
  inspected: Extract<StackBlockInspection, { kind: 'invalid' }>,
): string {
  return inspected.reason === 'header'
    ? `Agent-stack block in ${target} has an invalid YAML header: ${inspected.error}`
    : `Agent-stack block in ${target} is malformed: ${inspected.error}`;
}

const POINTER_HEADER_RE = /^<!-- aistacks:stack:begin: managed by aistacks; edit (.+) or run `aistacks stack apply` -->$/m;

function parseTier1PointerTarget(content: string, inspected: StackBlockInspection): string | null {
  if (inspected.kind !== 'invalid' || inspected.reason !== 'header') return null;
  const span = findBlock(content);
  if (!span) return null;
  const block = content.slice(span.start, span.end).replace(/\r\n/g, '\n');
  if (!block.includes('- **Details:** Read ') || block.includes('```yaml aistacks-stack')) {
    return null;
  }
  const match = POINTER_HEADER_RE.exec(block);
  const target = match?.[1]?.trim();
  return target ? target : null;
}

function printStack(stack: Stack, output: 'text' | 'json' | undefined, log: (msg: string) => void): void {
  log(
    output === 'json'
      ? JSON.stringify(stack, null, 2)
      : stringifyYaml(stack, { lineWidth: 0 }).trimEnd(),
  );
}

function inspectTarget(
  fs: StackFs,
  path: string,
): { content: string; inspected: StackBlockInspection } {
  const content = readOptionalTarget(fs, path);
  return { content, inspected: inspectStackBlock(content) };
}

export function runStackShow(opts: StackShowOptions, deps: StackDeps = defaultStackDeps()): number {
  const { fs, cwd, log } = deps;
  const { agentsFile, stackFile } = resolveTargets(opts, cwd);

  try {
    if (opts.inline) {
      const { inspected } = inspectTarget(fs, agentsFile);
      if (inspected.kind === 'none') {
        return emitError(opts.output, log, `No agent-stack block found in ${agentsFile}.`, agentsFile);
      }
      if (inspected.kind === 'invalid') {
        return emitError(opts.output, log, formatInspectError(agentsFile, inspected), agentsFile);
      }
      printStack(inspected.stack, opts.output, log);
      return 0;
    }

    if (opts.stackFile !== undefined) {
      const { inspected } = inspectTarget(fs, stackFile);
      if (inspected.kind === 'none') {
        return emitError(opts.output, log, `No agent-stack block found in ${stackFile}.`, stackFile);
      }
      if (inspected.kind === 'invalid') {
        return emitError(opts.output, log, formatInspectError(stackFile, inspected), stackFile);
      }
      printStack(inspected.stack, opts.output, log);
      return 0;
    }

    const tier1 = inspectTarget(fs, agentsFile);
    const pointerTarget = parseTier1PointerTarget(tier1.content, tier1.inspected);
    const effectiveStackFile = pointerTarget
      ? resolve(dirname(agentsFile), pointerTarget)
      : stackFile;

    const tier3 = inspectTarget(fs, effectiveStackFile);
    if (tier1.inspected.kind === 'ok' && tier3.inspected.kind === 'ok') {
      if (renderBlock(tier1.inspected.stack) !== renderBlock(tier3.inspected.stack)) {
        return emitError(
          opts.output,
          log,
          `Conflicting agent-stack definitions found in ${effectiveStackFile} and inline in ${agentsFile}. Pass --inline or --stack-file <path> to read one, or run "aistacks stack apply" to reconcile them.`,
          agentsFile,
        );
      }
      printStack(tier3.inspected.stack, opts.output, log);
      return 0;
    }
    if (tier3.inspected.kind === 'ok') {
      printStack(tier3.inspected.stack, opts.output, log);
      return 0;
    }
    if (tier3.inspected.kind === 'invalid') {
      return emitError(
        opts.output,
        log,
        formatInspectError(effectiveStackFile, tier3.inspected),
        effectiveStackFile,
      );
    }

    if (tier1.inspected.kind === 'ok') {
      printStack(tier1.inspected.stack, opts.output, log);
      return 0;
    }
    if (tier1.inspected.kind === 'invalid') {
      if (pointerTarget !== null) {
        return emitError(
          opts.output,
          log,
          `No agent-stack block found in ${effectiveStackFile} or inline in ${agentsFile} (found Tier 1 pointer in ${agentsFile}, but ${effectiveStackFile} is missing, empty, or has no agent-stack block).`,
          effectiveStackFile,
        );
      }
      return emitError(
        opts.output,
        log,
        formatInspectError(agentsFile, tier1.inspected),
        agentsFile,
      );
    }

    return emitError(
      opts.output,
      log,
      `No agent-stack block found in ${effectiveStackFile} or ${agentsFile}.`,
      effectiveStackFile,
    );
  } catch (err) {
    if (err instanceof StackTargetError) {
      return emitError(opts.output, log, err.message, err.path);
    }
    const msg = err instanceof Error ? err.message : String(err);
    return emitError(opts.output, log, msg);
  }
}
