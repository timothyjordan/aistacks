import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { win32 as win32Path } from 'node:path';

export const DEFAULT_SKILL_SOURCE = 'timothyjordan/aistacks';

export type SkillShimAction = 'install' | 'update' | 'uninstall';

export interface SkillShimOptions {
  source?: string;
  global?: boolean;
  local?: boolean;
  copy?: boolean;
  agent?: string[];
  all?: boolean;
  yes?: boolean;
  list?: boolean;
  extraArgs?: string[];
  link?: boolean;
  force?: boolean;
  check?: boolean;
  dryRun?: boolean;
  output?: string;
}

export interface SpawnResult {
  status: number | null;
  error?: NodeJS.ErrnoException;
}

export interface SpawnOptions {
  windowsVerbatimArguments?: boolean;
}

export type SpawnFn = (cmd: string, args: string[], options?: SpawnOptions) => SpawnResult;

export interface SkillShimDeps {
  spawn?: SpawnFn;
  log?: (msg: string) => void;
  error?: (msg: string) => void;
}

export interface NpxInvocation {
  cmd: string;
  args: string[];
  windowsVerbatimArguments?: boolean;
}

/** Escape a single argument for `cmd.exe /d /s /c "..."` on Windows without triggering DEP0190. */
export function quoteWin32CmdArg(arg: string): string {
  let escaped = arg;
  if (escaped === '' || /[\s"]/.test(escaped)) {
    escaped = `"${escaped.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\*)$/, '$1$1')}"`;
  }
  return escaped.replace(/[()%!^"<>&|]/g, '^$&');
}

/**
 * Resolve how to execute `npx` for the target platform.
 * On Windows Node 22+, direct `spawnSync('npx.cmd', ...)` throws `EINVAL` (CVE-2024-27980),
 * so prefer invoking `npx-cli.js` directly with `node.exe`, falling back to `cmd.exe /d /s /c`.
 */
export function resolveNpxInvocation(
  platform: NodeJS.Platform = process.platform,
  args: string[],
  env: NodeJS.ProcessEnv = process.env,
  execPath: string = process.execPath,
  exists: (p: string) => boolean = existsSync,
): NpxInvocation {
  if (platform !== 'win32') {
    return { cmd: 'npx', args };
  }

  const candidates: string[] = [];
  const npmExec = env.npm_execpath ?? env.NPM_EXECPATH;
  if (npmExec && /(?:npm|npx)-cli\.js$/i.test(npmExec)) {
    candidates.push(win32Path.join(win32Path.dirname(npmExec), 'npx-cli.js'));
  }
  candidates.push(
    win32Path.join(win32Path.dirname(execPath), 'node_modules', 'npm', 'bin', 'npx-cli.js'),
  );

  for (const candidate of candidates) {
    if (exists(candidate)) {
      return { cmd: execPath, args: [candidate, ...args] };
    }
  }

  const cmdline = ['npx.cmd', ...args].map(quoteWin32CmdArg).join(' ');
  return {
    cmd: 'cmd.exe',
    args: ['/d', '/s', '/c', `"${cmdline}"`],
    windowsVerbatimArguments: true,
  };
}

function defaultSpawn(cmd: string, args: string[], options?: SpawnOptions): SpawnResult {
  const res = spawnSync(cmd, args, {
    stdio: 'inherit',
    ...(options?.windowsVerbatimArguments ? { windowsVerbatimArguments: true } : {}),
  });
  return {
    status: res.status,
    error: res.error ? (res.error as NodeJS.ErrnoException) : undefined,
  };
}

function detectRemovedFlag(opts: SkillShimOptions): string | null {
  if (opts.link) return '--link';
  if (opts.force) return '--force';
  if (opts.check) return '--check';
  if (opts.dryRun) return '--dry-run';
  if (opts.output !== undefined) return '-o/--output';

  for (const arg of opts.extraArgs ?? []) {
    if (arg === '--link' || arg.startsWith('--link=')) return '--link';
    if (arg === '--force' || arg.startsWith('--force=')) return '--force';
    if (arg === '--check' || arg.startsWith('--check=')) return '--check';
    if (arg === '--dry-run' || arg.startsWith('--dry-run=')) return '--dry-run';
    if (
      arg === '-o' ||
      arg === '--output' ||
      arg.startsWith('--output=') ||
      (arg.startsWith('-o') && arg.length > 2)
    ) {
      return '-o/--output';
    }
  }

  return null;
}

function hasAllFlag(opts: SkillShimOptions): boolean {
  if (opts.all) return true;
  return (opts.extraArgs ?? []).some((arg) => arg === '--all' || arg.startsWith('--all='));
}

/** Validate shim options before constructing `npx skills` arguments or spawning a child process. */
export function validateSkillShimOptions(action: SkillShimAction, opts: SkillShimOptions): string | null {
  if (opts.global && opts.local) {
    return 'Conflicting flags: cannot combine --global and --local.';
  }

  const removed = detectRemovedFlag(opts);
  if (removed) {
    return `Flag ${removed} was removed on "aistacks ${action}" when delegating skill management to npx skills. Run "npx skills add --help" for supported options.`;
  }

  if (action === 'install' && opts.source !== undefined && opts.source.trim() === '') {
    return 'Flag --source requires a non-empty repository or path.';
  }

  if (action === 'uninstall' && hasAllFlag(opts)) {
    return 'Refusing to run "aistacks uninstall --all" because it could remove skills installed from other repositories. Name specific skills or run "npx skills remove" directly.';
  }

  return null;
}

/** Build the argument list passed to `npx` for `install`, `update`, or `uninstall`. */
export function buildSkillsArgs(
  action: SkillShimAction,
  skills: string[],
  opts: SkillShimOptions,
): string[] {
  const validationError = validateSkillShimOptions(action, opts);
  if (validationError) {
    throw new Error(validationError);
  }

  const args: string[] =
    action === 'install'
      ? ['skills', 'add', opts.source ?? DEFAULT_SKILL_SOURCE]
      : action === 'update'
        ? ['skills', 'update']
        : ['skills', 'remove'];

  for (const skill of skills) {
    args.push('--skill', skill);
  }

  if (opts.global) args.push('--global');
  if (action === 'install' && opts.copy) args.push('--copy');

  for (const agent of opts.agent ?? []) {
    args.push('--agent', agent);
  }

  if (action === 'install' && opts.all) args.push('--all');
  if (opts.yes) args.push('--yes');
  if (action === 'install' && opts.list) args.push('--list');
  if (opts.extraArgs?.length) args.push(...opts.extraArgs);

  return args;
}

/** Execute `npx skills ...`, handling validation, missing `npx` (ENOENT), and exit code propagation. */
export function runSkillShim(
  action: SkillShimAction,
  skills: string[],
  opts: SkillShimOptions,
  deps: SkillShimDeps = {},
): number {
  const error = deps.error ?? ((msg: string) => console.error(msg));
  const validationError = validateSkillShimOptions(action, opts);
  if (validationError) {
    error(validationError);
    return 1;
  }

  const args = buildSkillsArgs(action, skills, opts);
  const invocation = resolveNpxInvocation(process.platform, args);
  const spawn = deps.spawn ?? defaultSpawn;
  const result = spawn(
    invocation.cmd,
    invocation.args,
    invocation.windowsVerbatimArguments ? { windowsVerbatimArguments: true } : undefined,
  );

  if (result.error) {
    if (result.error.code === 'ENOENT') {
      const fallback = `npx ${args.join(' ')}`;
      error(
        `Could not find "${invocation.cmd}" (Node.js 22+ and npm/npx are required). Run "${fallback}" directly once npx is available.`,
      );
    } else {
      error(`Failed to run "${invocation.cmd}": ${result.error.message}`);
    }
    return 1;
  }

  return result.status ?? 1;
}
