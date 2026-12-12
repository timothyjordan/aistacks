import { defineCollection } from 'astro:content';
import { z } from 'astro:schema';
import { docsLoader } from '@astrojs/starlight/loaders';
import { docsSchema } from '@astrojs/starlight/schema';

/**
 * Factual availability/maturity per primitive. Every key is optional: platform
 * pages specify all 12, while primitive-provider pages list only the
 * primitive(s) they offer and leave the rest unset (treated as 'none' by
 * src/lib/taxonomy.ts).
 */
const maturityEnum = z.enum(['ga', 'partial', 'preview', 'none']);

const primitiveCoverage = z
  .object({
    model: maturityEnum,
    runtime: maturityEnum,
    tools: maturityEnum,
    durable: maturityEnum,
    sandbox: maturityEnum,
    memory: maturityEnum,
    rag: maturityEnum,
    identity: maturityEnum,
    observability: maturityEnum,
    guardrails: maturityEnum,
    deploy: maturityEnum,
    triggers: maturityEnum,
  })
  .partial();

/**
 * AI Stacks frontmatter. This is the single source of truth: the capability
 * matrix, the per-page `.md` equivalents, and the generated agent skills are
 * all derived from these fields. Keep the schema aligned with
 * scripts/generate-skills.ts and src/lib/taxonomy.ts.
 */
const aistacksFields = z.object({
  /** Marks a directory page as a platform or specialist primitive provider. */
  providerType: z.enum(['platform', 'primitive']).optional(),
  /** One-line factual summary of what the provider offers. */
  position: z.string().optional(),
  /** For primitive providers: the primitive(s) it focuses on. */
  owns: z.string().optional(),
  /** Date the provider's claims were last verified against primary docs. */
  lastVerified: z.coerce.date().optional(),
  /** Factual maturity per primitive; drives the capability matrix and skills. */
  primitives: primitiveCoverage.optional(),
  /** Canonical pricing page used for freshness re-verification and visible links. */
  pricingUrl: z.string().url().optional(),
  /** Slug of the matching `build-on-<provider>` skill, e.g. "build-on-aws". */
  skill: z.string().optional(),
});

export const collections = {
  docs: defineCollection({
    loader: docsLoader(),
    schema: docsSchema({ extend: aistacksFields }),
  }),
};
