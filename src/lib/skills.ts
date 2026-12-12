/**
 * skills.ts: pure builders that turn provider frontmatter and use-case data
 * into the text of installable, scoped agent skills (SKILL.md files).
 *
 * No filesystem or Astro imports: the IO wrapper (scripts/generate-skills.ts)
 * reads frontmatter and writes the files; these functions produce deterministic
 * strings and are unit-tested in tests/skills.test.ts. Skills present factual
 * availability and maturity from the directory without rating or recommending
 * one vendor over another.
 */
import {
  PRIMITIVES,
  type PrimitiveDef,
  type PrimitiveKey,
  type DirectoryProvider,
  type PrimitiveCoverage,
  normalizeMaturity,
  coverageLabel,
  providersByPrimitive,
  shortName,
} from './taxonomy.ts';

const SITE = 'https://aistacks.dev';

export interface ProviderInfo extends DirectoryProvider {
  /** "platform" | "primitive". */
  providerType: 'platform' | 'primitive';
  /** One-line factual summary. */
  position?: string;
  /** For primitive providers: the primitive(s) it focuses on. */
  owns?: string;
  primitives?: PrimitiveCoverage;
}

export interface UseCaseInfo {
  skillName: string;
  title: string;
  pageSlug: string;
  anchor: string;
  trigger: string;
  singleProvider: string;
  multiVendor: string;
  noCodeOption?: string;
  why: string;
}

export interface GeneratedSkill {
  /** Skill name (kebab-case), e.g. "build-on-aws". */
  name: string;
  /** Family directory under plugin/skills/, e.g. "providers". */
  family: 'providers' | 'composition' | 'applications';
  /** Full SKILL.md file contents. */
  content: string;
}

/** YAML-escape a description for the SKILL.md frontmatter. */
function frontmatter(name: string, description: string): string {
  const escaped = description.replace(/"/g, '\\"');
  return `---\nname: ${name}\ndescription: "${escaped}"\n---\n`;
}

// ---------------------------------------------------------------------------
// 1. Provider skills (build-on-<provider>): single-provider, scoped.
// ---------------------------------------------------------------------------

/**
 * Build a `build-on-<slug>` skill for one platform. Lists the provider's
 * first-party GA primitives, its partial/preview/partner ones, and what is not
 * offered (derived from frontmatter). Stays within the provider's boundary.
 */
export function buildProviderSkill(p: ProviderInfo): GeneratedSkill {
  const name = `build-on-${p.slug.replace(/^platforms\//, '')}`;
  const short = shortName(p.title);
  const coverage = p.primitives ?? {};

  const byState = (predicate: (m: ReturnType<typeof normalizeMaturity>) => boolean) =>
    PRIMITIVES.filter((def) => predicate(normalizeMaturity(coverage[def.key])));

  const ga = byState((m) => m === 'ga');
  const partialOrPreview = byState((m) => m === 'partial' || m === 'preview');
  const notOffered = byState((m) => m === 'none');

  const list = (defs: PrimitiveDef[]) =>
    defs.length
      ? defs
          .map((d) => `- **${d.label}:** ${coverageLabel(coverage[d.key])}`)
          .join('\n')
      : '- _(none)_';

  const description =
    `Use when the team has chosen ${short} and wants to build an AI agent using ${short}'s ` +
    `primitives. Lists what ${short} offers first-party GA, what is partial or preview, and ` +
    `what you must bring yourself. Defer to ${SITE}/${p.slug}/ for current pricing and maturity.`;

  const content =
    frontmatter(name, description) +
    `\n# Build on ${p.title}\n\n` +
    (p.position ? `${p.position}\n\n` : '') +
    `Use this skill when your team has chosen ${short} for an AI agent and wants to map the stack ` +
    `to ${short} primitives across the 12-primitive taxonomy.\n\n` +
    `## First-party GA\n\n${list(ga)}\n\n` +
    `## Partial, preview, or partner\n\n${list(partialOrPreview)}\n\n` +
    `## Not offered (bring your own)\n\n${list(notOffered)}\n\n` +
    `## Rules\n\n` +
    `- Stay within **${short}** primitives and services unless asked for external options.\n` +
    `- Where ${short} does not offer a primitive above, state that gap plainly so the builder can ` +
    `choose how to supply it. Do not silently introduce another vendor.\n` +
    `- Prices and feature maturity change monthly. For current figures, fetch ` +
    `${SITE}/${p.slug}.md or ${SITE}/llms-full.txt rather than relying on memorized numbers.\n` +
    `- Keep guidance at the architecture and primitive-mapping level, then let the builder decide ` +
    `implementation details.\n`;

  return { name, family: 'providers', content };
}

// ---------------------------------------------------------------------------
// 2. Composition skills: neutral cross-vendor directory reference.
// ---------------------------------------------------------------------------

/**
 * `compose-agent-stack`: walks the 12-primitive taxonomy and lists the
 * directory providers that offer each primitive (grouped into specialists and
 * platforms, sorted alphabetically). Does not rank or endorse one vendor.
 */
export function buildComposeStackSkill(providers: readonly ProviderInfo[]): GeneratedSkill {
  const name = 'compose-agent-stack';
  const description =
    'Use when assembling a multi-vendor AI agent stack across the 12 primitives. Lists the ' +
    'specialist and platform providers in the AI Stacks directory for each primitive with ' +
    'factual maturity states so the builder can choose and wire them with MCP or standard APIs.';

  const grouped = providersByPrimitive(providers);

  const rows = PRIMITIVES.map((def) => {
    const entries = grouped[def.key];
    const specialists = entries.filter((e) => e.providerType === 'primitive');
    const platforms = entries.filter((e) => e.providerType === 'platform');

    const fmt = (list: typeof entries) =>
      list.map((e) => `${shortName(e.title)} (${e.maturity})`).join(', ');

    const lines: string[] = [`### ${def.num} · ${def.label}`, ''];
    if (specialists.length) lines.push(`- **Specialists:** ${fmt(specialists)}`);
    if (platforms.length) lines.push(`- **Platforms:** ${fmt(platforms)}`);
    if (!specialists.length && !platforms.length) {
      lines.push('- _No directory provider listed; bring your own._');
    }
    return lines.join('\n');
  }).join('\n\n');

  const content =
    frontmatter(name, description) +
    `\n# Compose a multi-vendor agent stack\n\n` +
    `For each of the 12 primitives, the AI Stacks directory lists the providers below ` +
    `(alphabetical within specialists and platforms; maturity tags: \`ga\`, \`partial\`, ` +
    `\`preview\`). Present options and trade-offs neutrally so the builder chooses what fits ` +
    `their constraints, then wire the selected services together via standard protocols such as ` +
    `MCP and OpenAI-compatible APIs.\n\n${rows}\n\n` +
    `## Rules\n\n` +
    `- Draw from the directory providers listed above; do not fabricate provider capabilities.\n` +
    `- Present options and trade-offs neutrally rather than declaring one vendor universally superior.\n` +
    `- Stay within the 12-primitive taxonomy.\n` +
    `- For current pricing, limits, and maturity per provider, fetch the provider's page at ` +
    `${SITE} (append \`.md\`) or ${SITE}/llms-full.txt.\n`;

  return { name, family: 'composition', content };
}

/**
 * `choose-<primitive>`: a focused reference for one primitive (e.g.
 * choose-durable-execution). Lists every directory provider offering that
 * primitive (grouped into specialists and platforms, alphabetical) with its
 * factual maturity state.
 */
export function buildChoosePrimitiveSkill(
  skillSuffix: string,
  primitive: PrimitiveKey,
  providers: readonly ProviderInfo[],
): GeneratedSkill {
  const def = PRIMITIVES.find((d) => d.key === primitive)!;
  const name = `choose-${skillSuffix}`;
  const entries = providersByPrimitive(providers)[primitive];
  const specialists = entries.filter((e) => e.providerType === 'primitive');
  const platforms = entries.filter((e) => e.providerType === 'platform');

  const description =
    `Use when evaluating providers for the "${def.label}" primitive of an AI agent. Lists the ` +
    `specialist and platform providers in the AI Stacks directory for ${def.label.toLowerCase()} ` +
    `with factual maturity states so the builder can compare trade-offs. Scoped to this one primitive.`;

  const renderGroup = (heading: string, list: typeof entries) =>
    list.length
      ? `## ${heading}\n\n` +
        list.map((p) => `- **${shortName(p.title)}:** ${coverageLabel(p.maturity)}`).join('\n')
      : '';

  const blocks = [
    renderGroup('Specialist providers', specialists),
    renderGroup('Platform providers', platforms),
  ].filter(Boolean);

  const listingText = blocks.length
    ? blocks.join('\n\n')
    : '- _No directory provider listed for this primitive; bring your own._';

  const content =
    frontmatter(name, description) +
    `\n# Compare providers for: ${def.label}\n\n` +
    `Directory providers offering the **${def.label}** primitive (#${def.num}), listed ` +
    `alphabetically within each category:\n\n${listingText}\n\n` +
    `## Rules\n\n` +
    `- Present the directory options above neutrally with their maturity, pricing, and trade-offs so the builder decides.\n` +
    `- Stay scoped to ${def.label.toLowerCase()}; defer the rest of the stack to ` +
    `\`compose-agent-stack\` or a provider skill.\n` +
    `- For current pricing and limits, fetch each provider's \`.md\` page at ${SITE} or ${SITE}/llms-full.txt.\n`;

  return { name, family: 'composition', content };
}

// ---------------------------------------------------------------------------
// 3. Application skills: by use-case archetype (illustrative patterns).
// ---------------------------------------------------------------------------

/** Build an application skill from a use-case archetype. */
export function buildApplicationSkill(uc: UseCaseInfo): GeneratedSkill {
  const name = uc.skillName;
  const description =
    `Use when ${uc.trigger}. Explains the anchor primitive (${uc.anchor}), workload constraints, ` +
    `and illustrative single-vendor and multi-vendor stack patterns from the AI Stacks directory.`;

  const noCode = uc.noCodeOption ? `\n- **No-code example:** ${uc.noCodeOption}\n` : '';

  const content =
    frontmatter(name, description) +
    `\n# ${uc.title}\n\n` +
    `**Anchor primitive:** ${uc.anchor}.\n\n` +
    `## Illustrative stack patterns\n\n` +
    `These are example compositions from the directory, not exclusive endorsements. Other ` +
    `providers covering the same primitives can substitute for any slot.\n\n` +
    `- **Single-vendor example:** ${uc.singleProvider}\n` +
    `- **Multi-vendor example:** ${uc.multiVendor}\n` +
    noCode +
    `\n## Workload considerations\n\n${uc.why}\n\n` +
    `## Rules\n\n` +
    `- Start from the anchor primitive and workload constraints above, and let the builder substitute any directory provider that offers the required primitives.\n` +
    `- Stay scoped to this archetype; do not invent capabilities outside the directory.\n` +
    `- For current pricing and maturity, fetch ${SITE}/use-cases/${uc.pageSlug}.md or ${SITE}/llms-full.txt.\n`;

  return { name, family: 'applications', content };
}

/** The four named per-primitive comparison skills. */
export const CHOOSE_SKILLS: { suffix: string; primitive: PrimitiveKey }[] = [
  { suffix: 'durable-execution', primitive: 'durable' },
  { suffix: 'vector-memory', primitive: 'memory' },
  { suffix: 'inference', primitive: 'model' },
  { suffix: 'observability', primitive: 'observability' },
];
