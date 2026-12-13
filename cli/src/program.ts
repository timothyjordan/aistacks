import { Command, Option } from 'commander';
import { NAME, VERSION } from './version.js';
import {
  validateSkillShimOptions,
  type SkillShimAction,
  type SkillShimOptions,
} from './skill-shim.js';
import type { StackApplyOptions, StackShowOptions } from './stack/run.js';

export interface SkillCliOpts {
  source?: string;
  global?: boolean;
  local?: boolean;
  copy?: boolean;
  agent: string[];
  all?: boolean;
  yes?: boolean;
  list?: boolean;
}

export interface StackApplyCliOpts {
  from?: string;
  stackFile?: string;
  agentsFile?: string;
  file?: string;
  inline?: boolean;
  agentsMd?: boolean;
  check?: boolean;
  output?: string;
}

export interface StackShowCliOpts {
  stackFile?: string;
  agentsFile?: string;
  file?: string;
  inline?: boolean;
  output?: string;
}

export interface ProgramHandlers {
  onSkill?: (
    action: SkillShimAction,
    skills: string[],
    opts: SkillShimOptions,
  ) => Promise<number> | number;
  onStackApply?: (opts: StackApplyOptions) => Promise<number>;
  onStackShow?: (opts: StackShowOptions) => Promise<number> | number;
}

/** Validate `-o, --output` accepts only `text` or `json`. */
export function parseOutputFormat(raw?: string): 'text' | 'json' {
  if (raw === undefined || raw === 'text') return 'text';
  if (raw === 'json') return 'json';
  throw new Error(`Invalid --output format "${raw}". Expected "text" or "json".`);
}

/** Split positional skill names from trailing pass-through flags/arguments. */
export function splitSkillsAndExtraArgs(
  rawArgs: readonly string[],
  allowSkills: boolean,
): { skills: string[]; extraArgs: string[] } {
  if (!allowSkills) {
    return { skills: [], extraArgs: [...rawArgs] };
  }
  const firstFlagIdx = rawArgs.findIndex((arg) => arg.startsWith('-'));
  if (firstFlagIdx === -1) {
    return { skills: [...rawArgs], extraArgs: [] };
  }
  return {
    skills: rawArgs.slice(0, firstFlagIdx),
    extraArgs: rawArgs.slice(firstFlagIdx),
  };
}

function addSharedSkillScopeFlags(cmd: Command): Command {
  return cmd
    .option('-g, --global', 'act on the user-global skills directory')
    .option('--local', 'omit --global (forwards --project on update; interactive install without -y may still prompt for scope)')
    .option(
      '-a, --agent <name>',
      'restrict to one agent (repeatable)',
      (v: string, acc: string[]) => [...acc, v],
      [],
    )
    .option('-y, --yes', 'apply without prompting')
    .allowUnknownOption()
    .allowExcessArguments();
}

export function skillShimOptsFrom(
  action: SkillShimAction,
  opts: SkillCliOpts,
  extraArgs: string[] = [],
  skills: readonly string[] = [],
): SkillShimOptions {
  const shimOpts: SkillShimOptions = {
    ...(opts.source !== undefined ? { source: opts.source } : {}),
    ...(opts.global ? { global: true } : {}),
    ...(opts.local ? { local: true } : {}),
    ...(opts.copy ? { copy: true } : {}),
    agent: opts.agent ?? [],
    ...(opts.all ? { all: true } : {}),
    ...(opts.yes ? { yes: true } : {}),
    ...(opts.list ? { list: true } : {}),
    extraArgs,
  };
  const validationError = validateSkillShimOptions(action, shimOpts, skills);
  if (validationError) {
    throw new Error(validationError);
  }
  return shimOpts;
}

export function createProgram(handlers: ProgramHandlers = {}): Command {
  const dispatchSkill = async (
    action: SkillShimAction,
    rawArgs: string[],
    opts: SkillCliOpts,
  ) => {
    const { skills, extraArgs } = splitSkillsAndExtraArgs(rawArgs, action !== 'update');
    const shimOpts = skillShimOptsFrom(action, opts, extraArgs, skills);
    if (handlers.onSkill) {
      const code = await handlers.onSkill(action, skills, shimOpts);
      if (code !== 0) process.exitCode = code;
      return;
    }
    const { runSkillShim } = await import('./skill-shim.js');
    const code = runSkillShim(action, skills, shimOpts);
    if (code !== 0) process.exitCode = code;
  };

  const program = new Command();
  program
    .name(NAME)
    .description('Install AI Stacks skills via npx skills and manage project agent stacks.')
    .version(VERSION);

  addSharedSkillScopeFlags(
    program
      .command('install [skills...]')
      .description('Install AI Stacks skills via npx skills add.')
      .option('--source <repo>', 'skill source repository or local path (default: timothyjordan/aistacks)')
      .option('--copy', 'copy files instead of symlinking')
      .option('--all', 'install all skills into all detected agents')
      .option('--list', 'list available skills from the source'),
  ).action((_skills: string[], opts: SkillCliOpts, cmd: Command) =>
    dispatchSkill('install', cmd.args, opts),
  );

  addSharedSkillScopeFlags(
    program
      .command('update')
      .description('Update installed skills via npx skills update.'),
  ).action((opts: SkillCliOpts, cmd: Command) => dispatchSkill('update', cmd.args, opts));

  addSharedSkillScopeFlags(
    program
      .command('uninstall [skills...]')
      .description('Remove AI Stacks skills via npx skills remove.')
      .addOption(
        new Option('--all', 'rejected for safety; specify skill names or run npx skills remove').hideHelp(),
      ),
  ).action((_skills: string[], opts: SkillCliOpts, cmd: Command) =>
    dispatchSkill('uninstall', cmd.args, opts),
  );

  const stack = program
    .command('stack')
    .description('Manage the agent-stack document (.agents/references/agent-stack.md) and AGENTS.md pointer.');

  stack
    .command('apply')
    .description('Write/reconcile the agent-stack document and AGENTS.md pointer from YAML/JSON (--from <file> or stdin).')
    .option('--from <file>', 'read the stack definition from a file instead of stdin')
    .option('--stack-file <path>', 'canonical Tier 3 stack file (default: .agents/references/agent-stack.md)')
    .option('--agents-file <path>', 'Tier 1 AGENTS.md file to update (default: ./AGENTS.md)')
    .option('--file <path>', 'alias for --agents-file')
    .option('--inline', 'write the full stack block directly into AGENTS.md instead of a Tier 3 file')
    .option('--no-agents-md', 'write only the Tier 3 stack file without touching AGENTS.md')
    .option('--check', 'report drift without writing (exit 1 on drift)')
    .option('-o, --output <format>', 'text | json', 'text')
    .action(async (opts: StackApplyCliOpts) => {
      const output = parseOutputFormat(opts.output);
      const args: StackApplyOptions = {
        from: opts.from,
        stackFile: opts.stackFile,
        agentsFile: opts.agentsFile,
        file: opts.file,
        inline: opts.inline,
        noAgentsMd: opts.agentsMd === false ? true : undefined,
        check: opts.check,
        output,
      };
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
    .description('Print the active agent-stack definition.')
    .option('--stack-file <path>', 'canonical Tier 3 stack file (default: .agents/references/agent-stack.md)')
    .option('--agents-file <path>', 'Tier 1 AGENTS.md file for fallback or --inline (default: ./AGENTS.md)')
    .option('--file <path>', 'alias for --agents-file')
    .option('--inline', 'read directly from AGENTS.md instead of the Tier 3 stack file')
    .option('-o, --output <format>', 'text | json', 'text')
    .action(async (opts: StackShowCliOpts) => {
      const output = parseOutputFormat(opts.output);
      const args: StackShowOptions = {
        stackFile: opts.stackFile,
        agentsFile: opts.agentsFile,
        file: opts.file,
        inline: opts.inline,
        output,
      };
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
