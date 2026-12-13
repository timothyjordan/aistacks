import { Command } from 'commander';
import { NAME, VERSION } from './version.js';

interface SkillCliOpts {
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

function skillRunOptsFrom(
  action: 'install' | 'update' | 'uninstall',
  skills: string[],
  opts: SkillCliOpts,
) {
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
    output: opts.output === 'json' ? ('json' as const) : ('text' as const),
  };
}

async function dispatch(
  action: 'install' | 'update' | 'uninstall',
  skills: string[],
  opts: SkillCliOpts,
) {
  const { runSkill, defaultDeps } = await import('./skill/run.js');
  const runOpts = skillRunOptsFrom(action, skills ?? [], opts);
  const result = await runSkill(runOpts, defaultDeps(runOpts));
  if (result.exitCode !== 0) process.exitCode = result.exitCode;
}

const program = new Command();
program
  .name(NAME)
  .description('Install the AI Stacks agent skills into your coding agents (idempotent).')
  .version(VERSION);

addSkillFlags(
  program
    .command('install [skills...]')
    .description('Install (and update) AI Stacks skills for your coding agents. Omit names to pick interactively.'),
).action((skills: string[], opts: SkillCliOpts) => dispatch('install', skills, opts));

addSkillFlags(
  program
    .command('update')
    .description('Refresh installed AI Stacks skills to the bundled version.'),
).action((opts: SkillCliOpts) => dispatch('update', [], opts));

addSkillFlags(
  program
    .command('uninstall [skills...]')
    .description('Remove AI Stacks skills (omit names to remove all that we installed).'),
).action((skills: string[], opts: SkillCliOpts) => dispatch('uninstall', skills, opts));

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
  .action(async (opts: { from?: string; file?: string; check?: boolean; output?: string }) => {
    const { runStackApply } = await import('./stack/run.js');
    const code = await runStackApply({
      from: opts.from,
      file: opts.file,
      check: opts.check,
      output: opts.output === 'json' ? 'json' : 'text',
    });
    if (code !== 0) process.exitCode = code;
  });

stack
  .command('show')
  .description('Print the agent-stack currently defined in AGENTS.md.')
  .option('--file <path>', 'the AGENTS.md to read (default: ./AGENTS.md)')
  .option('-o, --output <format>', 'text | json', 'text')
  .action(async (opts: { file?: string; output?: string }) => {
    const { runStackShow } = await import('./stack/run.js');
    const code = runStackShow({ file: opts.file, output: opts.output === 'json' ? 'json' : 'text' });
    if (code !== 0) process.exitCode = code;
  });

program.parseAsync(process.argv).catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
