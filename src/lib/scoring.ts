/**
 * scoring.ts: pure helpers for the 12-primitive taxonomy.
 *
 * This module has NO Astro or filesystem imports on purpose: it is the single
 * source of truth for how a 0–3 primitive score becomes a coverage symbol, a
 * label, a self-sufficiency total, and a per-primitive ranking. Both the
 * frontmatter-driven Astro components and the skills generator import it, and
 * it is the unit under test (see tests/scoring.test.ts).
 *
 * Scoring heuristic (from the report, §6): 0 = not offered, 1 = preview/partner,
 * 2 = GA but partial/adjacent, 3 = strong first-party GA. Summed across the 12
 * primitives gives a self-sufficiency score out of 36.
 */

export type PrimitiveKey =
  | 'model'
  | 'runtime'
  | 'tools'
  | 'durable'
  | 'sandbox'
  | 'memory'
  | 'rag'
  | 'identity'
  | 'observability'
  | 'guardrails'
  | 'deploy'
  | 'triggers';

export interface PrimitiveDef {
  /** Stable key used in frontmatter and code. */
  key: PrimitiveKey;
  /** 1-based position in the taxonomy. */
  num: number;
  /** Full name, e.g. "Model / LLM access". */
  label: string;
  /** Short header used in the coverage map, e.g. "Model". */
  short: string;
  /** Very short header used in the dense self-sufficiency matrix, e.g. "Model". */
  abbr: string;
}

/** The 12 primitives, in canonical taxonomy order (report §2). */
export const PRIMITIVES: readonly PrimitiveDef[] = [
  { key: 'model', num: 1, label: 'Model / LLM access', short: 'Model', abbr: 'Model' },
  { key: 'runtime', num: 2, label: 'Agent runtime & orchestration', short: 'Runtime', abbr: 'Run' },
  { key: 'tools', num: 3, label: 'Tools & integrations', short: 'Tools/MCP', abbr: 'Tool' },
  { key: 'durable', num: 4, label: 'Long-running / durable execution', short: 'Durable', abbr: 'Dur' },
  { key: 'sandbox', num: 5, label: 'Secure compute & sandboxing', short: 'Sandbox', abbr: 'Sbx' },
  { key: 'memory', num: 6, label: 'State & memory', short: 'Memory', abbr: 'Mem' },
  { key: 'rag', num: 7, label: 'Knowledge / RAG', short: 'RAG', abbr: 'RAG' },
  { key: 'identity', num: 8, label: 'Identity, auth & secrets', short: 'Identity', abbr: 'ID' },
  { key: 'observability', num: 9, label: 'Observability, eval & tracing', short: 'Observ.', abbr: 'Obs' },
  { key: 'guardrails', num: 10, label: 'Guardrails & safety', short: 'Guardrails', abbr: 'Grd' },
  { key: 'deploy', num: 11, label: 'Deployment, scaling & networking', short: 'Deploy', abbr: 'Dep' },
  { key: 'triggers', num: 12, label: 'Triggers, events & scheduling', short: 'Triggers', abbr: 'Trg' },
];

/** All 12 primitive keys, in canonical order. */
export const PRIMITIVE_KEYS: readonly PrimitiveKey[] = PRIMITIVES.map((p) => p.key);

/** A provider's per-primitive scores. Missing keys mean "not addressed" (0). */
export type PrimitiveScores = Partial<Record<PrimitiveKey, number>>;

export type CoverageSymbol = '●' | '◐' | '○';

/**
 * Map a 0–3 score to the coverage-map symbol used throughout the report:
 *   3      → ● strong first-party
 *   1 or 2 → ◐ partial / preview / adjacent
 *   0 / none → ○ not offered (bring your own)
 * Scores are clamped to [0, 3]; undefined/NaN is treated as 0.
 */
export function scoreSymbol(score: number | undefined | null): CoverageSymbol {
  const s = normalizeScore(score);
  if (s >= 3) return '●';
  if (s >= 1) return '◐';
  return '○';
}

/** Human-readable label for a score, used in tooltips and skills. */
export function scoreLabel(score: number | undefined | null): string {
  const s = normalizeScore(score);
  if (s >= 3) return 'strong first-party (GA)';
  if (s === 2) return 'GA but partial/adjacent';
  if (s === 1) return 'preview/partner';
  return 'not offered';
}

/** Clamp to an integer in [0, 3]; undefined/NaN/negative → 0; >3 → 3. */
export function normalizeScore(score: number | undefined | null): number {
  if (score === undefined || score === null || Number.isNaN(score)) return 0;
  if (score < 0) return 0;
  if (score > 3) return 3;
  return Math.round(score);
}

/**
 * Self-sufficiency total out of 36: the sum of all 12 normalized primitive
 * scores. Used for the §6 atomic-comparison ranking.
 */
export function selfSufficiency(primitives: PrimitiveScores | undefined): number {
  if (!primitives) return 0;
  return PRIMITIVE_KEYS.reduce((sum, key) => sum + normalizeScore(primitives[key]), 0);
}

/** The maximum possible self-sufficiency total (12 primitives × 3). */
export const MAX_SELF_SUFFICIENCY = PRIMITIVE_KEYS.length * 3;

export interface ScoredProvider {
  slug: string;
  title: string;
  primitives?: PrimitiveScores;
}

export interface PrimitiveRanking {
  slug: string;
  title: string;
  score: number;
}

/**
 * For each primitive, rank providers by their score (descending). Ties keep the
 * input order (stable). Providers with a 0/missing score for a primitive are
 * excluded from that primitive's list. Used to pick "the strongest provider per
 * primitive" for the composition skills and the per-primitive comparison.
 */
export function strongestPerPrimitive(
  providers: readonly ScoredProvider[],
): Record<PrimitiveKey, PrimitiveRanking[]> {
  const result = {} as Record<PrimitiveKey, PrimitiveRanking[]>;
  for (const key of PRIMITIVE_KEYS) {
    const ranked = providers
      .map((p, index) => ({
        slug: p.slug,
        title: p.title,
        score: normalizeScore(p.primitives?.[key]),
        index,
      }))
      .filter((p) => p.score > 0)
      .sort((a, b) => b.score - a.score || a.index - b.index)
      .map(({ slug, title, score }) => ({ slug, title, score }));
    result[key] = ranked;
  }
  return result;
}

/** Rank providers by overall self-sufficiency (descending, stable on ties). */
export function rankBySelfSufficiency<T extends ScoredProvider>(providers: readonly T[]): T[] {
  return [...providers]
    .map((p, index) => ({ p, index, total: selfSufficiency(p.primitives) }))
    .sort((a, b) => b.total - a.total || a.index - b.index)
    .map(({ p }) => p);
}
