import { Command } from 'commander';
import { NAME, VERSION } from './version.js';
import type { SkillAction, SkillRunOptions } from './skill/run.js';

export interface SkillCliOpts {
  global?: boolean;
  local?: boolean;
  link?: boolean;
  copy?: boolean;
  agent: string[];
  all?: boolean;
  check?: boolean;
  dryRun?: boolean;
  force?: boolean;
  yes?: boolean;
  output?: string;
}

export interface StackApplyCliOpts {
  from?: string;
  file?: string;
  check?: boolean;
  output?: string;
}

export interface StackShowCliOpts {
  file?: string;
  output?: string;
}

export interface ProgramHandlers {
  onSkill?: (opts: SkillRunOptions) => Promise<number>;
  onStackApply?: (opts: { from?: string; file?: string; check?: boolean; output: 'text' | 'json' }) => Promise<number>;
  onStackShow?: (opts: { file?: string; output: 'text' | 'json' }) => Promise<number> | number;
}

/** Validate `-o, --output` accepts only `text` or `json`. */
export function parseOutputFormat(raw?: string): 'text' | 'json' {
  if (raw === undefined || raw === 'text') return 'text';
  if (raw === 'json') return 'json';
  throw new Error(`Invalid --output format "${raw}". Expected "text" or "json".`);
}

/** Flags shared by install / uninstall / update (all drive the skill installer). */
function addSkillFlags(cmd: Command): Command {
  return cmd
    .option('--global', 'act on the home dir (default)')
    .option('--local', 'act on the current project instead of the home dir')
    .option('--link', 'symlink mode: one shared copy in .agents/skills, linked from each agent')
    .option('--copy', 'copy mode: a SKILL.md per agent (default)')
    .option('--agent <name>', 'restrict to one agent (repeatable)', (v: string, acc: string[]) => [...acc, v], [])
    .option('--all', 'select every skill (and detected agents) without prompting')
    .option('--check', 'report drift without writing (exit 1 on drift)')
    .option('--dry-run', 'alias for --check')
    .option('--force', 'overwrite foreign/unowned files or symlinks at target paths')
    .option('-y, --yes', 'apply without prompting')
    .option('-o, --output <format>', 'text | json', 'text');
}

export function skillRunOptsFrom(
  action: SkillAction,
  skills: string[],
  opts: SkillCliOpts,
): SkillRunOptions {
  if (opts.global && opts.local) {
    throw new Error('Conflicting flags: cannot combine --global and --local.');
  }
  if (opts.copy && opts.link) {
    throw new Error('Conflicting flags: cannot combine --copy and --link.');
  }
  const output = parseOutputFormat(opts.output);
  return {
    action,
    global: opts.global,
    local: opts.local,
    link: opts.link,
    copy: opts.copy,
    agent: opts.agent,
    skills,
    all: opts.all,
    check: opts.check || opts.dryRun,
    force: opts.force,
    yes: opts.yes,
    output,
  };
}

export function createProgram(handlers: ProgramHandlers = {}): Command {
  const dispatchSkill = async (action: SkillAction, skills: string[], opts: SkillCliOpts) => {
    const runOpts = skillRunOptsFrom(action, skills ?? [], opts);
    if (handlers.onSkill) {
      const code = await handlers.onSkill(runOpts);
      if (code !== 0) process.exitCode = code;
      return;
    }
    const { runSkill, defaultDeps } = await import('./skill/run.js');
    const result = await runSkill(runOpts, defaultDeps(runOpts));
    if (result.exitCode !== 0) process.exitCode = result.exitCode;
  };

  const program = new Command();
  program
    .name(NAME)
    .description('Install the AI Stacks agent skills into your coding agents (idempotent).')
    .version(VERSION);

  addSkillFlags(
    program
      .command('install [skills...]')
      .description('Install (and update) AI Stacks skills for your coding agents. Omit names to pick interactively.'),
  ).action((skills: string[], opts: SkillCliOpts) => dispatchSkill('install', skills, opts));

  addSkillFlags(
    program
      .command('update')
      .description('Refresh installed AI Stacks skills to the bundled version.'),
  ).action((opts: SkillCliOpts) => dispatchSkill('update', [], opts));

  addSkillFlags(
    program
      .command('uninstall [skills...]')
      .description('Remove AI Stacks skills (omit names to remove all that we installed).'),
  ).action((skills: string[], opts: SkillCliOpts) => dispatchSkill('uninstall', skills, opts));

  const stack = program
    .command('stack')
    .description('Manage the agent-stack block in your project AGENTS.md.');

  stack
    .command('apply')
    .description('Write/reconcile the agent-stack block from a YAML/JSON definition (--from <file> or stdin).')
    .option('--from <file>', 'read the stack definition from a file instead of stdin')
    .option('--file <path>', 'the AGENTS.md to write (default: ./AGENTS.md)')
    .option('--check', 'report drift without writing (exit 1 on drift)')
    .option('-o, --output <format>', 'text | json', 'text')
    .action(async (opts: StackApplyCliOpts) => {
      const output = parseOutputFormat(opts.output);
      const args = { from: opts.from, file: opts.file, check: opts.check, output };
      if (handlers.onStackApply) {
        const code = await handlers.onStackApply(args);
        if (code !== 0) process.exitCode = code;
        return;
      }
      const { runStackApply } = await import('./stack/run.js');
      const code = await runStackApply(args);
      if (code !== 0) process.exitCode = code;
    });

  stack
    .command('show')
    .description('Print the agent-stack currently defined in AGENTS.md.')
    .option('--file <path>', 'the AGENTS.md to read (default: ./AGENTS.md)')
    .option('-o, --output <format>', 'text | json', 'text')
    .action(async (opts: StackShowCliOpts) => {
      const output = parseOutputFormat(opts.output);
      const args = { file: opts.file, output };
      if (handlers.onStackShow) {
        const code = await handlers.onStackShow(args);
        if (code !== 0) process.exitCode = code;
        return;
      }
      const { runStackShow } = await import('./stack/run.js');
      const code = runStackShow(args);
      if (code !== 0) process.exitCode = code;
    });

  return program;
}
