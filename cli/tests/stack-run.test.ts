import { describe, it, expect, beforeEach } from 'vitest';
import {
  chmodSync,
  mkdtempSync,
  writeFileSync,
  readFileSync,
  existsSync,
  symlinkSync,
  lstatSync,
  readlinkSync,
  readdirSync,
  statSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  runStackApply,
  runStackShow,
  parseStackInput,
  defaultStackDeps,
  stackFs,
  type StackDeps,
} from '../src/stack/run.ts';
import { nodeFs } from '../src/skill/fsFacade.ts';

/**
 * Integration over the composer's deterministic write path (stack/run.ts) on the
 * real filesystem in throwaway temp dirs. This is the pipeline the define-agent-stack
 * skill drives: it gathers choices, then calls `aistacks stack apply`. Asserts the
 * composer end-to-end behavior from TJ-902: the block is written, foreign AGENTS.md
 * content is untouched, re-runs reconcile idempotently, and a hand-edit is read back
 * (survives) rather than being lost.
 */

const FOREIGN = '# AGENTS.md\n\nProject rules. Do not touch.\n\n## Conventions\n- Use pnpm.\n';
const STACK_A = 'version: 1\nprimitives:\n  model: { provider: anthropic, choice: "Claude Opus 4.x", maturity: GA }\n';
const STACK_B = 'version: 1\nprimitives:\n  model: { provider: openai, choice: "GPT-5.5", maturity: GA }\n';

let dir: string;
let logs: string[];
function deps(stdin = ''): StackDeps {
  logs = [];
  return { fs: nodeFs(), cwd: dir, readStdin: async () => stdin, log: (m) => logs.push(m) };
}
const agentsPath = () => join(dir, 'AGENTS.md');
const read = () => readFileSync(agentsPath(), 'utf8');

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aistacks-stack-'));
});

describe('runStackApply', () => {
  it('writes the block while preserving foreign content, then is idempotent', async () => {
    writeFileSync(agentsPath(), FOREIGN);
    writeFileSync(join(dir, 'stack.yaml'), STACK_A);

    expect(await runStackApply({ from: 'stack.yaml' }, deps())).toBe(0);
    const after = read();
    expect(after.startsWith(FOREIGN)).toBe(true); // foreign content untouched at the head
    expect(after).toContain('<!-- aistacks:stack:begin');
    expect(after).toContain('Claude Opus 4.x');

    // Re-apply the same stack: up to date, file byte-identical.
    expect(await runStackApply({ from: 'stack.yaml' }, deps())).toBe(0);
    expect(logs.join('\n')).toMatch(/up to date/i);
    expect(read()).toBe(after);
  });

  it('updates only the block when the stack changes, leaving foreign content intact', async () => {
    writeFileSync(agentsPath(), FOREIGN);
    writeFileSync(join(dir, 'stack.yaml'), STACK_A);
    await runStackApply({ from: 'stack.yaml' }, deps());

    writeFileSync(join(dir, 'stack.yaml'), STACK_B);
    expect(await runStackApply({ from: 'stack.yaml' }, deps())).toBe(0);
    const after = read();
    expect(after.startsWith(FOREIGN)).toBe(true);
    expect(after).toContain('GPT-5.5');
    expect(after).not.toContain('Claude Opus 4.x');
    expect(after.split('<!-- aistacks:stack:end -->').length - 1).toBe(1); // exactly one block
  });

  it('--check reports drift (exit 1) without writing', async () => {
    writeFileSync(join(dir, 'stack.yaml'), STACK_A);
    await runStackApply({ from: 'stack.yaml' }, deps());
    const before = read();

    writeFileSync(join(dir, 'stack.yaml'), STACK_B);
    expect(await runStackApply({ from: 'stack.yaml', check: true }, deps())).toBe(1);
    expect(read()).toBe(before); // not modified
  });

  it('reads the stack definition from stdin', async () => {
    expect(await runStackApply({}, deps(STACK_A))).toBe(0);
    expect(existsSync(agentsPath())).toBe(true);
    expect(read()).toContain('anthropic');
  });

  it('errors (exit 1) on empty input', async () => {
    expect(await runStackApply({}, deps(''))).toBe(1);
    expect(logs.join('\n')).toMatch(/no stack definition/i);
  });
});

describe('runStackShow', () => {
  it('prints the parsed stack, and a hand-edit to the block is read back (survives)', async () => {
    writeFileSync(join(dir, 'stack.yaml'), STACK_A);
    await runStackApply({ from: 'stack.yaml' }, deps());

    // Show reflects what was applied.
    expect(runStackShow({}, deps())).toBe(0);
    expect(logs.join('\n')).toContain('anthropic');

    // Simulate the user hand-editing the YAML header in AGENTS.md.
    writeFileSync(agentsPath(), read().replace('anthropic', 'openai'));
    // The composer reads the existing block (via parseStack) as current state.
    expect(runStackShow({}, deps())).toBe(0);
    expect(logs.join('\n')).toContain('openai');
    expect(logs.join('\n')).not.toContain('anthropic');
  });

  it('returns 1 when there is no block', () => {
    writeFileSync(agentsPath(), FOREIGN);
    expect(runStackShow({}, deps())).toBe(1);
    expect(logs.join('\n')).toMatch(/no agent-stack block/i);
  });

  it('reports the YAML validation error (not missing block) when an existing block is invalid', async () => {
    writeFileSync(join(dir, 'stack.yaml'), STACK_A);
    await runStackApply({ from: 'stack.yaml' }, deps());

    // Hand-edit the YAML header to an invalid non-string `choice: 4.5`.
    writeFileSync(agentsPath(), read().replace('"Claude Opus 4.x"', '4.5'));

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
      parseStackInput('version: 1\nprimitives:\n  model:\n    provider: anthropic\n    why: "<!-- aistacks:stack:end -->"\n'),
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
  function stackDeps(stdin = ''): StackDeps {
    logs = [];
    return { fs: stackFs(), cwd: dir, readStdin: async () => stdin, log: (m) => logs.push(m) };
  }

  it('distinguishes missing --from file from empty --from file and names the path', async () => {
    const missingCode = await runStackApply({ from: 'does-not-exist.yaml' }, stackDeps());
    expect(missingCode).toBe(1);
    expect(logs.join('\n')).toContain('does-not-exist.yaml');
    expect(logs.join('\n')).toMatch(/could not read/i);

    writeFileSync(join(dir, 'empty.yaml'), '   \n');
    const emptyCode = await runStackApply({ from: 'empty.yaml' }, stackDeps());
    expect(emptyCode).toBe(1);
    expect(logs.join('\n')).toContain('empty.yaml');
    expect(logs.join('\n')).toMatch(/empty/i);
  });

  it('emits strictly valid JSON on all error paths when -o json is set', async () => {
    // 1. Missing --from
    expect(await runStackApply({ from: 'missing.yaml', output: 'json' }, stackDeps())).toBe(1);
    const missingJson = JSON.parse(logs.join('\n'));
    expect(missingJson.ok).toBe(false);
    expect(missingJson.error).toContain('missing.yaml');

    // 2. Empty stdin
    expect(await runStackApply({ output: 'json' }, stackDeps(''))).toBe(1);
    const stdinJson = JSON.parse(logs.join('\n'));
    expect(stdinJson.ok).toBe(false);
    expect(stdinJson.error).toMatch(/no stack definition/i);

    // 3. Invalid stack YAML
    expect(await runStackApply({ output: 'json' }, stackDeps('version: 1\nprimitives: null\n'))).toBe(1);
    const invalidJson = JSON.parse(logs.join('\n'));
    expect(invalidJson.ok).toBe(false);
    expect(invalidJson.error).toMatch(/primitives/i);

    // 4. Unclosed begin marker in AGENTS.md
    writeFileSync(agentsPath(), '# AGENTS.md\n\n<!-- aistacks:stack:begin: stray -->\nnotes\n');
    expect(await runStackApply({ output: 'json' }, stackDeps(STACK_A))).toBe(1);
    const unclosedJson = JSON.parse(logs.join('\n'));
    expect(unclosedJson.ok).toBe(false);
    expect(unclosedJson.error).toMatch(/unclosed/i);

    // 5. runStackShow with no block
    writeFileSync(agentsPath(), FOREIGN);
    expect(runStackShow({ output: 'json' }, stackDeps())).toBe(1);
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

    expect(await runStackApply({ from: 'stack.yaml' }, stackDeps())).toBe(0);

    // Symlink itself is preserved.
    expect(lstatSync(agentsPath()).isSymbolicLink()).toBe(true);
    expect(readlinkSync(agentsPath())).toBe('CLAUDE.md');

    // Linked target file received the updated content atomically.
    const content = readFileSync(claudePath, 'utf8');
    expect(content.startsWith(FOREIGN)).toBe(true);
    expect(content).toContain('Claude Opus 4.x');

    // No stray .tmp files left behind.
    expect(readdirSync(dir).filter((f) => f.endsWith('.tmp'))).toEqual([]);
  });

  it('preserves a dangling AGENTS.md -> CLAUDE.md symlink by creating the target file', async () => {
    const claudePath = join(dir, 'CLAUDE.md');
    symlinkSync('CLAUDE.md', agentsPath());
    writeFileSync(join(dir, 'stack.yaml'), STACK_A);

    expect(await runStackApply({ from: 'stack.yaml' }, stackDeps())).toBe(0);

    expect(lstatSync(agentsPath()).isSymbolicLink()).toBe(true);
    expect(readlinkSync(agentsPath())).toBe('CLAUDE.md');
    expect(existsSync(claudePath)).toBe(true);
    expect(readFileSync(claudePath, 'utf8')).toContain('Claude Opus 4.x');
  });

  it('preserves CRLF line endings on Windows-style AGENTS.md and stays up to date', async () => {
    const crlfForeign = '# AGENTS.md\r\n\r\nProject rules.\r\n';
    writeFileSync(agentsPath(), crlfForeign);
    writeFileSync(join(dir, 'stack.yaml'), STACK_A);

    expect(await runStackApply({ from: 'stack.yaml' }, stackDeps())).toBe(0);
    const after = read();
    expect(after.replace(/\r\n/g, '')).not.toContain('\n');

    expect(await runStackApply({ from: 'stack.yaml', check: true }, stackDeps())).toBe(0);
    expect(logs.join('\n')).toMatch(/up to date/i);
  });

  it('preserves exact file permission bits (e.g. 0o664) regardless of process umask', async () => {
    if (process.platform === 'win32') return;
    writeFileSync(agentsPath(), FOREIGN);
    chmodSync(agentsPath(), 0o664);
    writeFileSync(join(dir, 'stack.yaml'), STACK_A);

    const prevUmask = process.umask(0o022);
    try {
      expect(await runStackApply({ from: 'stack.yaml' }, stackDeps())).toBe(0);
    } finally {
      process.umask(prevUmask);
    }

    expect(statSync(agentsPath()).mode & 0o777).toBe(0o664);
  });
});
