import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import {
  findBlock,
  renderBlock,
  parseStack,
  upsertBlock,
  isUpToDate,
  BEGIN_PREFIX,
  END_MARKER,
  PRIMITIVES,
  PRIMITIVE_KEYS,
  type Stack,
} from '../src/stack/agents-md.ts';

/**
 * Tests for the agent-stack AGENTS.md block (TJ-899). Oracles derive from the
 * design (docs/agent-stack-composer-design.md in the private aistacks-internal repo) and the committed specs in
 * .testbotpro/specs/. Authored after a testbotpro adversarial pass that caught a
 * real gap (non-canonical primitive keys were dropped; now preserved).
 */

const SEED = 42;
const RUNS = 100;

function blockSlice(doc: string): string {
  const span = findBlock(doc)!;
  return doc.slice(span.start, span.end);
}

// --- findBlock ---------------------------------------------------------------
describe('findBlock', () => {
  it('returns null when a marker is missing', () => {
    expect(findBlock('')).toBeNull();
    expect(findBlock('# AGENTS.md\nno markers')).toBeNull();
    expect(findBlock(`${BEGIN_PREFIX} ... -->\nonly begin`)).toBeNull();
    expect(findBlock(`only end\n${END_MARKER}`)).toBeNull();
  });
  it('spans both markers inclusively', () => {
    const doc = `before\n${renderBlock({ version: 1, primitives: { model: { provider: 'x' } } })}\nafter`;
    const span = findBlock(doc)!;
    expect(span.end).toBeGreaterThan(span.start);
    const slice = doc.slice(span.start, span.end);
    expect(slice.startsWith(BEGIN_PREFIX)).toBe(true);
    expect(slice.endsWith(END_MARKER)).toBe(true);
  });
});

// --- renderBlock -------------------------------------------------------------
describe('renderBlock', () => {
  const stack: Stack = {
    version: 1,
    archetype: 'coding-agent',
    primitives: {
      sandbox: { provider: 'e2b', choice: 'E2B', maturity: 'GA', source: 'https://x/', why: 'safe' },
      model: { provider: 'anthropic', choice: 'Claude', maturity: 'GA' },
      triggers: { provider: 'none', why: 'IDE only' },
    },
    build: ['Wire the loop.'],
  };

  it('emits markers, a yaml fence, and one prose line per present primitive', () => {
    const out = renderBlock(stack);
    expect(out.startsWith(BEGIN_PREFIX)).toBe(true);
    expect(out.endsWith(END_MARKER)).toBe(true);
    expect(out).toContain('```yaml aistacks-stack');
    const proseLines = out.split('\n').filter((l) => l.startsWith('- **'));
    // 3 primitive lines + 1 "Build this" item is a `- ` not `- **`
    expect(proseLines.length).toBe(3);
  });

  it('orders present primitives by canonical taxonomy regardless of input order', () => {
    const out = renderBlock(stack);
    const iModel = out.indexOf('Model / LLM access');
    const iSandbox = out.indexOf('Secure compute & sandboxing');
    const iTriggers = out.indexOf('Triggers, events & scheduling');
    expect(iModel).toBeGreaterThan(-1);
    expect(iModel).toBeLessThan(iSandbox);
    expect(iSandbox).toBeLessThan(iTriggers);
  });

  it('renders a "none" provider as not used, and a "Build this" section only when non-empty', () => {
    expect(renderBlock(stack)).toContain('Triggers, events & scheduling: not used.');
    expect(renderBlock(stack)).toContain('### Build this');
    expect(renderBlock({ version: 1, primitives: { model: { provider: 'x' } } })).not.toContain(
      '### Build this',
    );
  });

  it('is deterministic', () => {
    expect(renderBlock(stack)).toBe(renderBlock(stack));
  });

  it('preserves a non-canonical primitive key (never silently dropped)', () => {
    const s: Stack = { version: 1, primitives: { model: { provider: 'x' }, editor: { provider: 'cursor' } } };
    const out = renderBlock(s);
    expect(out).toContain('editor');
    expect(parseStack(out)!.primitives.editor!.provider).toBe('cursor');
  });
});

// --- parseStack --------------------------------------------------------------
describe('parseStack', () => {
  it('returns null without a block and on malformed yaml', () => {
    expect(parseStack('no block')).toBeNull();
    const broken = `${BEGIN_PREFIX} -->\n\`\`\`yaml aistacks-stack\n: : bad\n\`\`\`\n${END_MARKER}`;
    expect(() => parseStack(broken)).not.toThrow();
  });

  it('round-trips renderBlock for representative + edge stacks', () => {
    const stacks: Stack[] = [
      { version: 1, archetype: 'coding-agent', strategy: 'best-of-breed', primitives: { model: { provider: 'anthropic', choice: 'Claude', maturity: 'GA', source: 'https://x/', why: 'why' } }, build: ['step'] },
      { version: 1, primitives: { model: { provider: 'x' }, editor: { provider: 'none' } } }, // non-canonical key
      { version: 1, primitives: { model: { provider: 'x' } }, build: [] }, // empty build preserved
      { version: 1, archetype: '', primitives: { model: { provider: 'yes' } } }, // empty string + coercion-prone value
    ];
    for (const s of stacks) {
      expect(parseStack(renderBlock(s))).toEqual(s);
    }
  });
});

// --- upsertBlock -------------------------------------------------------------
describe('upsertBlock', () => {
  const stack: Stack = { version: 1, primitives: { model: { provider: 'anthropic' } } };

  it('creates a block in an empty document', () => {
    const out = upsertBlock('', stack);
    expect(findBlock(out)).not.toBeNull();
  });

  it('appends without disturbing existing content', () => {
    const foreign = '# AGENTS.md\n\nMy rules.\n\n## Conventions\n- Use pnpm.\n';
    const out = upsertBlock(foreign, stack);
    expect(out.startsWith(foreign)).toBe(true); // original preserved verbatim at the head
    expect(findBlock(out)).not.toBeNull();
  });

  it('replaces an existing block in place, leaving surrounding text byte-identical', () => {
    const head = '# AGENTS.md\n\nKeep me.\n\n';
    const tail = '\n\n## After\n- keep this too\n';
    const doc = head + renderBlock(stack) + tail;
    const next: Stack = { version: 1, primitives: { model: { provider: 'openai', choice: 'GPT' } } };
    const out = upsertBlock(doc, next);
    expect(out.startsWith(head)).toBe(true);
    expect(out.endsWith(tail)).toBe(true);
    expect(blockSlice(out)).toBe(renderBlock(next));
    // exactly one block
    expect(out.split(END_MARKER).length - 1).toBe(1);
  });

  it('is idempotent', () => {
    const once = upsertBlock('x\n', stack);
    expect(upsertBlock(once, stack)).toBe(once);
  });
});

// --- isUpToDate --------------------------------------------------------------
describe('isUpToDate', () => {
  const stack: Stack = { version: 1, primitives: { model: { provider: 'anthropic' } } };
  it('is true after upsert, false without a block, false on a different stack', () => {
    expect(isUpToDate(upsertBlock('hi\n', stack), stack)).toBe(true);
    expect(isUpToDate('no block', stack)).toBe(false);
    const other: Stack = { version: 1, primitives: { model: { provider: 'openai' } } };
    expect(isUpToDate(upsertBlock('', stack), other)).toBe(false);
  });
});

// --- properties --------------------------------------------------------------
describe('properties', () => {
  const choiceArb = fc.record(
    {
      provider: fc.string({ minLength: 1, maxLength: 12 }),
      choice: fc.option(fc.string({ maxLength: 12 }), { nil: undefined }),
      maturity: fc.option(fc.constantFrom('GA', 'preview', 'partner'), { nil: undefined }),
    },
    { requiredKeys: ['provider'] },
  );
  const stackArb = fc
    .uniqueArray(fc.constantFrom(...PRIMITIVE_KEYS), { minLength: 1, maxLength: 6 })
    .chain((keys) =>
      fc.tuple(...keys.map(() => choiceArb)).map((choices) => {
        const primitives: Record<string, unknown> = {};
        keys.forEach((k, i) => (primitives[k] = choices[i]));
        return { version: 1, primitives } as Stack;
      }),
    );

  it('parseStack(renderBlock(s)) deep-equals s', () => {
    fc.assert(
      fc.property(stackArb, (s) => {
        expect(parseStack(renderBlock(s))).toEqual(s);
      }),
      { seed: SEED, numRuns: RUNS },
    );
  });

  it('upsert preserves surrounding content and converges (idempotent + up-to-date)', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 40 }), stackArb, (around, s) => {
        const out = upsertBlock(around, s);
        expect(isUpToDate(out, s)).toBe(true);
        expect(upsertBlock(out, s)).toBe(out);
      }),
      { seed: SEED, numRuns: RUNS },
    );
  });

  it('renders exactly one prose line per present primitive', () => {
    fc.assert(
      fc.property(stackArb, (s) => {
        const count = renderBlock(s)
          .split('\n')
          .filter((l) => l.startsWith('- **')).length;
        expect(count).toBe(Object.keys(s.primitives).length);
      }),
      { seed: SEED, numRuns: RUNS },
    );
  });
});
