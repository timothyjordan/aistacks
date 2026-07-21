import { defineCollection } from 'astro:content';
import { z } from 'astro:schema';
import { docsLoader } from '@astrojs/starlight/loaders';
import { docsSchema } from '@astrojs/starlight/schema';

/**
 * Per-primitive scores (0–3). Every key is optional: platform pages set all 12,
 * while a canonical primitive-provider page only scores the primitive(s) it owns
 * and leaves the rest unset (treated as 0 by src/lib/scoring.ts).
 */
const primitiveScores = z
  .object({
    model: z.number().min(0).max(3),
    runtime: z.number().min(0).max(3),
    tools: z.number().min(0).max(3),
    durable: z.number().min(0).max(3),
    sandbox: z.number().min(0).max(3),
    memory: z.number().min(0).max(3),
    rag: z.number().min(0).max(3),
    identity: z.number().min(0).max(3),
    observability: z.number().min(0).max(3),
    guardrails: z.number().min(0).max(3),
    deploy: z.number().min(0).max(3),
    triggers: z.number().min(0).max(3),
  })
  .partial();

/**
 * AI Stacks frontmatter. This is the single source of truth: the coverage map,
 * the self-sufficiency matrix, the per-page `.md` equivalents, and the generated
 * agent skills are all derived from these fields. Keep the schema aligned with
 * scripts/generate-skills.mjs and src/lib/scoring.ts.
 */
const aistacksFields = z.object({
  /** Marks a directory page as a comparable provider entry. */
  providerType: z.enum(['platform', 'primitive']).optional(),
  /** One-line positioning statement shown at the top of a provider page. */
  position: z.string().optional(),
  /** For primitive providers: the primitive it is the reference implementation of. */
  owns: z.string().optional(),
  /** Date the provider's claims were last verified against primary docs. */
  lastVerified: z.coerce.date().optional(),
  /** 0–3 score per primitive; drives every generated comparison. */
  primitives: primitiveScores.optional(),
  /** Canonical pricing page used for freshness re-verification. */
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
