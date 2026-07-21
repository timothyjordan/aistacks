/**
 * `aistacks stack` command logic. Thin IO around the pure block module in
 * agents-md.ts: read the project's AGENTS.md, apply a stack definition (from a
 * file or stdin) by upserting our owned block, and report what changed.
 */
import { isAbsolute, join } from 'node:path';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import { nodeFs, type SkillFs } from '../skill/fsFacade.js';
import { upsertBlock, parseStack, isUpToDate, findBlock, type Stack } from './agents-md.js';

export interface StackDeps {
  fs: SkillFs;
  cwd: string;
  readStdin: () => Promise<string>;
  log: (msg: string) => void;
}

export function defaultStackDeps(): StackDeps {
  return {
    fs: nodeFs(),
    cwd: process.cwd(),
    readStdin: async () => {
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

/** Parse a stack definition (YAML or JSON) into a Stack. Throws on invalid input. */
export function parseStackInput(text: string): Stack {
  const data = parseYaml(text) as Record<string, unknown> | null;
  if (!data || typeof data !== 'object' || typeof data.primitives !== 'object') {
    throw new Error('stack definition must be an object with a `primitives` map');
  }
  return {
    version: typeof data.version === 'number' ? data.version : 1,
    archetype: typeof data.archetype === 'string' ? data.archetype : undefined,
    strategy: typeof data.strategy === 'string' ? data.strategy : undefined,
    primitives: data.primitives as Stack['primitives'],
    build: Array.isArray(data.build) ? (data.build as string[]) : undefined,
  };
}

export async function runStackApply(
  opts: StackApplyOptions,
  deps: StackDeps = defaultStackDeps(),
): Promise<number> {
  const { fs, cwd, readStdin, log } = deps;
  const raw = opts.from ? fs.readText(resolveInput(opts.from, cwd)) : await readStdin();
  if (raw == null || raw.trim() === '') {
    log('No stack definition provided (use --from <file> or pipe YAML/JSON on stdin).');
    return 1;
  }
  const stack = parseStackInput(raw);

  const target = resolveAgentsFile(opts.file, cwd);
  const before = fs.readText(target) ?? '';
  const existed = findBlock(before) != null;

  if (isUpToDate(before, stack)) {
    if (opts.output === 'json') log(JSON.stringify({ status: 'up-to-date', file: target }, null, 2));
    else log(`= up to date  ${target}`);
    return 0;
  }

  const after = upsertBlock(before, stack);
  const status = existed ? 'updated' : before.trim() === '' ? 'created' : 'added';

  if (opts.check) {
    const verb = status === 'updated' ? 'update' : status === 'created' ? 'create' : 'add';
    if (opts.output === 'json') log(JSON.stringify({ status: `would-${status}`, file: target }, null, 2));
    else log(`~ would ${verb} the agent-stack block in ${target}`);
    return 1; // drift
  }

  fs.writeText(target, after);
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
  const content = fs.readText(target) ?? '';
  const stack = parseStack(content);
  if (!stack) {
    log(`No agent-stack block found in ${target}.`);
    return 1;
  }
  log(opts.output === 'json' ? JSON.stringify(stack, null, 2) : stringifyYaml(stack, { lineWidth: 0 }).trimEnd());
  return 0;
}

function resolveInput(from: string, cwd: string): string {
  return isAbsolute(from) ? from : join(cwd, from);
}
