/**
 * taxonomy.ts: pure helpers for the 12-primitive taxonomy and factual capability mapping.
 *
 * This module has NO Astro or filesystem imports on purpose: it is the single
 * source of truth for how a provider's factual maturity per primitive becomes a
 * capability symbol, a label, an alphabetical directory listing, and per-primitive
 * provider groups. Both the frontmatter-driven Astro components and the skills
 * generator import it, and it is unit-tested in tests/taxonomy.test.ts.
 *
 * Factual availability/maturity states (no numeric grades or rankings):
 *   ga      -> first-party GA product
 *   partial -> GA via general, partial, or adjacent services
 *   preview -> preview, beta, or partner offering
 *   none    -> not offered (bring your own)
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
  /** Short header used in the capability matrix, e.g. "Model". */
  short: string;
  /** Compact header for dense tables, e.g. "Run". */
  abbr: string;
}

/** The 12 primitives, in canonical taxonomy order. */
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

/** Factual availability/maturity state for a single primitive. */
export type Maturity = 'ga' | 'partial' | 'preview' | 'none';

export const MATURITY_VALUES: readonly Maturity[] = ['ga', 'partial', 'preview', 'none'];

/** A provider's per-primitive availability map. Missing keys mean "none". */
export type PrimitiveCoverage = Partial<Record<PrimitiveKey, Maturity>>;

export type CoverageSymbol = '●' | '◐' | '○';

/**
 * Normalize an arbitrary value into one of the four factual maturity states.
 * Unknown or missing values normalize to 'none'.
 */
export function normalizeMaturity(value: string | undefined | null): Maturity {
  if (!value) return 'none';
  const normalized = value.trim().toLowerCase();
  if (
    normalized === 'ga' ||
    normalized === 'partial' ||
    normalized === 'preview' ||
    normalized === 'none'
  ) {
    return normalized;
  }
  return 'none';
}

/**
 * Map a maturity state to the capability-matrix symbol:
 *   ga                -> ● first-party GA
 *   partial | preview -> ◐ partial, preview, or partner
 *   none              -> ○ not offered (bring your own)
 */
export function coverageSymbol(maturity: string | undefined | null): CoverageSymbol {
  const m = normalizeMaturity(maturity);
  if (m === 'ga') return '●';
  if (m === 'partial' || m === 'preview') return '◐';
  return '○';
}

/** Human-readable factual label for a maturity state, used in tooltips and skills. */
export function coverageLabel(maturity: string | undefined | null): string {
  const m = normalizeMaturity(maturity);
  if (m === 'ga') return 'first-party GA';
  if (m === 'partial') return 'GA via partial or adjacent services';
  if (m === 'preview') return 'preview, beta, or partner';
  return 'not offered';
}

/** Short provider name without the ": product" suffix. */
export function shortName(title: string): string {
  const colonIdx = title.indexOf(': ');
  if (colonIdx !== -1) return title.slice(0, colonIdx);
  return title;
}

export interface DirectoryProvider {
  slug: string;
  title: string;
  providerType?: 'platform' | 'primitive';
  primitives?: PrimitiveCoverage;
}

export interface PrimitiveListing {
  slug: string;
  title: string;
  providerType: 'platform' | 'primitive';
  maturity: Exclude<Maturity, 'none'>;
}

/** Sort providers alphabetically by short name (case-insensitive, non-mutating). */
export function sortAlphabetically<T extends { title: string }>(providers: readonly T[]): T[] {
  return [...providers].sort((a, b) =>
    shortName(a.title).localeCompare(shortName(b.title), 'en', { sensitivity: 'base' }),
  );
}

/**
 * For each primitive, return every provider in the directory that offers it
 * (maturity !== 'none'), sorted alphabetically by provider short name.
 * No rankings or numeric scores are applied.
 */
export function providersByPrimitive(
  providers: readonly DirectoryProvider[],
): Record<PrimitiveKey, PrimitiveListing[]> {
  const sorted = sortAlphabetically(providers);
  const result = {} as Record<PrimitiveKey, PrimitiveListing[]>;
  for (const key of PRIMITIVE_KEYS) {
    const entries: PrimitiveListing[] = [];
    for (const p of sorted) {
      const m = normalizeMaturity(p.primitives?.[key]);
      if (m !== 'none') {
        entries.push({
          slug: p.slug,
          title: p.title,
          providerType: p.providerType ?? 'platform',
          maturity: m,
        });
      }
    }
    result[key] = entries;
  }
  return result;
}
