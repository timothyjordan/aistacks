/**
 * Unit + property tests for src/lib/scoring.ts.
 *
 * Oracles are derived from the taxonomy spec (.testbotpro/specs/*.md), not from
 * the implementation: 3 → ●, 1–2 → ◐, 0 → ○; scores clamp to [0,3]; the
 * self-sufficiency total is the sum out of 36; rankings are score-descending and
 * stable on ties. Authored after an adversarial testbotpro pass over these units.
 */
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import {
  scoreSymbol,
  scoreLabel,
  normalizeScore,
  selfSufficiency,
  strongestPerPrimitive,
  rankBySelfSufficiency,
  PRIMITIVE_KEYS,
  MAX_SELF_SUFFICIENCY,
  type PrimitiveScores,
} from '../src/lib/scoring.ts';

const SEED = 42;
const RUNS = 100;
const anyNumberish = fc.oneof(
  fc.integer({ min: -10, max: 10 }),
  fc.double({ min: -10, max: 10, noNaN: false }),
  fc.constant(undefined),
  fc.constant(null),
);

describe('normalizeScore', () => {
  it('maps the four bands and clamps out-of-range integers', () => {
    expect(normalizeScore(0)).toBe(0);
    expect(normalizeScore(1)).toBe(1);
    expect(normalizeScore(2)).toBe(2);
    expect(normalizeScore(3)).toBe(3);
    expect(normalizeScore(5)).toBe(3);
    expect(normalizeScore(-2)).toBe(0);
  });

  it('treats undefined/null/NaN as 0', () => {
    expect(normalizeScore(undefined)).toBe(0);
    expect(normalizeScore(null)).toBe(0);
    expect(normalizeScore(NaN)).toBe(0);
  });

  it('rounds non-integers within range', () => {
    expect(normalizeScore(1.4)).toBe(1);
    expect(normalizeScore(1.5)).toBe(2);
    expect(normalizeScore(2.6)).toBe(3);
  });

  it('always returns an integer in [0,3] and never throws (property)', () => {
    fc.assert(
      fc.property(anyNumberish, (n) => {
        const r = normalizeScore(n as number);
        expect(Number.isInteger(r)).toBe(true);
        expect(r).toBeGreaterThanOrEqual(0);
        expect(r).toBeLessThanOrEqual(3);
      }),
      { seed: SEED, numRuns: RUNS },
    );
  });
});

describe('scoreSymbol', () => {
  it('maps the bands: 3 → ●, 1|2 → ◐, 0 → ○', () => {
    expect(scoreSymbol(3)).toBe('●');
    expect(scoreSymbol(2)).toBe('◐');
    expect(scoreSymbol(1)).toBe('◐');
    expect(scoreSymbol(0)).toBe('○');
  });

  it('clamps and treats nullish as not-offered', () => {
    expect(scoreSymbol(5)).toBe('●');
    expect(scoreSymbol(-1)).toBe('○');
    expect(scoreSymbol(undefined)).toBe('○');
    expect(scoreSymbol(null)).toBe('○');
  });

  it('only ever returns one of the three symbols (property)', () => {
    fc.assert(
      fc.property(anyNumberish, (n) => {
        expect(['●', '◐', '○']).toContain(scoreSymbol(n as number));
      }),
      { seed: SEED, numRuns: RUNS },
    );
  });
});

describe('scoreLabel', () => {
  it('produces a distinct, non-empty label for each band', () => {
    const labels = [scoreLabel(0), scoreLabel(1), scoreLabel(2), scoreLabel(3)];
    labels.forEach((l) => expect(l.length).toBeGreaterThan(0));
    expect(new Set(labels).size).toBe(4);
  });

  it('collapses nullish/negative to the 0 label and >3 to the 3 label', () => {
    expect(scoreLabel(undefined)).toBe(scoreLabel(0));
    expect(scoreLabel(-5)).toBe(scoreLabel(0));
    expect(scoreLabel(9)).toBe(scoreLabel(3));
  });
});

describe('selfSufficiency', () => {
  const full: PrimitiveScores = Object.fromEntries(PRIMITIVE_KEYS.map((k) => [k, 3]));

  it('sums to 36 at all-3s and 0 for empty/undefined', () => {
    expect(selfSufficiency(full)).toBe(MAX_SELF_SUFFICIENCY);
    expect(selfSufficiency({})).toBe(0);
    expect(selfSufficiency(undefined)).toBe(0);
  });

  it('counts missing keys as 0 and clamps stray values', () => {
    expect(selfSufficiency({ model: 3, runtime: 3 })).toBe(6);
    expect(selfSufficiency({ model: 5, runtime: -2 } as PrimitiveScores)).toBe(3);
  });

  it('ignores unknown keys', () => {
    expect(selfSufficiency({ model: 3, bogus: 3 } as PrimitiveScores)).toBe(3);
  });

  it('stays within [0,36] for arbitrary score maps (property)', () => {
    const scoreMap = fc.dictionary(
      fc.constantFrom(...PRIMITIVE_KEYS),
      fc.integer({ min: -5, max: 8 }),
    );
    fc.assert(
      fc.property(scoreMap, (m) => {
        const total = selfSufficiency(m as PrimitiveScores);
        expect(total).toBeGreaterThanOrEqual(0);
        expect(total).toBeLessThanOrEqual(MAX_SELF_SUFFICIENCY);
      }),
      { seed: SEED, numRuns: RUNS },
    );
  });
});

describe('strongestPerPrimitive', () => {
  const providers = [
    { slug: 'a', title: 'A', primitives: { model: 2, memory: 3 } },
    { slug: 'b', title: 'B', primitives: { model: 3 } },
    { slug: 'c', title: 'C', primitives: { model: 0, memory: 3 } },
  ];

  it('returns all 12 keys and ranks descending, excluding 0/missing', () => {
    const r = strongestPerPrimitive(providers);
    expect(Object.keys(r).sort()).toEqual([...PRIMITIVE_KEYS].sort());
    expect(r.model.map((x) => x.slug)).toEqual(['b', 'a']); // 3 before 2; c (0) excluded
    expect(r.memory.map((x) => x.slug)).toEqual(['a', 'c']); // tie at 3 → input order
    expect(r.tools).toEqual([]);
  });

  it('reports the normalized score and never throws on missing primitives', () => {
    const r = strongestPerPrimitive([{ slug: 'x', title: 'X' }]);
    PRIMITIVE_KEYS.forEach((k) => expect(r[k]).toEqual([]));
    const clamped = strongestPerPrimitive([{ slug: 'y', title: 'Y', primitives: { model: 9 } }]);
    expect(clamped.model[0].score).toBe(3);
  });

  it('every listed entry has score > 0 (property)', () => {
    const provArb = fc.array(
      fc.record({
        slug: fc.string({ minLength: 1, maxLength: 6 }),
        title: fc.string({ minLength: 1, maxLength: 6 }),
        primitives: fc.dictionary(fc.constantFrom(...PRIMITIVE_KEYS), fc.integer({ min: 0, max: 3 })),
      }),
      { maxLength: 8 },
    );
    fc.assert(
      fc.property(provArb, (provs) => {
        const r = strongestPerPrimitive(provs as never);
        for (const k of PRIMITIVE_KEYS) for (const e of r[k]) expect(e.score).toBeGreaterThan(0);
      }),
      { seed: SEED, numRuns: RUNS },
    );
  });
});

describe('rankBySelfSufficiency', () => {
  it('orders by total descending, stable on ties, without mutating input', () => {
    const input = [
      { slug: 'low', title: 'Low', primitives: { model: 1 } },
      { slug: 'hi', title: 'Hi', primitives: { model: 3, runtime: 3 } },
      { slug: 'tieA', title: 'TieA', primitives: { model: 1 } },
    ];
    const snapshot = [...input];
    const ranked = rankBySelfSufficiency(input);
    expect(ranked.map((p) => p.slug)).toEqual(['hi', 'low', 'tieA']);
    expect(ranked).toHaveLength(input.length);
    expect(input).toEqual(snapshot); // not mutated
    expect(ranked).not.toBe(input); // new array
  });

  it('preserves length for any input (property)', () => {
    const provArb = fc.array(
      fc.record({
        slug: fc.string({ minLength: 1, maxLength: 6 }),
        title: fc.string({ minLength: 1, maxLength: 6 }),
        primitives: fc.option(
          fc.dictionary(fc.constantFrom(...PRIMITIVE_KEYS), fc.integer({ min: 0, max: 3 })),
          { nil: undefined },
        ),
      }),
      { maxLength: 10 },
    );
    fc.assert(
      fc.property(provArb, (provs) => {
        expect(rankBySelfSufficiency(provs as never)).toHaveLength(provs.length);
      }),
      { seed: SEED, numRuns: RUNS },
    );
  });
});
