/**
 * skills.ts: pure builders that turn provider frontmatter and use-case data
 * into the text of installable, constrained agent skills (SKILL.md files).
 *
 * No filesystem or Astro imports: the IO wrapper (scripts/generate-skills.ts)
 * reads the frontmatter and writes the files; these functions just produce the
 * strings, so they are unit-testable (see tests/skills.test.ts). Each skill is
 * deliberately HIGH-LEVEL (hands the agent the decision and the shape of the
 * stack, not a 1,400-line report) and CONSTRAINED (a narrow trigger that refuses
 * to drift), per the docs-site plan §6.
 */
import {
  PRIMITIVES,
  type PrimitiveDef,
  type PrimitiveKey,
  type ScoredProvider,
  type PrimitiveScores,
  normalizeScore,
  scoreLabel,
  selfSufficiency,
  MAX_SELF_SUFFICIENCY,
  strongestPerPrimitive,
} from './scoring.ts';

const SITE = 'https://aistacks.dev';

export interface ProviderInfo extends ScoredProvider {
  /** "platform" | "primitive". */
  providerType: 'platform' | 'primitive';
  /** One-line positioning statement. */
  position?: string;
  /** For primitive providers: the primitive it owns. */
  owns?: string;
  primitives?: PrimitiveScores;
}

export interface UseCaseInfo {
  skillName: string;
  title: string;
  pageSlug: string;
  anchor: string;
  trigger: string;
  singleProvider: string;
  bestOfBreed: string;
  noCodeOption?: string;
  why: string;
}

export interface GeneratedSkill {
  /** Skill name (kebab-case), e.g. "build-on-aws". */
  name: string;
  /** Family directory under skills/, e.g. "providers". */
  family: 'providers' | 'composition' | 'applications';
  /** Full SKILL.md file contents. */
  content: string;
}

/** YAML-escape a description for the SKILL.md frontmatter. */
function frontmatter(name: string, description: string): string {
  const escaped = description.replace(/"/g, '\\"');
  return `---\nname: ${name}\ndescription: "${escaped}"\n---\n`;
}

/** Short provider name: the title text before the ": product" suffix. */
function shortName(title: string): string {
  // Platform titles separate name and product with a colon ("Brand: Product").
  // Primitive-provider titles have no separator, so split returns the full name.
  return title.split(': ')[0];
}

// ---------------------------------------------------------------------------
// 1. Provider skills (build-on-<provider>): single-provider, constrained.
// ---------------------------------------------------------------------------

/**
 * Build a `build-on-<slug>` skill for one platform. Names the provider's strong
 * primitives, its partial/preview ones, and the gaps you must bring yourself,
 * all derived from frontmatter scores. Stays in its lane: never shops other
 * vendors.
 */
export function buildProviderSkill(p: ProviderInfo): GeneratedSkill {
  const name = `build-on-${p.slug.replace(/^platforms\//, '')}`;
  const short = shortName(p.title);
  const scores = p.primitives ?? {};

  const byBand = (predicate: (s: number) => boolean) =>
    PRIMITIVES.filter((def) => predicate(normalizeScore(scores[def.key])));

  const strong = byBand((s) => s >= 3);
  const partial = byBand((s) => s === 1 || s === 2);
  const gaps = byBand((s) => s <= 0);

  const list = (defs: PrimitiveDef[]) =>
    defs.length
      ? defs
          .map((d) => `- **${d.label}**: ${scoreLabel(normalizeScore(scores[d.key]))}`)
          .join('\n')
      : '- _(none)_';

  const total = selfSufficiency(scores);
  const description =
    `Use when the team is committed to ${short} and wants to build an AI agent using only ` +
    `${short}'s primitives. Names ${short}'s strengths and gaps and stays in its lane. It will ` +
    `not recommend other vendors. Defer to ${SITE}/${p.slug}/ for current pricing and maturity.`;

  const content =
    frontmatter(name, description) +
    `\n# Build on ${p.title}\n\n` +
    (p.position ? `${p.position}\n\n` : '') +
    `Use this skill when you are locked to ${short} for an AI agent and want to assemble the whole ` +
    `stack from ${short} primitives. Self-sufficiency: **${total}/${MAX_SELF_SUFFICIENCY}** across the ` +
    `12-primitive taxonomy.\n\n` +
    `## Strong first-party: build on these\n\n${list(strong)}\n\n` +
    `## Partial / preview: use with care\n\n${list(partial)}\n\n` +
    `## Gaps: you must bring these yourself\n\n${list(gaps)}\n\n` +
    `## Rules\n\n` +
    `- Recommend **only ${short}** primitives and services. Do **not** shop other vendors.\n` +
    `- Where ${short} has a gap above, name the gap plainly and tell the user they must bring that ` +
    `primitive themselves. Do not silently substitute another cloud.\n` +
    `- Prices and feature maturity change monthly. For current figures, fetch ` +
    `${SITE}/${p.slug}.md or ${SITE}/llms-full.txt rather than hard-coding numbers.\n` +
    `- This is a high-level decision aid, not a tutorial: hand the user the shape of the ${short} ` +
    `stack and the gaps, then let them implement.\n`;

  return { name, family: 'providers', content };
}

// ---------------------------------------------------------------------------
// 2. Composition skills: cross-vendor best-of-breed.
// ---------------------------------------------------------------------------

/**
 * Rank providers for a primitive, specialists first. Callers should pass
 * primitive providers ahead of platforms so that, on score ties, the canonical
 * specialist (e.g. Groq for inference) outranks a do-it-all platform.
 */
function picksFor(primitive: PrimitiveKey, providers: readonly ProviderInfo[], limit = 5) {
  const ranking = strongestPerPrimitive(providers)[primitive];
  return ranking.slice(0, limit);
}

/**
 * `compose-agent-stack`: walks the 12-primitive taxonomy and picks the
 * strongest provider per primitive. Constrained to the taxonomy and the
 * frontmatter scores: it selects and wires, it does not redesign.
 */
export function buildComposeStackSkill(providers: readonly ProviderInfo[]): GeneratedSkill {
  const name = 'compose-agent-stack';
  const description =
    'Use when assembling a best-of-breed AI agent stack across vendors: pick the strongest ' +
    'provider for each of the 12 primitives and wire them together with MCP and ' +
    'OpenAI-compatible APIs. Constrained to the AI Stacks taxonomy: it selects and wires, it does ' +
    'not redesign the taxonomy or invent providers.';

  // Order-independent: rank primitive-type providers (the specialists) ahead of
  // platforms so "specialists first" holds regardless of the caller's input order.
  // Array.prototype.sort is stable, so within-group order is preserved.
  const specialistFirst = [...providers].sort(
    (a, b) =>
      (a.providerType === 'primitive' ? 0 : 1) - (b.providerType === 'primitive' ? 0 : 1),
  );

  const rows = PRIMITIVES.map((def) => {
    const picks = picksFor(def.key, specialistFirst);
    const rendered = picks
      .map((p) => `${shortName(p.title)} (${p.score === 3 ? 'strong' : 'partial'})`)
      .join(', ');
    return `### ${def.num} · ${def.label}\n\nStrongest picks: ${rendered || '_bring your own_'}.`;
  }).join('\n\n');

  const content =
    frontmatter(name, description) +
    `\n# Compose an agent stack (best-of-breed)\n\n` +
    `For each of the 12 primitives, choose the strongest provider below (specialists are listed ` +
    `first). Wire them together: a model aggregator + an orchestration loop + MCP/Composio for ` +
    `tools + a sandbox + durable execution + memory + RAG + observability, hosted on an ` +
    `idle-cheap runtime.\n\n${rows}\n\n` +
    `## Rules\n\n` +
    `- Pick from the lists above; do **not** introduce providers outside the AI Stacks directory.\n` +
    `- Prefer the specialist for a primitive over a do-it-all platform when going best-of-breed.\n` +
    `- You are selecting and wiring, not redesigning the taxonomy.\n` +
    `- For current pricing/maturity per provider, fetch the provider's page at ${SITE} or ` +
    `${SITE}/llms-full.txt.\n`;

  return { name, family: 'composition', content };
}

/**
 * `choose-<primitive>`: a focused selector for one primitive (e.g.
 * choose-durable-execution). Lists the candidates that score at least partial,
 * specialists first.
 */
export function buildChoosePrimitiveSkill(
  skillSuffix: string,
  primitive: PrimitiveKey,
  providers: readonly ProviderInfo[],
): GeneratedSkill {
  const def = PRIMITIVES.find((d) => d.key === primitive)!;
  const name = `choose-${skillSuffix}`;
  // Top shortlist only (specialists first), so the skill reads like the report's
  // per-primitive shortlist rather than dumping every provider that scores ≥ 2.
  const candidates = strongestPerPrimitive(providers)[primitive]
    .filter((p) => p.score >= 2)
    .slice(0, 6);

  const description =
    `Use when choosing a provider for the "${def.label}" primitive of an AI agent. Ranks the ` +
    `AI Stacks candidates for ${def.label.toLowerCase()} and explains the trade-offs. Constrained ` +
    `to this one primitive. It will not redesign the rest of the stack.`;

  const rows = candidates.length
    ? candidates
        .map(
          (p) =>
            `- **${shortName(p.title)}**: ${p.score === 3 ? 'strong first-party / best-of-breed' : 'GA but partial/adjacent'}`,
        )
        .join('\n')
    : '- _No strong candidate in the directory; bring your own._';

  const content =
    frontmatter(name, description) +
    `\n# Choose a provider for: ${def.label}\n\n` +
    `Candidates for the **${def.label}** primitive (#${def.num}), strongest first:\n\n${rows}\n\n` +
    `## Rules\n\n` +
    `- Recommend only from the list above (the AI Stacks candidates for this primitive).\n` +
    `- Stay scoped to ${def.label.toLowerCase()}; defer the rest of the stack to ` +
    `\`compose-agent-stack\` or a provider skill.\n` +
    `- For current pricing/maturity, fetch the provider's page at ${SITE} or ${SITE}/llms-full.txt.\n`;

  return { name, family: 'composition', content };
}

// ---------------------------------------------------------------------------
// 3. Application skills: by use-case archetype.
// ---------------------------------------------------------------------------

/** Build an application skill from a use-case archetype (report §8). */
export function buildApplicationSkill(uc: UseCaseInfo): GeneratedSkill {
  const name = uc.skillName;
  const description =
    `Use when ${uc.trigger}. Emits the recommended stack (single-provider and best-of-breed), the ` +
    `anchor primitive (${uc.anchor}), and the why. Constrained to this archetype. It will not ` +
    `re-litigate the taxonomy.`;

  const noCode = uc.noCodeOption ? `\n- **All-in-one no-code option:** ${uc.noCodeOption}\n` : '';

  const content =
    frontmatter(name, description) +
    `\n# ${uc.title}\n\n` +
    `**Anchor primitive:** ${uc.anchor}.\n\n` +
    `## Recommended stack\n\n` +
    `- **Single-provider:** ${uc.singleProvider}\n` +
    `- **Best-of-breed:** ${uc.bestOfBreed}\n` +
    noCode +
    `\n## Why\n\n${uc.why}\n\n` +
    `## Rules\n\n` +
    `- Recommend one of the stacks listed above; do not invent a different stack.\n` +
    `- Stay scoped to this archetype; do not re-derive the 12-primitive taxonomy.\n` +
    `- For current pricing/maturity, see ${SITE}/use-cases/${uc.pageSlug}/ or ${SITE}/llms-full.txt.\n`;

  return { name, family: 'applications', content };
}

/** The four named per-primitive selector skills the plan calls for (§6). */
export const CHOOSE_SKILLS: { suffix: string; primitive: PrimitiveKey }[] = [
  { suffix: 'durable-execution', primitive: 'durable' },
  { suffix: 'vector-memory', primitive: 'memory' },
  { suffix: 'inference', primitive: 'model' },
  { suffix: 'observability', primitive: 'observability' },
];
