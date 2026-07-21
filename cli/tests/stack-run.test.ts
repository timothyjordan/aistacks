import { describe, it, expect, beforeEach } from 'vitest';
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runStackApply, runStackShow, parseStackInput, type StackDeps } from '../src/stack/run.ts';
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
});

describe('parseStackInput', () => {
  it('throws on input without a primitives map', () => {
    expect(() => parseStackInput('version: 1\n')).toThrow();
    expect(() => parseStackInput('not yaml: [')).toThrow();
  });
  it('parses a valid definition', () => {
    const s = parseStackInput(STACK_A);
    expect(s.primitives.model!.provider).toBe('anthropic');
  });
});
