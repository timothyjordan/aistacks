import { describe, it, expect, beforeEach } from 'vitest';
import {
  chmodSync,
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  existsSync,
  symlinkSync,
  lstatSync,
  readlinkSync,
  readdirSync,
  rmSync,
  statSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, normalize } from 'node:path';
import {
  runStackApply,
  runStackShow,
  parseStackInput,
  defaultStackDeps,
  stackFs,
  type StackDeps,
} from '../src/stack/run.ts';
import { renderBlock, REPORIG_START, REPORIG_END, type Stack } from '../src/stack/agents-md.ts';

/**
 * Integration over the composer's deterministic write path (stack/run.ts) on both
 * in-memory fakes and the real filesystem in throwaway temp dirs. Covers Three-Tier
 * Progressive Disclosure (Tier 3 `.agents/references/agent-stack.md` + Tier 1
 * `AGENTS.md` pointer), legacy inline fallback/migration, `reporig` fence
 * coexistence, and hardened atomic/symlink-preserving I/O.
 */

const FOREIGN = '# AGENTS.md\n\nProject rules. Do not touch.\n\n## Conventions\n- Use pnpm.\n';
const STACK_A =
  'version: 1\nprimitives:\n  model: { provider: anthropic, choice: "Claude Opus 4.x", maturity: GA }\n';
const STACK_B =
  'version: 1\nprimitives:\n  model: { provider: openai, choice: "GPT-5.5", maturity: GA }\n';

const sampleStack: Stack = {
  version: 1,
  archetype: 'coding-agent',
  strategy: 'multi-vendor',
  primitives: {
    model: { provider: 'anthropic', choice: 'Claude Opus 4.x', maturity: 'GA' },
    sandbox: { provider: 'e2b', choice: 'E2B', maturity: 'GA' },
    triggers: { provider: 'none', why: 'IDE only' },
  },
  build: ['Wire the loop.'],
};

function memDeps(initial: Record<string, string> = {}, stdin = ''): {
  deps: StackDeps;
  files: Map<string, string>;
  logs: string[];
} {
  const files = new Map<string, string>(Object.entries(initial));
  if (!files.has('/work/stack.yaml')) {
    files.set('/work/stack.yaml', STACK_A);
  }
  const logs: string[] = [];
  const fs: StackDeps['fs'] = {
    readText: (p) => files.get(normalize(p)) ?? null,
    writeText: (p, content) => {
      files.set(normalize(p), content);
    },
  };
  return {
    deps: { fs, cwd: '/work', readStdin: async () => stdin, log: (m) => logs.push(m) },
    files,
    logs,
  };
}

let dir: string;
let logs: string[];
function deps(stdin = ''): StackDeps {
  logs = [];
  return { fs: stackFs(), cwd: dir, readStdin: async () => stdin, log: (m) => logs.push(m) };
}
const agentsPath = () => join(dir, 'AGENTS.md');
const stackDocPath = () => join(dir, '.agents', 'references', 'agent-stack.md');
const readAgents = () => readFileSync(agentsPath(), 'utf8');
const readStackDoc = () => readFileSync(stackDocPath(), 'utf8');

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aistacks-stack-'));
});

describe('runStackApply', () => {
  it('default apply writes Tier 3 .agents/references/agent-stack.md and Tier 1 pointer in AGENTS.md', async () => {
    const { deps: mDeps, files } = memDeps();
    const code = await runStackApply({ from: 'stack.yaml' }, mDeps);
    expect(code).toBe(0);
    expect(files.get('/work/.agents/references/agent-stack.md')).toContain('```yaml aistacks-stack');
    const agents = files.get('/work/AGENTS.md') ?? '';
    expect(agents).toContain('.agents/references/agent-stack.md');
    expect(agents).not.toContain('```yaml aistacks-stack');
  });

  it('writes the Tier 1 pointer while preserving foreign content, then is idempotent', async () => {
    writeFileSync(agentsPath(), FOREIGN);
    writeFileSync(join(dir, 'stack.yaml'), STACK_A);

    expect(await runStackApply({ from: 'stack.yaml' }, deps())).toBe(0);
    const afterAgents = readAgents();
    const afterStack = readStackDoc();
    expect(afterAgents.startsWith(FOREIGN)).toBe(true);
    expect(afterAgents).toContain('<!-- aistacks:stack:begin');
    expect(afterAgents).toContain('.agents/references/agent-stack.md');
    expect(afterAgents).not.toContain('Claude Opus 4.x');
    expect(afterStack).toContain('<!-- aistacks:stack:begin');
    expect(afterStack).toContain('Claude Opus 4.x');

    // Re-apply the same stack: up to date, both files byte-identical.
    expect(await runStackApply({ from: 'stack.yaml' }, deps())).toBe(0);
    expect(logs.join('\n')).toMatch(/up to date/i);
    expect(readAgents()).toBe(afterAgents);
    expect(readStackDoc()).toBe(afterStack);
  });

  it('updates only the owned blocks when the stack changes, leaving foreign content intact', async () => {
    writeFileSync(agentsPath(), FOREIGN);
    writeFileSync(join(dir, 'stack.yaml'), STACK_A);
    await runStackApply({ from: 'stack.yaml' }, deps());

    writeFileSync(join(dir, 'stack.yaml'), STACK_B);
    expect(await runStackApply({ from: 'stack.yaml' }, deps())).toBe(0);
    const afterAgents = readAgents();
    const afterStack = readStackDoc();
    expect(afterAgents.startsWith(FOREIGN)).toBe(true);
    expect(afterAgents.split('<!-- aistacks:stack:end -->').length - 1).toBe(1);
    expect(afterStack).toContain('GPT-5.5');
    expect(afterStack).not.toContain('Claude Opus 4.x');
    expect(afterStack.split('<!-- aistacks:stack:end -->').length - 1).toBe(1);
  });

  it('resolves default stackFile relative to dirname(agentsFile) when --file points outside cwd (Review Focus 3)', async () => {
    const { deps: mDeps, files } = memDeps();
    const code = await runStackApply({ from: 'stack.yaml', file: '/other-repo/AGENTS.md' }, mDeps);
    expect(code).toBe(0);
    expect(files.has('/other-repo/.agents/references/agent-stack.md')).toBe(true);
    expect(files.has('/work/.agents/references/agent-stack.md')).toBe(false);
    expect(files.get('/other-repo/AGENTS.md')).toContain('.agents/references/agent-stack.md');
    expect(files.get('/other-repo/AGENTS.md')).not.toContain('../');
  });

  it('computes relative pointer path when explicit --agents-file and --stack-file live in different directories', async () => {
    const { deps: mDeps, files } = memDeps();
    const code = await runStackApply(
      {
        from: 'stack.yaml',
        agentsFile: 'packages/app/AGENTS.md',
        stackFile: '.agents/references/agent-stack.md',
      },
      mDeps,
    );
    expect(code).toBe(0);
    expect(files.has('/work/.agents/references/agent-stack.md')).toBe(true);
    expect(files.get('/work/packages/app/AGENTS.md')).toContain('../../.agents/references/agent-stack.md');
  });

  it('--check exits 1 and writes neither file when only one of the two files has drift (Review Focus 4)', async () => {
    const { deps: mDeps, files } = memDeps();
    await runStackApply({ from: 'stack.yaml' }, mDeps);
    files.delete('/work/AGENTS.md'); // stackFile is up to date, agentsFile drifted
    const beforeStack = files.get('/work/.agents/references/agent-stack.md');
    const code1 = await runStackApply({ from: 'stack.yaml', check: true }, mDeps);
    expect(code1).toBe(1);
    expect(files.has('/work/AGENTS.md')).toBe(false);
    expect(files.get('/work/.agents/references/agent-stack.md')).toBe(beforeStack);

    // Also test the symmetric case: agentsFile is up to date, stackFile drifted.
    await runStackApply({ from: 'stack.yaml' }, mDeps);
    const beforeAgents = files.get('/work/AGENTS.md');
    files.delete('/work/.agents/references/agent-stack.md');
    const code2 = await runStackApply({ from: 'stack.yaml', check: true }, mDeps);
    expect(code2).toBe(1);
    expect(files.has('/work/.agents/references/agent-stack.md')).toBe(false);
    expect(files.get('/work/AGENTS.md')).toBe(beforeAgents);
  });

  it('--check reports drift (exit 1) without writing when stack changes', async () => {
    writeFileSync(join(dir, 'stack.yaml'), STACK_A);
    await runStackApply({ from: 'stack.yaml' }, deps());
    const beforeAgents = readAgents();
    const beforeStack = readStackDoc();

    writeFileSync(join(dir, 'stack.yaml'), STACK_B);
    expect(await runStackApply({ from: 'stack.yaml', check: true }, deps())).toBe(1);
    expect(readAgents()).toBe(beforeAgents);
    expect(readStackDoc()).toBe(beforeStack);
  });

  it('rejects --inline combined with --no-agents-md with exit code 1', async () => {
    const { deps: mDeps, files, logs: mLogs } = memDeps();
    const code = await runStackApply({ from: 'stack.yaml', inline: true, noAgentsMd: true }, mDeps);
    expect(code).toBe(1);
    expect(mLogs.join('\n')).toMatch(/inline.*no-agents-md/i);
    expect(files.has('/work/AGENTS.md')).toBe(false);
    expect(files.has('/work/.agents/references/agent-stack.md')).toBe(false);
  });

  it('rejects --stack-file and --agents-file resolving to the same path in two-file mode', async () => {
    const { deps: mDeps, files, logs: mLogs } = memDeps();
    const code = await runStackApply(
      { from: 'stack.yaml', agentsFile: 'AGENTS.md', stackFile: 'AGENTS.md' },
      mDeps,
    );
    expect(code).toBe(1);
    expect(mLogs.join('\n')).toMatch(/same/i);
    expect(files.has('/work/AGENTS.md')).toBe(false);
  });

  it('migrates legacy inline AGENTS.md block on apply and falls back to it on show', async () => {
    const { deps: mDeps, files, logs: mLogs } = memDeps({
      '/work/AGENTS.md': `# AGENTS.md\n\n${renderBlock(sampleStack)}\n`,
    });
    expect(runStackShow({}, mDeps)).toBe(0);
    expect(mLogs.join('\n')).toContain('anthropic');

    const code = await runStackApply({ from: 'stack.yaml' }, mDeps);
    expect(code).toBe(0);
    expect(files.get('/work/.agents/references/agent-stack.md')).toContain('```yaml aistacks-stack');
    expect(files.get('/work/AGENTS.md')).not.toContain('```yaml aistacks-stack');
    expect(files.get('/work/AGENTS.md')).toContain('.agents/references/agent-stack.md');
  });

  it('places pointer above reporig fence and avoids partial writes when reporig fence is malformed', async () => {
    const reporigDoc = `# AGENTS.md\n\nNotes.\n\n${REPORIG_START}\n## Rules\n${REPORIG_END}\n`;
    const valid = memDeps({ '/work/AGENTS.md': reporigDoc });
    expect(await runStackApply({ from: 'stack.yaml' }, valid.deps)).toBe(0);
    const updatedAgents = valid.files.get('/work/AGENTS.md') ?? '';
    expect(updatedAgents.indexOf('<!-- aistacks:stack:end -->')).toBeLessThan(
      updatedAgents.indexOf(REPORIG_START),
    );
    expect(updatedAgents).toContain(`${REPORIG_START}\n## Rules\n${REPORIG_END}`);

    // Malformed reporig fence in AGENTS.md must fail BEFORE creating Tier 3 stackFile.
    const broken = memDeps({ '/work/AGENTS.md': `# AGENTS.md\n\n${REPORIG_START}\n## Unclosed\n` });
    expect(await runStackApply({ from: 'stack.yaml' }, broken.deps)).toBe(1);
    expect(broken.logs.join('\n')).toMatch(/malformed reporig fence/i);
    expect(broken.files.has('/work/.agents/references/agent-stack.md')).toBe(false);

    // Existing aistacks block inside reporig fence must fail BEFORE creating Tier 3 stackFile.
    const insideFence = memDeps({
      '/work/AGENTS.md': `# AGENTS.md\n\n${REPORIG_START}\n${renderBlock(sampleStack)}\n${REPORIG_END}\n`,
    });
    expect(await runStackApply({ from: 'stack.yaml' }, insideFence.deps)).toBe(1);
    expect(insideFence.logs.join('\n')).toMatch(/inside.*reporig/i);
    expect(insideFence.files.has('/work/.agents/references/agent-stack.md')).toBe(false);
  });

  it('--no-agents-md writes only the Tier 3 file and --inline writes only AGENTS.md', async () => {
    const { deps: noAgentsDeps, files } = memDeps();
    expect(await runStackApply({ from: 'stack.yaml', noAgentsMd: true }, noAgentsDeps)).toBe(0);
    expect(files.has('/work/.agents/references/agent-stack.md')).toBe(true);
    expect(files.has('/work/AGENTS.md')).toBe(false);

    const inline = memDeps({ '/work/AGENTS.md': FOREIGN });
    expect(await runStackApply({ from: 'stack.yaml', inline: true }, inline.deps)).toBe(0);
    expect(inline.files.has('/work/.agents/references/agent-stack.md')).toBe(false);
    expect(inline.files.get('/work/AGENTS.md')).toContain('```yaml aistacks-stack');
    expect(inline.files.get('/work/AGENTS.md')?.startsWith(FOREIGN)).toBe(true);

    // Inline idempotency
    inline.logs.length = 0;
    expect(await runStackApply({ from: 'stack.yaml', inline: true }, inline.deps)).toBe(0);
    expect(inline.logs.join('\n')).toMatch(/up to date/i);
  });

  it('emits structured JSON status for two-file, --no-agents-md, --inline, and --check runs', async () => {
    // 1. Default two-file create
    const two = memDeps();
    expect(await runStackApply({ from: 'stack.yaml', output: 'json' }, two.deps)).toBe(0);
    const createdJson = JSON.parse(two.logs.join('\n'));
    expect(createdJson).toEqual({
      status: 'created',
      stackFile: { path: '/work/.agents/references/agent-stack.md', status: 'created' },
      agentsFile: { path: '/work/AGENTS.md', status: 'created' },
    });

    // 2. Up to date JSON (both normal and --check)
    two.logs.length = 0;
    expect(await runStackApply({ from: 'stack.yaml', output: 'json' }, two.deps)).toBe(0);
    const upToDateJson = JSON.parse(two.logs.join('\n'));
    expect(upToDateJson).toEqual({
      status: 'up-to-date',
      stackFile: { path: '/work/.agents/references/agent-stack.md', status: 'up-to-date' },
      agentsFile: { path: '/work/AGENTS.md', status: 'up-to-date' },
    });

    two.logs.length = 0;
    expect(await runStackApply({ from: 'stack.yaml', check: true, output: 'json' }, two.deps)).toBe(0);
    expect(JSON.parse(two.logs.join('\n'))).toEqual(upToDateJson);

    // 3. Partial drift --check JSON
    two.files.delete('/work/AGENTS.md');
    two.logs.length = 0;
    expect(await runStackApply({ from: 'stack.yaml', check: true, output: 'json' }, two.deps)).toBe(1);
    const checkJson = JSON.parse(two.logs.join('\n'));
    expect(checkJson).toEqual({
      status: 'would-change',
      stackFile: { path: '/work/.agents/references/agent-stack.md', status: 'up-to-date' },
      agentsFile: { path: '/work/AGENTS.md', status: 'would-created' },
    });

    // 4. --no-agents-md JSON omits agentsFile
    const noAgents = memDeps();
    expect(
      await runStackApply({ from: 'stack.yaml', noAgentsMd: true, output: 'json' }, noAgents.deps),
    ).toBe(0);
    const noAgentsJson = JSON.parse(noAgents.logs.join('\n'));
    expect(noAgentsJson).toEqual({
      status: 'created',
      stackFile: { path: '/work/.agents/references/agent-stack.md', status: 'created' },
    });

    // 5. --inline JSON omits stackFile
    const inline = memDeps({ '/work/AGENTS.md': FOREIGN });
    expect(
      await runStackApply({ from: 'stack.yaml', inline: true, output: 'json' }, inline.deps),
    ).toBe(0);
    const inlineJson = JSON.parse(inline.logs.join('\n'));
    expect(inlineJson).toEqual({
      status: 'added',
      agentsFile: { path: '/work/AGENTS.md', status: 'added' },
    });
  });

  it('reads the stack definition from stdin', async () => {
    expect(await runStackApply({}, deps(STACK_A))).toBe(0);
    expect(existsSync(stackDocPath())).toBe(true);
    expect(existsSync(agentsPath())).toBe(true);
    expect(readStackDoc()).toContain('anthropic');
    expect(readAgents()).toContain('.agents/references/agent-stack.md');
  });

  it('errors (exit 1) on empty input', async () => {
    expect(await runStackApply({}, deps(''))).toBe(1);
    expect(logs.join('\n')).toMatch(/no stack definition/i);
  });
});

describe('runStackShow', () => {
  it('prints the parsed stack from Tier 3 file, and a hand-edit survives', async () => {
    writeFileSync(join(dir, 'stack.yaml'), STACK_A);
    await runStackApply({ from: 'stack.yaml' }, deps());

    // Show reflects what was applied.
    expect(runStackShow({}, deps())).toBe(0);
    expect(logs.join('\n')).toContain('anthropic');

    // Simulate the user hand-editing the YAML header in .agents/references/agent-stack.md.
    writeFileSync(stackDocPath(), readStackDoc().replace('anthropic', 'openai'));
    expect(runStackShow({}, deps())).toBe(0);
    expect(logs.join('\n')).toContain('openai');
    expect(logs.join('\n')).not.toContain('anthropic');
  });

  it('respects --inline by reading AGENTS.md directly and ignoring Tier 3 file', async () => {
    const inlineStack: Stack = { version: 1, primitives: { model: { provider: 'openai' } } };
    const { deps: mDeps, logs: mLogs } = memDeps({
      '/work/.agents/references/agent-stack.md': `# Agent stack\n\n${renderBlock(sampleStack)}\n`,
      '/work/AGENTS.md': `# AGENTS.md\n\n${renderBlock(inlineStack)}\n`,
    });
    expect(runStackShow({ inline: true }, mDeps)).toBe(0);
    expect(mLogs.join('\n')).toContain('openai');
    expect(mLogs.join('\n')).not.toContain('anthropic');

    // Without --inline or --stack-file, differing Tier 3 and inline stacks report a conflict
    // rather than silently returning stale choices.
    mLogs.length = 0;
    expect(runStackShow({}, mDeps)).toBe(1);
    expect(mLogs.join('\n')).toMatch(/Conflicting agent-stack definitions/i);

    mLogs.length = 0;
    expect(runStackShow({ stackFile: '.agents/references/agent-stack.md' }, mDeps)).toBe(0);
    expect(mLogs.join('\n')).toContain('anthropic');

    // When both files hold identical stacks, bare stack show succeeds cleanly.
    const same = memDeps({
      '/work/.agents/references/agent-stack.md': `# Agent stack\n\n${renderBlock(inlineStack)}\n`,
      '/work/AGENTS.md': `# AGENTS.md\n\n${renderBlock(inlineStack)}\n`,
    });
    expect(runStackShow({}, same.deps)).toBe(0);
    expect(same.logs.join('\n')).toContain('openai');
  });

  it('falls back to legacy inline AGENTS.md when Tier 3 file has prose only, and resolves --file outside cwd', async () => {
    const { deps: mDeps, logs: mLogs } = memDeps({
      '/work/.agents/references/agent-stack.md': '# Agent stack\n\nNotes only, no stack block.\n',
      '/work/AGENTS.md': `# AGENTS.md\n\n${renderBlock(sampleStack)}\n`,
    });
    expect(runStackShow({}, mDeps)).toBe(0);
    expect(mLogs.join('\n')).toContain('anthropic');

    // --file outside cwd checks /other-repo/.agents/references/agent-stack.md first.
    const other = memDeps();
    expect(await runStackApply({ from: 'stack.yaml', file: '/other-repo/AGENTS.md' }, other.deps)).toBe(0);
    expect(runStackShow({ file: '/other-repo/AGENTS.md' }, other.deps)).toBe(0);
    expect(other.logs.join('\n')).toContain('anthropic');
  });

  it('returns 1 and names both checked paths when neither file has a stack', () => {
    writeFileSync(agentsPath(), FOREIGN);
    expect(runStackShow({}, deps())).toBe(1);
    const out = logs.join('\n');
    expect(out).toMatch(/no agent-stack block/i);
    expect(out).toContain(stackDocPath());
    expect(out).toContain(agentsPath());

    expect(runStackShow({ output: 'json' }, deps())).toBe(1);
    const jsonOut = JSON.parse(logs.join('\n'));
    expect(jsonOut.ok).toBe(false);
    expect(jsonOut.error).toContain(stackDocPath());
    expect(jsonOut.error).toContain(agentsPath());
  });

  it('returns 1 naming both paths when AGENTS.md only holds a Tier 1 pointer and Tier 3 file is missing', async () => {
    const { deps: mDeps, files, logs: mLogs } = memDeps();
    await runStackApply({ from: 'stack.yaml' }, mDeps);
    files.delete('/work/.agents/references/agent-stack.md');

    expect(runStackShow({}, mDeps)).toBe(1);
    const out = mLogs.join('\n');
    expect(out).toMatch(/no agent-stack block/i);
    expect(out).toContain('/work/.agents/references/agent-stack.md');
    expect(out).toContain('/work/AGENTS.md');
  });

  it('reports the YAML validation error (not missing block) when an existing block is invalid', async () => {
    writeFileSync(join(dir, 'stack.yaml'), STACK_A);
    await runStackApply({ from: 'stack.yaml' }, deps());

    // Hand-edit the YAML header in Tier 3 file to an invalid non-string `choice: 4.5`.
    writeFileSync(stackDocPath(), readStackDoc().replace('"Claude Opus 4.x"', '4.5'));

    // Text mode: names the invalid field instead of claiming no block exists.
    expect(runStackShow({}, deps())).toBe(1);
    const textOut = logs.join('\n');
    expect(textOut).toMatch(/invalid yaml header/i);
    expect(textOut).toContain('model.choice');
    expect(textOut).not.toMatch(/no agent-stack block/i);

    // JSON mode: valid JSON with the validation error, not missing block.
    expect(runStackShow({ output: 'json' }, deps())).toBe(1);
    const jsonOut = JSON.parse(logs.join('\n'));
    expect(jsonOut.ok).toBe(false);
    expect(jsonOut.error).toMatch(/invalid yaml header/i);
    expect(jsonOut.error).toContain('model.choice');
    expect(jsonOut.error).not.toMatch(/no agent-stack block/i);

    // Also verify invalid YAML header in legacy inline AGENTS.md when Tier 3 is absent.
    const legacyInvalid = memDeps({
      '/work/AGENTS.md': `# AGENTS.md\n\n${renderBlock(sampleStack).replace('"Claude Opus 4.x"', '4.5')}\n`,
    });
    expect(runStackShow({}, legacyInvalid.deps)).toBe(1);
    expect(legacyInvalid.logs.join('\n')).toMatch(/invalid yaml header/i);
    expect(legacyInvalid.logs.join('\n')).toContain('model.choice');
  });
});

describe('parseStackInput', () => {
  it('throws on input without a primitives map', () => {
    expect(() => parseStackInput('version: 1\n')).toThrow();
    expect(() => parseStackInput('not yaml: [')).toThrow();
    expect(() => parseStackInput('version: 1\nprimitives: null\n')).toThrow(/primitives/i);
    expect(() => parseStackInput('version: 1\nprimitives: []\n')).toThrow(/primitives/i);
    expect(() => parseStackInput('version: 1\nprimitives:\n  model:\n    provider: 123\n')).toThrow(/provider/i);
    expect(() =>
      parseStackInput('version: 1\nprimitives:\n  __proto__:\n    provider: evil\n'),
    ).toThrow(/reserved key/i);
    expect(() =>
      parseStackInput(
        'version: 1\nprimitives:\n  model:\n    provider: anthropic\n    why: "<!-- aistacks:stack:end -->"\n',
      ),
    ).toThrow(/block markers/i);
  });

  it('parses a valid definition and treats null archetype/strategy as undefined', () => {
    const s = parseStackInput(STACK_A);
    expect(s.primitives.model!.provider).toBe('anthropic');

    const withNulls = parseStackInput(
      'version: 1\narchetype: null\nstrategy: null\nprimitives:\n  model: { provider: anthropic }\n',
    );
    expect(withNulls.archetype).toBeUndefined();
    expect(withNulls.strategy).toBeUndefined();
  });
});

describe('hardening: CLI I/O, JSON errors, and symlink-preserving atomic writes', () => {
  function realDeps(stdin = ''): StackDeps {
    logs = [];
    return { fs: stackFs(), cwd: dir, readStdin: async () => stdin, log: (m) => logs.push(m) };
  }

  it('stackFs().readText returns null only on ENOENT and rethrows non-ENOENT errors', () => {
    const fs = stackFs();
    expect(fs.readText(join(dir, 'missing.txt'))).toBeNull();
    const subDir = join(dir, 'subdir');
    mkdirSync(subDir);
    expect(() => fs.readText(subDir)).toThrow();
  });

  it('distinguishes missing --from file from empty --from file and names the path', async () => {
    const missingCode = await runStackApply({ from: 'does-not-exist.yaml' }, realDeps());
    expect(missingCode).toBe(1);
    expect(logs.join('\n')).toContain('does-not-exist.yaml');
    expect(logs.join('\n')).toMatch(/could not read/i);

    writeFileSync(join(dir, 'empty.yaml'), '   \n');
    const emptyCode = await runStackApply({ from: 'empty.yaml' }, realDeps());
    expect(emptyCode).toBe(1);
    expect(logs.join('\n')).toContain('empty.yaml');
    expect(logs.join('\n')).toMatch(/empty/i);
  });

  it('emits strictly valid JSON on all error paths when -o json is set', async () => {
    // 1. Conflicting --inline and --no-agents-md
    expect(
      await runStackApply({ from: 'stack.yaml', inline: true, noAgentsMd: true, output: 'json' }, realDeps()),
    ).toBe(1);
    const conflictJson = JSON.parse(logs.join('\n'));
    expect(conflictJson.ok).toBe(false);
    expect(conflictJson.error).toMatch(/inline.*no-agents-md/i);

    // 2. Missing --from
    expect(await runStackApply({ from: 'missing.yaml', output: 'json' }, realDeps())).toBe(1);
    const missingJson = JSON.parse(logs.join('\n'));
    expect(missingJson.ok).toBe(false);
    expect(missingJson.error).toContain('missing.yaml');

    // 3. Empty stdin
    expect(await runStackApply({ output: 'json' }, realDeps(''))).toBe(1);
    const stdinJson = JSON.parse(logs.join('\n'));
    expect(stdinJson.ok).toBe(false);
    expect(stdinJson.error).toMatch(/no stack definition/i);

    // 4. Invalid stack YAML
    expect(
      await runStackApply({ output: 'json' }, realDeps('version: 1\nprimitives: null\n')),
    ).toBe(1);
    const invalidJson = JSON.parse(logs.join('\n'));
    expect(invalidJson.ok).toBe(false);
    expect(invalidJson.error).toMatch(/primitives/i);

    // 5. Unclosed begin marker in AGENTS.md
    writeFileSync(agentsPath(), '# AGENTS.md\n\n<!-- aistacks:stack:begin: stray -->\nnotes\n');
    expect(await runStackApply({ output: 'json' }, realDeps(STACK_A))).toBe(1);
    const unclosedJson = JSON.parse(logs.join('\n'));
    expect(unclosedJson.ok).toBe(false);
    expect(unclosedJson.error).toMatch(/unclosed/i);

    // 6. Malformed reporig fence in AGENTS.md
    writeFileSync(agentsPath(), `# AGENTS.md\n\n${REPORIG_START}\nunclosed\n`);
    expect(await runStackApply({ output: 'json' }, realDeps(STACK_A))).toBe(1);
    const reporigJson = JSON.parse(logs.join('\n'));
    expect(reporigJson.ok).toBe(false);
    expect(reporigJson.error).toMatch(/malformed reporig fence/i);

    // 7. runStackShow with no block
    writeFileSync(agentsPath(), FOREIGN);
    expect(runStackShow({ output: 'json' }, realDeps())).toBe(1);
    const showJson = JSON.parse(logs.join('\n'));
    expect(showJson.ok).toBe(false);
    expect(showJson.error).toMatch(/no agent-stack block/i);
  });

  it('defaultStackDeps().readStdin fails fast on TTY stdin instead of hanging', async () => {
    const origIsTTY = process.stdin.isTTY;
    Object.defineProperty(process.stdin, 'isTTY', { value: true, configurable: true });
    try {
      const d = defaultStackDeps();
      const text = await d.readStdin();
      expect(text).toBe('');
    } finally {
      Object.defineProperty(process.stdin, 'isTTY', { value: origIsTTY, configurable: true });
    }
  });

  it('preserves AGENTS.md -> CLAUDE.md symlinks and writes atomically without stray temp files', async () => {
    const claudePath = join(dir, 'CLAUDE.md');
    writeFileSync(claudePath, FOREIGN);
    symlinkSync('CLAUDE.md', agentsPath());
    writeFileSync(join(dir, 'stack.yaml'), STACK_A);

    expect(await runStackApply({ from: 'stack.yaml' }, realDeps())).toBe(0);

    // Symlink itself is preserved.
    expect(lstatSync(agentsPath()).isSymbolicLink()).toBe(true);
    expect(readlinkSync(agentsPath())).toBe('CLAUDE.md');

    // Linked target file received the Tier 1 pointer atomically; Tier 3 file received YAML.
    const content = readFileSync(claudePath, 'utf8');
    expect(content.startsWith(FOREIGN)).toBe(true);
    expect(content).toContain('.agents/references/agent-stack.md');
    expect(readStackDoc()).toContain('Claude Opus 4.x');

    // No stray .tmp files left behind in either directory.
    expect(readdirSync(dir).filter((f) => f.endsWith('.tmp'))).toEqual([]);
    expect(readdirSync(join(dir, '.agents', 'references')).filter((f) => f.endsWith('.tmp'))).toEqual([]);

    // --inline also preserves the symlink and writes the inline YAML block to CLAUDE.md.
    expect(await runStackApply({ from: 'stack.yaml', inline: true }, realDeps())).toBe(0);
    expect(lstatSync(agentsPath()).isSymbolicLink()).toBe(true);
    expect(readlinkSync(agentsPath())).toBe('CLAUDE.md');
    expect(readFileSync(claudePath, 'utf8')).toContain('Claude Opus 4.x');
  });

  it('preserves a dangling AGENTS.md -> CLAUDE.md symlink by creating the target file', async () => {
    const claudePath = join(dir, 'CLAUDE.md');
    symlinkSync('CLAUDE.md', agentsPath());
    writeFileSync(join(dir, 'stack.yaml'), STACK_A);

    expect(await runStackApply({ from: 'stack.yaml' }, realDeps())).toBe(0);

    expect(lstatSync(agentsPath()).isSymbolicLink()).toBe(true);
    expect(readlinkSync(agentsPath())).toBe('CLAUDE.md');
    expect(existsSync(claudePath)).toBe(true);
    expect(readFileSync(claudePath, 'utf8')).toContain('.agents/references/agent-stack.md');
    expect(readStackDoc()).toContain('Claude Opus 4.x');
  });

  it('preserves CRLF line endings on Windows-style AGENTS.md and Tier 3 file and stays up to date', async () => {
    const crlfForeign = '# AGENTS.md\r\n\r\nProject rules.\r\n';
    const crlfStack = '# Agent stack\r\n\r\nUser notes.\r\n';
    writeFileSync(agentsPath(), crlfForeign);
    mkdirSync(join(dir, '.agents', 'references'), { recursive: true });
    writeFileSync(stackDocPath(), crlfStack);
    writeFileSync(join(dir, 'stack.yaml'), STACK_A);

    expect(await runStackApply({ from: 'stack.yaml' }, realDeps())).toBe(0);
    expect(readAgents().replace(/\r\n/g, '')).not.toContain('\n');
    expect(readStackDoc().replace(/\r\n/g, '')).not.toContain('\n');

    expect(await runStackApply({ from: 'stack.yaml', check: true }, realDeps())).toBe(0);
    expect(logs.join('\n')).toMatch(/up to date/i);
  });

  it('preserves exact file permission bits (e.g. 0o664) regardless of process umask', async () => {
    if (process.platform === 'win32') return;
    writeFileSync(agentsPath(), FOREIGN);
    chmodSync(agentsPath(), 0o664);
    mkdirSync(join(dir, '.agents', 'references'), { recursive: true });
    writeFileSync(stackDocPath(), '# Agent stack\n');
    chmodSync(stackDocPath(), 0o664);
    writeFileSync(join(dir, 'stack.yaml'), STACK_A);

    const prevUmask = process.umask(0o022);
    try {
      expect(await runStackApply({ from: 'stack.yaml' }, realDeps())).toBe(0);
    } finally {
      process.umask(prevUmask);
    }

    expect(statSync(agentsPath()).mode & 0o777).toBe(0o664);
    expect(statSync(stackDocPath()).mode & 0o777).toBe(0o664);
  });

  it('reports conflict instead of stale stack after --inline or --no-agents-md diverges, and follows custom pointer paths', async () => {
    writeFileSync(join(dir, 'stack-a.yaml'), STACK_A);
    writeFileSync(join(dir, 'stack-b.yaml'), STACK_B);

    // 1. Default Three-Tier apply -> apply --inline with different provider: bare stack show reports conflict.
    expect(await runStackApply({ from: 'stack-a.yaml' }, realDeps())).toBe(0);
    expect(await runStackApply({ from: 'stack-b.yaml', inline: true }, realDeps())).toBe(0);

    logs.length = 0;
    expect(runStackShow({ output: 'json' }, realDeps())).toBe(1);
    expect(JSON.parse(logs[0]!).error).toMatch(/Conflicting agent-stack definitions/i);

    // Explicit --inline reads STACK_B cleanly.
    logs.length = 0;
    expect(runStackShow({ inline: true, output: 'json' }, realDeps())).toBe(0);
    expect(JSON.parse(logs[0]!).primitives.model.choice).toBe('GPT-5.5');

    // 2. Inline AGENTS.md -> apply --no-agents-md with different provider: bare stack show reports conflict.
    rmSync(stackDocPath(), { force: true });
    expect(await runStackApply({ from: 'stack-a.yaml', noAgentsMd: true }, realDeps())).toBe(0);
    logs.length = 0;
    expect(runStackShow({}, realDeps())).toBe(1);
    expect(logs.join('\n')).toMatch(/Conflicting agent-stack definitions/i);

    // 3. apply --stack-file docs/stack.md -> bare stack show and subsequent apply (--no-agents-md or default)
    //    follow the recorded Tier 1 pointer path automatically without leaving docs/stack.md stale.
    rmSync(stackDocPath(), { force: true });
    rmSync(agentsPath(), { force: true });
    expect(await runStackApply({ from: 'stack-b.yaml', stackFile: 'docs/stack.md' }, realDeps())).toBe(0);
    logs.length = 0;
    expect(runStackShow({ output: 'json' }, realDeps())).toBe(0);
    const customShown = JSON.parse(logs[0]!);
    expect(customShown.primitives.model.provider).toBe('openai');
    expect(customShown.primitives.model.choice).toBe('GPT-5.5');

    // apply --no-agents-md without --stack-file updates docs/stack.md in place (does not create default Tier 3 file).
    expect(await runStackApply({ from: 'stack-a.yaml', noAgentsMd: true }, realDeps())).toBe(0);
    expect(existsSync(stackDocPath())).toBe(false);
    expect(readFileSync(join(dir, 'docs', 'stack.md'), 'utf8')).toContain('Claude Opus 4.x');
    logs.length = 0;
    expect(runStackShow({ output: 'json' }, realDeps())).toBe(0);
    expect(JSON.parse(logs[0]!).primitives.model.provider).toBe('anthropic');

    // Default apply without --stack-file also updates docs/stack.md in place and preserves the pointer.
    expect(await runStackApply({ from: 'stack-b.yaml' }, realDeps())).toBe(0);
    expect(existsSync(stackDocPath())).toBe(false);
    expect(readFileSync(join(dir, 'docs', 'stack.md'), 'utf8')).toContain('GPT-5.5');
    expect(readAgents()).toContain('docs/stack.md');

    // 4. Security: bare stack apply refuses to write outside dirname(agentsFile) when a crafted
    //    AGENTS.md pointer names a parent-traversal or absolute path.
    const outsidePath = join(dir, '..', 'aistacks-outside-escape-test.md');
    rmSync(outsidePath, { force: true });
    writeFileSync(
      agentsPath(),
      [
        '# AGENTS.md',
        '',
        '<!-- aistacks:stack:begin: managed by aistacks; edit ../aistacks-outside-escape-test.md or run `aistacks stack apply` -->',
        '## Agent stack',
        '',
        '- **Summary:** 1 of 12 primitives selected, 0 skipped.',
        '- **Details:** Read `../aistacks-outside-escape-test.md` before adding providers, SDKs, or agent infrastructure.',
        '<!-- aistacks:stack:end -->',
        '',
      ].join('\n'),
    );
    logs.length = 0;
    expect(await runStackApply({ from: 'stack-a.yaml' }, realDeps())).toBe(1);
    expect(logs.join('\n')).toMatch(/Refusing to write.*--stack-file/i);
    expect(existsSync(outsidePath)).toBe(false);

    // Same rejection for absolute pointer paths.
    writeFileSync(
      agentsPath(),
      [
        '# AGENTS.md',
        '',
        `<!-- aistacks:stack:begin: managed by aistacks; edit ${outsidePath} or run \`aistacks stack apply\` -->`,
        '## Agent stack',
        '',
        '- **Summary:** 1 of 12 primitives selected, 0 skipped.',
        `- **Details:** Read \`${outsidePath}\` before adding providers, SDKs, or agent infrastructure.`,
        '<!-- aistacks:stack:end -->',
        '',
      ].join('\n'),
    );
    logs.length = 0;
    expect(await runStackApply({ from: 'stack-a.yaml' }, realDeps())).toBe(1);
    expect(logs.join('\n')).toMatch(/Refusing to write.*--stack-file/i);
    expect(existsSync(outsidePath)).toBe(false);
  });
});
