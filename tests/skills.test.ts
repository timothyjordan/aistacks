/**
 * Unit + property tests for src/lib/skills.ts.
 *
 * Verifies neutral, non-rating skill generation: valid YAML frontmatter,
 * accurate section membership (ga vs. partial/preview vs. not offered),
 * alphabetical listings with zero numeric scores or vendor rankings, and
 * scoped Rules sections.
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
import { PRIMITIVES, PRIMITIVE_KEYS, MATURITY_VALUES, type Maturity } from '../src/lib/taxonomy.ts';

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
  position: 'A modular hyperscaler agent platform.',
  primitives: {
    model: 'ga', runtime: 'ga', tools: 'ga', durable: 'ga', sandbox: 'ga', memory: 'ga',
    rag: 'ga', identity: 'ga', observability: 'ga', guardrails: 'ga', deploy: 'ga', triggers: 'partial',
  },
};

const openai: ProviderInfo = {
  slug: 'platforms/openai',
  title: 'OpenAI: Agents SDK',
  providerType: 'platform',
  position: 'Model lab agent platform.',
  primitives: { model: 'ga', runtime: 'ga', deploy: 'none', triggers: 'none', identity: 'none' },
};

describe('buildProviderSkill', () => {
  it('has the right name, family, and frontmatter without numeric scores or em-dashes', () => {
    const s = buildProviderSkill(aws);
    expect(s.family).toBe('providers');
    expect(s.name).toBe('build-on-aws');
    expect(s.content.startsWith('---')).toBe(true);
    expect(s.content).not.toContain('—');
    expect(s.content).not.toMatch(/\/36\b/);
    const { frontmatter } = parse(s.content);
    expect(frontmatter).toMatch(/name:\s*build-on-aws/);
    expect(frontmatter).toMatch(/description:/);
  });

  it('places ga primitives in First-party GA and none in Not offered, never crossed', () => {
    const { sections } = parse(buildProviderSkill(openai).content);
    const ga = sections['First-party GA'];
    const gaps = sections['Not offered (bring your own)'];
    expect(ga).toContain('Model / LLM access');
    expect(gaps).not.toContain('Model / LLM access');
    expect(gaps).toContain('Deployment, scaling & networking');
    expect(ga).not.toContain('Deployment, scaling & networking');
  });

  it('stays scoped to the chosen provider and includes position + Rules', () => {
    const s = buildProviderSkill(aws);
    expect(s.content).toContain(aws.position);
    expect(parse(s.content).sections).toHaveProperty('Rules');
    expect(s.content).toContain('Stay within **AWS**');
  });

  it('never crosses a ga primitive into Not offered or a none into First-party GA (property)', () => {
    const covArb = fc.dictionary(
      fc.constantFrom(...PRIMITIVE_KEYS),
      fc.constantFrom(...MATURITY_VALUES) as fc.Arbitrary<Maturity>,
    );
    fc.assert(
      fc.property(covArb, (cov) => {
        const { sections } = parse(
          buildProviderSkill({ ...aws, primitives: cov }).content,
        );
        const ga = sections['First-party GA'];
        const gaps = sections['Not offered (bring your own)'];
        for (const def of PRIMITIVES) {
          const v = cov[def.key] ?? 'none';
          if (v === 'ga') expect(gaps).not.toContain(`**${def.label}:**`);
          if (v === 'none') expect(ga).not.toContain(`**${def.label}:**`);
        }
      }),
      { seed: SEED, numRuns: RUNS },
    );
  });
});

describe('buildChoosePrimitiveSkill', () => {
  const providers: ProviderInfo[] = [
    { slug: 'p/groq', title: 'Groq', providerType: 'primitive', primitives: { model: 'ga' } },
    { slug: 'p/alpha', title: 'AlphaPreview', providerType: 'primitive', primitives: { model: 'preview' } },
    { slug: 'p/none', title: 'NoModelCo', providerType: 'primitive', primitives: {} },
    { slug: 'pl/azure', title: 'Azure: Foundry', providerType: 'platform', primitives: { model: 'partial' } },
  ];

  it('names and family are correct and contains no em-dashes', () => {
    const s = buildChoosePrimitiveSkill('inference', 'model', providers);
    expect(s.name).toBe('choose-inference');
    expect(s.family).toBe('composition');
    expect(s.content).not.toContain('—');
    const { frontmatter } = parse(s.content);
    expect(frontmatter).toMatch(/name:\s*choose-inference/);
  });

  it('lists every provider offering the primitive alphabetically within Specialists and Platforms, excluding none', () => {
    const body = buildChoosePrimitiveSkill('inference', 'model', providers).content;
    expect(body).toContain('**AlphaPreview:**');
    expect(body).toContain('**Groq:**');
    expect(body).toContain('**Azure:**');
    expect(body).not.toContain('**NoModelCo:**');
    expect(body.indexOf('**AlphaPreview:**')).toBeLessThan(body.indexOf('**Groq:**'));
  });

  it('does not throw for an empty providers array', () => {
    expect(() => buildChoosePrimitiveSkill('observability', 'observability', [])).not.toThrow();
  });
});

describe('buildComposeStackSkill', () => {
  const providers: ProviderInfo[] = [
    { slug: 'pl/aws', title: 'AWS: Bedrock', providerType: 'platform', primitives: { durable: 'ga' } },
    { slug: 'p/temporal', title: 'Temporal', providerType: 'primitive', primitives: { durable: 'ga' } },
  ];

  it('is named compose-agent-stack in the composition family with all 12 primitives and zero em-dashes', () => {
    const s = buildComposeStackSkill(providers);
    expect(s.name).toBe('compose-agent-stack');
    expect(s.family).toBe('composition');
    expect(s.content).not.toContain('—');
    for (const def of PRIMITIVES) expect(s.content).toContain(`${def.num} · ${def.label}`);
  });

  it('groups Specialists and Platforms separately and is independent of input order', () => {
    const a = buildComposeStackSkill(providers).content;
    const b = buildComposeStackSkill([providers[1], providers[0]]).content;
    expect(a).toBe(b);
    expect(a).toContain('- **Specialists:** Temporal (ga)');
    expect(a).toContain('- **Platforms:** AWS (ga)');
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
    multiVendor: 'Claude + E2B + Temporal + Langfuse.',
    why: 'The sandbox is the non-negotiable primitive.',
  };

  it('emits name/family, illustrative patterns, workload considerations, and Rules with zero em-dashes', () => {
    const s = buildApplicationSkill(base);
    expect(s.name).toBe('coding-agent');
    expect(s.family).toBe('applications');
    expect(s.content).not.toContain('—');
    expect(s.content).toContain(base.singleProvider);
    expect(s.content).toContain(base.multiVendor);
    expect(s.content).toContain(base.why);
    expect(parse(s.content).sections).toHaveProperty('Rules');
    expect(parse(s.content).frontmatter).toMatch(/description:.*Sandbox/s);
  });

  it('omits any no-code line when the record has none', () => {
    const s = buildApplicationSkill(base);
    expect(s.content).not.toMatch(/No-code example/i);
  });

  it('includes the no-code example only when present', () => {
    const withNoCode = { ...base, noCodeOption: 'Workato covers it no-code.' };
    const s = buildApplicationSkill(withNoCode);
    expect(s.content).toContain('No-code example');
    expect(s.content).toContain(withNoCode.noCodeOption);
  });
});
