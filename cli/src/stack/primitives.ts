/**
 * The 12-primitive taxonomy, in canonical order. Mirrors the source of truth in
 * the site's `src/lib/taxonomy.ts` (kept in sync by hand; the taxonomy is fixed
 * at 12). Used to order and label the agent-stack block.
 */
export interface PrimitiveDef {
  key: string;
  num: number;
  label: string;
}

export const PRIMITIVES: readonly PrimitiveDef[] = [
  { key: 'model', num: 1, label: 'Model / LLM access' },
  { key: 'runtime', num: 2, label: 'Agent runtime & orchestration' },
  { key: 'tools', num: 3, label: 'Tools & integrations' },
  { key: 'durable', num: 4, label: 'Long-running / durable execution' },
  { key: 'sandbox', num: 5, label: 'Secure compute & sandboxing' },
  { key: 'memory', num: 6, label: 'State & memory' },
  { key: 'rag', num: 7, label: 'Knowledge / RAG' },
  { key: 'identity', num: 8, label: 'Identity, auth & secrets' },
  { key: 'observability', num: 9, label: 'Observability, eval & tracing' },
  { key: 'guardrails', num: 10, label: 'Guardrails & safety' },
  { key: 'deploy', num: 11, label: 'Deployment, scaling & networking' },
  { key: 'triggers', num: 12, label: 'Triggers, events & scheduling' },
];

export const PRIMITIVE_KEYS: readonly string[] = PRIMITIVES.map((p) => p.key);

export function primitiveDef(key: string): PrimitiveDef | undefined {
  return PRIMITIVES.find((p) => p.key === key);
}
