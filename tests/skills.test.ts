/**
 * Unit + property tests for src/lib/skills.ts.
 *
 * Oracles are derived from the skill-design spec (.testbotpro/specs/build*.md):
 * each skill has a YAML frontmatter (name + description), the right family, a
 * constrained Rules section, and is built from frontmatter scores. Section
 * membership is checked structurally (per-section), not by naive whole-document
 * substring search. Authored after an adversarial testbotpro pass that surfaced
 * the order-independence and no-code-wording fixes now covered here.
 */
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import {
  buildProviderSkill,
  buildComposeStackSkill,
  buildChoosePrimitiveSkill,
  buildApplicationSkill,
  type ProviderInfo,
  type UseCaseInfo,
} from '../src/lib/skills.ts';
import { PRIMITIVES, PRIMITIVE_KEYS } from '../src/lib/scoring.ts';

const SEED = 42;
const RUNS = 100;

/** Split a SKILL.md into its frontmatter and the named "## " sections. */
function parse(content: string) {
  const fm = content.match(/^---\n([\s\S]*?)\n---/);
  const frontmatter = fm ? fm[1] : '';
  const sections: Record<string, string> = {};
  const parts = content.split(/\n## /);
  for (let i = 1; i < parts.length; i++) {
    const [heading, ...rest] = parts[i].split('\n');
    sections[heading.trim()] = rest.join('\n');
  }
  return { frontmatter, sections };
}

const aws: ProviderInfo = {
  slug: 'platforms/aws',
  title: 'AWS: Bedrock AgentCore',
  providerType: 'platform',
  position: 'The most modular hyperscaler offering.',
  primitives: {
    model: 3, runtime: 3, tools: 3, durable: 3, sandbox: 3, memory: 3,
    rag: 3, identity: 3, observability: 3, guardrails: 3, deploy: 3, triggers: 2,
  },
};

const openai: ProviderInfo = {
  slug: 'platforms/openai',
  title: 'OpenAI: Agents SDK',
  providerType: 'platform',
  position: 'Model lab turned agent platform.',
  primitives: { model: 3, runtime: 3, deploy: 0, triggers: 0, identity: 0 },
};

describe('buildProviderSkill', () => {
  it('has the right name, family, and frontmatter', () => {
    const s = buildProviderSkill(aws);
    expect(s.family).toBe('providers');
    expect(s.name).toBe('build-on-aws');
    expect(s.content.startsWith('---')).toBe(true);
    const { frontmatter } = parse(s.content);
    expect(frontmatter).toMatch(/name:\s*build-on-aws/);
    expect(frontmatter).toMatch(/description:/);
  });

  it('places strong primitives in Strong and gaps in Gaps, never crossed', () => {
    const { sections } = parse(buildProviderSkill(openai).content);
    const strong = Object.keys(sections).find((h) => h.startsWith('Strong'))!;
    const gaps = Object.keys(sections).find((h) => h.startsWith('Gaps'))!;
    // model scores 3 → in Strong, not in Gaps.
    expect(sections[strong]).toContain('Model / LLM access');
    expect(sections[gaps]).not.toContain('Model / LLM access');
    // deploy scores 0 → in Gaps, not in Strong.
    expect(sections[gaps]).toContain('Deployment, scaling & networking');
    expect(sections[strong]).not.toContain('Deployment, scaling & networking');
  });

  it('is constrained (no other vendors) and includes the position + a Rules section', () => {
    const s = buildProviderSkill(aws);
    expect(s.content.toLowerCase()).toMatch(/not.*(other vendors|shop)/);
    expect(s.content).toContain(aws.position);
    expect(parse(s.content).sections).toHaveProperty('Rules');
    expect(s.content).toContain('35/36');
  });

  it('never crosses a score-3 into gaps or a 0 into strong (property)', () => {
    const scoreArb = fc.dictionary(fc.constantFrom(...PRIMITIVE_KEYS), fc.integer({ min: 0, max: 3 }));
    fc.assert(
      fc.property(scoreArb, (scores) => {
        const { sections } = parse(
          buildProviderSkill({ ...aws, primitives: scores as ProviderInfo['primitives'] }).content,
        );
        const strong = sections[Object.keys(sections).find((h) => h.startsWith('Strong'))!];
        const gaps = sections[Object.keys(sections).find((h) => h.startsWith('Gaps'))!];
        for (const def of PRIMITIVES) {
          const v = (scores as Record<string, number>)[def.key] ?? 0;
          if (v >= 3) expect(gaps).not.toContain(`**${def.label}**`);
          if (v <= 0) expect(strong).not.toContain(`**${def.label}**`);
        }
      }),
      { seed: SEED, numRuns: RUNS },
    );
  });
});

describe('buildChoosePrimitiveSkill', () => {
  const providers: ProviderInfo[] = [
    { slug: 'p/groq', title: 'Groq', providerType: 'primitive', primitives: { model: 3 } },
    { slug: 'p/weak', title: 'WeakModelCo', providerType: 'primitive', primitives: { model: 1 } },
    { slug: 'p/none', title: 'NoModelCo', providerType: 'primitive', primitives: {} },
    { slug: 'pl/azure', title: 'Azure: Foundry', providerType: 'platform', primitives: { model: 2 } },
  ];

  it('names and family are correct', () => {
    const s = buildChoosePrimitiveSkill('inference', 'model', providers);
    expect(s.name).toBe('choose-inference');
    expect(s.family).toBe('composition');
    const { frontmatter } = parse(s.content);
    expect(frontmatter).toMatch(/name:\s*choose-inference/);
  });

  it('lists only providers scoring >= 2, strongest-first, and excludes the rest', () => {
    // Candidate bullets live in the intro (above the "## Rules" section), so check
    // the full content rather than just the named sections.
    const body = buildChoosePrimitiveSkill('inference', 'model', providers).content;
    // Candidates render by short name (the title text before the em-dash separator).
    expect(body).toContain('**Groq**'); // score 3
    expect(body).toContain('**Azure**'); // score 2
    expect(body).not.toContain('**WeakModelCo**'); // score 1
    expect(body).not.toContain('**NoModelCo**'); // missing
    // Groq (3) listed before Azure (2).
    expect(body.indexOf('**Groq**')).toBeLessThan(body.indexOf('**Azure**'));
  });

  it('caps the candidate list at 6 (property)', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({
      slug: `p/m${i}`,
      title: `Model Co ${i}`,
      providerType: 'primitive' as const,
      primitives: { model: 3 },
    }));
    fc.assert(
      fc.property(fc.constant(many), (provs) => {
        const bullets = (buildChoosePrimitiveSkill('inference', 'model', provs).content.match(
          /^- \*\*/gm,
        ) ?? []).length;
        expect(bullets).toBeLessThanOrEqual(6);
      }),
      { seed: SEED, numRuns: 1 },
    );
  });

  it('does not throw for an empty providers array', () => {
    expect(() => buildChoosePrimitiveSkill('observability', 'observability', [])).not.toThrow();
  });
});

describe('buildComposeStackSkill', () => {
  const providers: ProviderInfo[] = [
    { slug: 'pl/aws', title: 'AWS: Bedrock', providerType: 'platform', primitives: { durable: 3 } },
    { slug: 'p/temporal', title: 'Temporal', providerType: 'primitive', primitives: { durable: 3 } },
  ];

  it('is named compose-agent-stack in the composition family with all 12 primitives', () => {
    const s = buildComposeStackSkill(providers);
    expect(s.name).toBe('compose-agent-stack');
    expect(s.family).toBe('composition');
    for (const def of PRIMITIVES) expect(s.content).toContain(`${def.num} · ${def.label}`);
  });

  it('ranks the specialist before the platform regardless of input order', () => {
    const platformFirst = buildComposeStackSkill(providers).content;
    const specialistFirst = buildComposeStackSkill([providers[1], providers[0]]).content;
    for (const content of [platformFirst, specialistFirst]) {
      const durableSection = content.split('· Long-running')[1] ?? '';
      const line = durableSection.split('\n').find((l) => l.includes('Temporal')) ?? '';
      expect(line.indexOf('Temporal')).toBeLessThan(line.indexOf('AWS'));
    }
  });

  it('does not throw and still lists all 12 primitives for an empty provider set', () => {
    const s = buildComposeStackSkill([]);
    for (const def of PRIMITIVES) expect(s.content).toContain(`${def.num} · ${def.label}`);
  });
});

describe('buildApplicationSkill', () => {
  const base: UseCaseInfo = {
    skillName: 'coding-agent',
    title: 'Coding agent',
    pageSlug: 'coding-agent',
    anchor: 'Sandbox',
    trigger: 'building a coding agent',
    singleProvider: 'OpenAI Agents SDK + Code Interpreter.',
    bestOfBreed: 'Claude + E2B + Temporal + Langfuse.',
    why: 'The sandbox is the non-negotiable primitive.',
  };

  it('emits name/family, both stacks, the why, and a Rules section', () => {
    const s = buildApplicationSkill(base);
    expect(s.name).toBe('coding-agent');
    expect(s.family).toBe('applications');
    expect(s.content).toContain(base.singleProvider);
    expect(s.content).toContain(base.bestOfBreed);
    expect(s.content).toContain(base.why);
    expect(parse(s.content).sections).toHaveProperty('Rules');
    expect(parse(s.content).frontmatter).toMatch(/description:.*Sandbox/s);
  });

  it('omits any no-code / all-in-one line when the record has none', () => {
    const s = buildApplicationSkill(base);
    expect(s.content).not.toMatch(/no-code/i);
    expect(s.content).not.toMatch(/all-in-one/i);
  });

  it('includes the no-code option only when present', () => {
    const withNoCode = { ...base, noCodeOption: 'Workato covers it no-code.' };
    const s = buildApplicationSkill(withNoCode);
    expect(s.content).toContain('All-in-one no-code option');
    expect(s.content).toContain(withNoCode.noCodeOption);
  });
});
