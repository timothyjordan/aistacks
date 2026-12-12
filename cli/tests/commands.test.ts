import { describe, it, expect } from 'vitest';
import {
  computeCommandPlan,
  planCommandUninstall,
  loadCommands,
  withMarker,
  isOurs,
  COMMAND_MARKER,
  type BundledCommand,
} from '../src/skill/commands.ts';
import { agentByName, type PathCtx } from '../src/skill/registry.ts';
import type { SkillFs } from '../src/skill/fsFacade.ts';

/**
 * Slash-command installer (TJ-901). Oracles from intent: install the bundled
 * command into agents that support a commands dir, never overwrite or remove a
 * user's command (ownership marker), idempotent, skip agents with no commands
 * convention.
 */

function fakeFs(initial: Record<string, string> = {}): SkillFs {
  const m = new Map(Object.entries(initial));
  return {
    exists: (p) => m.has(p),
    lstatKind: (p) => (m.has(p) ? 'file' : 'none'),
    readText: (p) => (m.has(p) ? m.get(p)! : null),
    readlink: () => null,
    writeText: (p, c) => void m.set(p, c),
    mkdirp: () => {},
    symlinkDir: () => {},
    rm: (p) => void m.delete(p),
    listDir: (d) =>
      [...m.keys()]
        .filter((k) => k.startsWith(`${d}/`))
        .map((k) => k.slice(d.length + 1))
        .filter((n) => !n.includes('/')),
  };
}

const ctx: PathCtx = { home: '/h', cwd: '/proj', env: {} };
const claude = agentByName('claude')!;
const cursor = agentByName('cursor')!;
const CMD: BundledCommand = { name: 'define-agent-stack', content: 'BODY\n' };
const claudePath = '/h/.claude/commands/define-agent-stack.md';

describe('ownership marker', () => {
  it('withMarker is idempotent and isOurs detects it', () => {
    const once = withMarker('x\n');
    expect(once).toContain(COMMAND_MARKER);
    expect(withMarker(once)).toBe(once);
    expect(isOurs(once)).toBe(true);
    expect(isOurs('a plain user command')).toBe(false);
  });
});

describe('loadCommands', () => {
  it('lists *.md and strips any existing marker', () => {
    const fs = fakeFs({ '/c/define-agent-stack.md': `BODY\n${COMMAND_MARKER}\n`, '/c/readme.txt': 'no' });
    const cmds = loadCommands(fs, '/c');
    expect(cmds.map((c) => c.name)).toEqual(['define-agent-stack']);
    expect(cmds[0]!.content).not.toContain(COMMAND_MARKER);
  });
});

describe('computeCommandPlan', () => {
  it('creates when absent', () => {
    const plan = computeCommandPlan({ agents: [claude], scope: 'global', ctx, fs: fakeFs(), commands: [CMD], force: false });
    expect(plan).toHaveLength(1);
    expect(plan[0]!.status).toBe('create');
    expect(plan[0]!.path).toBe(claudePath);
    expect(plan[0]!.content).toBe(withMarker('BODY\n'));
  });

  it('is up-to-date when our identical file exists', () => {
    const fs = fakeFs({ [claudePath]: withMarker('BODY\n') });
    const plan = computeCommandPlan({ agents: [claude], scope: 'global', ctx, fs, commands: [CMD], force: false });
    expect(plan[0]!.status).toBe('up-to-date');
  });

  it('updates when our file differs', () => {
    const fs = fakeFs({ [claudePath]: withMarker('OLD\n') });
    const plan = computeCommandPlan({ agents: [claude], scope: 'global', ctx, fs, commands: [CMD], force: false });
    expect(plan[0]!.status).toBe('update');
  });

  it('blocks a foreign file (no marker) without --force', () => {
    const fs = fakeFs({ [claudePath]: 'a user command, not ours' });
    const plan = computeCommandPlan({ agents: [claude], scope: 'global', ctx, fs, commands: [CMD], force: false });
    expect(plan[0]!.status).toBe('blocked');
  });

  it('overwrites a foreign file with --force', () => {
    const fs = fakeFs({ [claudePath]: 'a user command, not ours' });
    const plan = computeCommandPlan({ agents: [claude], scope: 'global', ctx, fs, commands: [CMD], force: true });
    expect(plan[0]!.status).toBe('update');
  });

  it('skips agents with no commands convention', () => {
    const plan = computeCommandPlan({ agents: [cursor], scope: 'global', ctx, fs: fakeFs(), commands: [CMD], force: false });
    expect(plan).toHaveLength(0);
  });

  it('couples commands to matching selected skills per agent when selectedSkillsByAgent is provided', () => {
    const selectedUnrelated = new Map([['claude', new Set(['build-on-aws'])]]);
    expect(
      computeCommandPlan({
        agents: [claude],
        scope: 'global',
        ctx,
        fs: fakeFs(),
        commands: [CMD],
        force: false,
        selectedSkillsByAgent: selectedUnrelated,
      }),
    ).toHaveLength(0);

    const selectedMatching = new Map([['claude', new Set(['define-agent-stack'])]]);
    const matched = computeCommandPlan({
      agents: [claude],
      scope: 'global',
      ctx,
      fs: fakeFs(),
      commands: [CMD],
      force: false,
      selectedSkillsByAgent: selectedMatching,
    });
    expect(matched).toHaveLength(1);
    expect(matched[0]!.command).toBe('define-agent-stack');
  });

  it('deduplicates repeated agents targeting the same command path', () => {
    const plan = computeCommandPlan({
      agents: [claude, claude],
      scope: 'global',
      ctx,
      fs: fakeFs(),
      commands: [CMD],
      force: false,
    });
    expect(plan).toHaveLength(1);
  });
});

describe('planCommandUninstall', () => {
  it('removes only our files, never a foreign one', () => {
    const ours = fakeFs({ [claudePath]: withMarker('BODY\n') });
    expect(planCommandUninstall([claude], 'global', ctx, ours, ['define-agent-stack'])).toHaveLength(1);

    const foreign = fakeFs({ [claudePath]: 'mine' });
    expect(planCommandUninstall([claude], 'global', ctx, foreign, ['define-agent-stack'])).toHaveLength(0);

    expect(planCommandUninstall([claude], 'global', ctx, fakeFs(), ['define-agent-stack'])).toHaveLength(0);
  });

  it('scans commands dir for COMMAND_MARKER on full uninstall (omitted commandNames), removing legacy commands too', () => {
    const fs = fakeFs({
      [claudePath]: withMarker('BODY\n'),
      '/h/.claude/commands/legacy-old-command.md': withMarker('LEGACY\n'),
      '/h/.claude/commands/user-custom.md': '# My own slash command\n',
      '/h/.claude/commands/notes.txt': withMarker('not markdown\n'),
    });
    const plan = planCommandUninstall([claude, claude], 'global', ctx, fs);
    expect(plan.map((e) => e.command)).toEqual(['define-agent-stack', 'legacy-old-command']);
  });

  it('full uninstall scan ignores non-bundled files that mention COMMAND_MARKER only mid-body', () => {
    const fs = fakeFs({
      '/h/.claude/commands/mentions-marker.md': `# User doc\nThe tool writes ${COMMAND_MARKER} at the end.\nMore text.\n`,
      '/h/.claude/commands/mid-line-marker.md': `# User doc\n${COMMAND_MARKER}\nExtra user footer\n`,
      '/h/.claude/commands/real-legacy.md': `# Legacy command\n${COMMAND_MARKER}\n`,
    });
    const plan = planCommandUninstall([claude], 'global', ctx, fs);
    expect(plan.map((e) => e.command)).toEqual(['real-legacy']);
  });
});
