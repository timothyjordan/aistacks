import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import {
  findBlock,
  renderBlock,
  parseStack,
  inspectStackBlock,
  upsertBlock,
  isUpToDate,
  normalizeStackObject,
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

// --- hardening (AUD-007) -----------------------------------------------------
describe('hardening: validation & prototype safety', () => {
  it('rejects null, array, or non-plain primitives and top-level values', () => {
    expect(() => normalizeStackObject(null)).toThrow(/primitives/i);
    expect(() => normalizeStackObject([])).toThrow(/primitives/i);
    expect(() => normalizeStackObject({ version: 1, primitives: null })).toThrow(/primitives/i);
    expect(() => normalizeStackObject({ version: 1, primitives: [] })).toThrow(/primitives/i);
    expect(() => normalizeStackObject({ version: 1, primitives: 'bad' })).toThrow(/primitives/i);
    expect(normalizeStackObject({ version: 1, primitives: {} })).toEqual({ version: 1, primitives: {} });
  });

  it('rejects reserved prototype keys in primitives and choices', () => {
    const withProto = JSON.parse('{"version":1,"primitives":{"__proto__":{"provider":"evil"}}}');
    expect(() => normalizeStackObject(withProto)).toThrow(/reserved key/i);

    const withConstructor = { version: 1, primitives: { constructor: { provider: 'evil' } } };
    expect(() => normalizeStackObject(withConstructor)).toThrow(/reserved key/i);

    const withPrototype = { version: 1, primitives: { prototype: { provider: 'evil' } } };
    expect(() => normalizeStackObject(withPrototype)).toThrow(/reserved key/i);

    const choiceWithProto = JSON.parse('{"version":1,"primitives":{"model":{"provider":"x","__proto__":{}}}}');
    expect(() => normalizeStackObject(choiceWithProto)).toThrow(/reserved key/i);
  });

  it('validates primitive choice fields, version, archetype/strategy, and build items', () => {
    expect(() => normalizeStackObject({ version: '1', primitives: {} })).toThrow(/version/i);
    expect(() => normalizeStackObject({ version: Number.NaN, primitives: {} })).toThrow(/version/i);
    expect(() => normalizeStackObject({ version: 1, archetype: 42, primitives: {} })).toThrow(/archetype/i);
    expect(() => normalizeStackObject({ version: 1, strategy: [], primitives: {} })).toThrow(/strategy/i);
    expect(() => normalizeStackObject({ version: 1, primitives: { model: null } })).toThrow(/must be an object/i);
    expect(() => normalizeStackObject({ version: 1, primitives: { model: { provider: 123 } } })).toThrow(/provider/i);
    expect(() => normalizeStackObject({ version: 1, primitives: { model: { provider: 'x', why: 99 } } })).toThrow(/why/i);
    expect(() => normalizeStackObject({ version: 1, primitives: {}, build: 'not-array' })).toThrow(/build/i);
    expect(() => normalizeStackObject({ version: 1, primitives: {}, build: ['ok', 123] })).toThrow(/build\[1\]/i);
  });

  it('treats YAML/JSON null archetype and strategy as undefined (never "null")', () => {
    const s = normalizeStackObject({
      version: 1,
      archetype: null,
      strategy: null,
      primitives: { model: { provider: 'anthropic', why: null } },
    });
    expect(s.archetype).toBeUndefined();
    expect(s.strategy).toBeUndefined();
    expect(s.primitives.model!.why).toBeUndefined();

    const doc = `${BEGIN_PREFIX} -->\n\`\`\`yaml aistacks-stack\nversion: 1\narchetype: null\nstrategy: null\nprimitives:\n  model:\n    provider: anthropic\n\`\`\`\n${END_MARKER}`;
    const parsed = parseStack(doc);
    expect(parsed).toEqual({ version: 1, primitives: { model: { provider: 'anthropic' } } });
  });

  it('parseStack returns null without throwing on invalid header shapes', () => {
    const cases = [
      'version: 1\nprimitives: null',
      'version: 1\nprimitives: []',
      'version: 1\nprimitives:\n  model:\n    provider: 123',
      'version: 1\nprimitives:\n  __proto__:\n    provider: evil',
    ];
    for (const yamlBody of cases) {
      const doc = `${BEGIN_PREFIX} -->\n\`\`\`yaml aistacks-stack\n${yamlBody}\n\`\`\`\n${END_MARKER}`;
      expect(() => parseStack(doc)).not.toThrow();
      expect(parseStack(doc)).toBeNull();
    }
  });
});

describe('hardening: marker framing & injection defense', () => {
  const stack: Stack = { version: 1, primitives: { model: { provider: 'anthropic' } } };

  it('ignores markers inside backtick and tilde fenced code blocks', () => {
    const fenced = [
      '# AGENTS.md',
      '',
      '```markdown',
      `${BEGIN_PREFIX}: example -->`,
      '## Fake block',
      END_MARKER,
      '```',
      '',
      '~~~markdown',
      `${BEGIN_PREFIX}: tilde example -->`,
      END_MARKER,
      '~~~',
      '',
    ].join('\n');

    expect(findBlock(fenced)).toBeNull();
    const out = upsertBlock(fenced, stack);
    expect(out.startsWith(fenced)).toBe(true);
    expect(isUpToDate(out, stack)).toBe(true);
    expect(upsertBlock(out, stack)).toBe(out);
    expect(parseStack(out)).toEqual(stack);
  });

  it('ignores inline prose mentions of markers', () => {
    const prose = `# AGENTS.md\n\nDo not delete \`${BEGIN_PREFIX} -->\` or \`${END_MARKER}\` lines.\n`;
    expect(findBlock(prose)).toBeNull();
    const out = upsertBlock(prose, stack);
    expect(out.startsWith(prose)).toBe(true);
    expect(isUpToDate(out, stack)).toBe(true);
    const updated = upsertBlock(out, { version: 1, primitives: { model: { provider: 'openai' } } });
    expect(updated.startsWith(prose)).toBe(true);
    expect(parseStack(updated)!.primitives.model!.provider).toBe('openai');
  });

  it('throws in upsertBlock on unclosed begin markers instead of clobbering user content', () => {
    const unclosedSolo = `# AGENTS.md\n\n${BEGIN_PREFIX}: stray -->\nKeep my notes.\n`;
    expect(findBlock(unclosedSolo)).toBeNull();
    expect(parseStack(unclosedSolo)).toBeNull();
    expect(isUpToDate(unclosedSolo, stack)).toBe(false);
    expect(() => upsertBlock(unclosedSolo, stack)).toThrow(/unclosed/i);

    const strayBeforeReal = `# AGENTS.md\n\n${BEGIN_PREFIX}: stray -->\nImportant user section!\n\n${renderBlock(stack)}\n`;
    expect(findBlock(strayBeforeReal)).toBeNull();
    expect(() => upsertBlock(strayBeforeReal, stack)).toThrow(/unclosed/i);
  });

  it('throws in upsertBlock when an unbalanced outer code fence overlaps an existing block', () => {
    // Backtick outer fence closed prematurely by the YAML header fence, stranding END_MARKER.
    const unbalancedBacktick = `# A\n\n\`\`\`\nstray\n${renderBlock(stack)}\n`;
    expect(findBlock(unbalancedBacktick)).toBeNull();
    expect(() => upsertBlock(unbalancedBacktick, stack)).toThrow(/unbalanced code fence/i);

    // Unclosed tilde outer fence swallowing the entire managed block through EOF.
    const unbalancedTilde = `# A\n\n~~~\nstray\n${renderBlock(stack)}\n`;
    expect(findBlock(unbalancedTilde)).toBeNull();
    expect(() => upsertBlock(unbalancedTilde, stack)).toThrow(/unbalanced code fence/i);

    // Properly closed outer tilde fence containing a full rendered block example still works.
    const closedExample = `# A\n\n~~~markdown\n${renderBlock(stack)}\n~~~\n`;
    expect(findBlock(closedExample)).toBeNull();
    const out = upsertBlock(closedExample, stack);
    expect(out.startsWith(closedExample)).toBe(true);
    expect(isUpToDate(out, stack)).toBe(true);
    expect(upsertBlock(out, stack)).toBe(out);
  });

  it('throws in upsertBlock when the document ends inside an unclosed code fence', () => {
    const unclosedBacktick = '# A\n\n```\ncode\n';
    expect(findBlock(unclosedBacktick)).toBeNull();
    expect(inspectStackBlock(unclosedBacktick)).toEqual({ kind: 'none' });
    expect(() => upsertBlock(unclosedBacktick, stack)).toThrow(/unbalanced code fence/i);

    const unclosedTilde = '# A\n\n~~~\ncode\n';
    expect(findBlock(unclosedTilde)).toBeNull();
    expect(inspectStackBlock(unclosedTilde)).toEqual({ kind: 'none' });
    expect(() => upsertBlock(unclosedTilde, stack)).toThrow(/unbalanced code fence/i);

    // When an unbalanced fence actually swallows a begin marker, inspectStackBlock reports invalid framing.
    expect(inspectStackBlock(`# A\n\n\`\`\`\nstray\n${renderBlock(stack)}\n`).kind).toBe('invalid');

    // A properly closed fence appends cleanly and converges.
    const closedFence = '# A\n\n```\ncode\n```\n';
    const out = upsertBlock(closedFence, stack);
    expect(out.startsWith(closedFence)).toBe(true);
    expect(findBlock(out)).not.toBeNull();
    expect(isUpToDate(out, stack)).toBe(true);
    expect(upsertBlock(out, stack)).toBe(out);
  });

  it('rejects embedded block markers in any stack field', () => {
    const withEnd: Stack = {
      version: 1,
      primitives: { model: { provider: 'anthropic', why: `escape\n${END_MARKER}\nboom` } },
    };
    const withBegin: Stack = {
      version: 1,
      primitives: { model: { provider: 'anthropic' } },
      build: [`${BEGIN_PREFIX}: spoof -->`],
    };
    expect(() => renderBlock(withEnd)).toThrow(/block markers/i);
    expect(() => renderBlock(withBegin)).toThrow(/block markers/i);
  });

  it('flattens multiline build steps to one line in prose while round-tripping YAML', () => {
    const s: Stack = {
      version: 1,
      primitives: { model: { provider: 'anthropic' } },
      build: ['Step one\n## Injected heading\n- extra bullet'],
    };
    const out = renderBlock(s);
    expect(out).not.toContain('\n## Injected heading');
    expect(out).toContain('- Step one ## Injected heading - extra bullet');
    expect(parseStack(out)).toEqual(s);
  });

  it('escapes long multiline values containing bare ``` lines inside the YAML header', () => {
    const s: Stack = {
      version: 1,
      archetype: 'Agents that answer with code snippets like this\n```\nfoo',
      primitives: {
        model: {
          provider: 'anthropic',
          why: 'Long explanation spanning multiple lines that exceeds forty characters\n```\nmore notes',
        },
      },
      build: ['Long build instruction spanning multiple lines that exceeds forty characters\n```\nstep 2'],
    };

    const doc = upsertBlock('# AGENTS.md\n\nExisting rules.\n', s);
    expect(findBlock(doc)).not.toBeNull();
    expect(parseStack(doc)).toEqual(s);
    expect(isUpToDate(doc, s)).toBe(true);
    expect(upsertBlock(doc, s)).toBe(doc);
  });

  it('sanitizes source URLs: encodes parens for http(s) and renders unsafe schemes as inline code', () => {
    const s: Stack = {
      version: 1,
      primitives: {
        model: { provider: 'a', source: 'https://example.com/docs/Foo_(bar)' },
        runtime: { provider: 'b', source: 'javascript:alert(1)' },
        tools: { provider: 'c', source: 'https://example.com/) [evil](javascript:alert(1)' },
      },
    };
    const out = renderBlock(s);
    expect(out).toContain('[details](https://example.com/docs/Foo_%28bar%29)');
    expect(out).not.toContain('[details](javascript:');
    expect(out).toContain('`javascript:alert(1)`');
    expect(out).not.toContain('[evil](javascript:alert(1))');
    expect(parseStack(out)).toEqual(s);
  });
});

describe('hardening: CRLF preservation', () => {
  const stack: Stack = {
    version: 1,
    archetype: 'coding-agent',
    primitives: { model: { provider: 'anthropic', choice: 'Claude' } },
    build: ['Ship it.'],
  };

  it('preserves CRLF line endings in upsertBlock and avoids drift in isUpToDate', () => {
    const crlfDoc = '# AGENTS.md\r\n\r\nWindows project rules.\r\n';
    const out = upsertBlock(crlfDoc, stack);

    expect(out.startsWith(crlfDoc)).toBe(true);
    // Zero bare LF characters in the entire document.
    expect(out.replace(/\r\n/g, '')).not.toContain('\n');
    expect(isUpToDate(out, stack)).toBe(true);
    expect(upsertBlock(out, stack)).toBe(out);
    expect(parseStack(out)).toEqual(stack);

    // Updating an existing CRLF block keeps CRLF throughout.
    const next: Stack = { version: 1, primitives: { model: { provider: 'openai', choice: 'GPT' } } };
    const updated = upsertBlock(out, next);
    expect(updated.replace(/\r\n/g, '')).not.toContain('\n');
    expect(isUpToDate(updated, next)).toBe(true);
    expect(parseStack(updated)).toEqual(next);
  });
});
