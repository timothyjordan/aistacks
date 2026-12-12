/**
 * Unit + property tests for src/lib/taxonomy.ts.
 *
 * Verifies the factual maturity enum (ga / partial / preview / none), symbol
 * mapping (ga -> ●, partial|preview -> ◐, none -> ○), shortName parsing,
 * alphabetical sorting, and neutral per-primitive provider listings.
 */
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import {
  normalizeMaturity,
  coverageSymbol,
  coverageLabel,
  shortName,
  sortAlphabetically,
  providersByPrimitive,
  PRIMITIVE_KEYS,
  MATURITY_VALUES,
  type DirectoryProvider,
  type Maturity,
} from '../src/lib/taxonomy.ts';

const SEED = 42;
const RUNS = 100;

const anyStringish = fc.oneof(
  fc.constantFrom(...MATURITY_VALUES),
  fc.string({ maxLength: 12 }),
  fc.constant(undefined),
  fc.constant(null),
);

describe('normalizeMaturity', () => {
  it('accepts the four canonical states case-insensitively', () => {
    expect(normalizeMaturity('ga')).toBe('ga');
    expect(normalizeMaturity('GA')).toBe('ga');
    expect(normalizeMaturity('partial')).toBe('partial');
    expect(normalizeMaturity('preview')).toBe('preview');
    expect(normalizeMaturity('none')).toBe('none');
  });

  it('normalizes unknown, empty, or nullish values to none', () => {
    expect(normalizeMaturity(undefined)).toBe('none');
    expect(normalizeMaturity(null)).toBe('none');
    expect(normalizeMaturity('')).toBe('none');
    expect(normalizeMaturity('strong')).toBe('none');
  });

  it('always returns a valid Maturity value (property)', () => {
    fc.assert(
      fc.property(anyStringish, (v) => {
        expect(MATURITY_VALUES).toContain(normalizeMaturity(v as string));
      }),
      { seed: SEED, numRuns: RUNS },
    );
  });
});

describe('coverageSymbol', () => {
  it('maps ga -> ●, partial|preview -> ◐, none -> ○', () => {
    expect(coverageSymbol('ga')).toBe('●');
    expect(coverageSymbol('partial')).toBe('◐');
    expect(coverageSymbol('preview')).toBe('◐');
    expect(coverageSymbol('none')).toBe('○');
    expect(coverageSymbol(undefined)).toBe('○');
  });

  it('only returns one of the three symbols (property)', () => {
    fc.assert(
      fc.property(anyStringish, (v) => {
        expect(['●', '◐', '○']).toContain(coverageSymbol(v as string));
      }),
      { seed: SEED, numRuns: RUNS },
    );
  });
});

describe('coverageLabel', () => {
  it('returns four distinct, non-empty factual labels', () => {
    const labels = MATURITY_VALUES.map((m) => coverageLabel(m));
    labels.forEach((l) => expect(l.length).toBeGreaterThan(0));
    expect(new Set(labels).size).toBe(4);
  });
});

describe('shortName', () => {
  it('extracts provider name before ": " and leaves plain names intact', () => {
    expect(shortName('AWS: Bedrock AgentCore')).toBe('AWS');
    expect(shortName('Google Cloud: Gemini Enterprise Agent Platform')).toBe('Google Cloud');
    expect(shortName('Temporal')).toBe('Temporal');
  });
});

describe('sortAlphabetically', () => {
  it('sorts case-insensitively by short name without mutating input', () => {
    const input = [
      { title: 'Vercel: AI SDK' },
      { title: 'AWS: Bedrock AgentCore' },
      { title: 'anthropic: Claude' },
    ];
    const snapshot = [...input];
    const sorted = sortAlphabetically(input);
    expect(sorted.map((p) => p.title)).toEqual([
      'anthropic: Claude',
      'AWS: Bedrock AgentCore',
      'Vercel: AI SDK',
    ]);
    expect(input).toEqual(snapshot);
    expect(sorted).not.toBe(input);
  });
});

describe('providersByPrimitive', () => {
  const providers: DirectoryProvider[] = [
    { slug: 'platforms/zeta', title: 'Zeta: Cloud', providerType: 'platform', primitives: { model: 'ga', memory: 'partial' } },
    { slug: 'primitive-providers/alpha', title: 'Alpha', providerType: 'primitive', primitives: { model: 'partial' } },
    { slug: 'platforms/empty', title: 'Empty: Cloud', providerType: 'platform', primitives: { model: 'none' } },
  ];

  it('returns all 12 keys, excludes none/missing, and sorts alphabetically (never ranked by maturity)', () => {
    const grouped = providersByPrimitive(providers);
    expect(Object.keys(grouped).sort()).toEqual([...PRIMITIVE_KEYS].sort());
    expect(grouped.model.map((x) => x.slug)).toEqual(['primitive-providers/alpha', 'platforms/zeta']);
    expect(grouped.memory.map((x) => x.slug)).toEqual(['platforms/zeta']);
    expect(grouped.tools).toEqual([]);
  });

  it('never includes maturity === none entries (property)', () => {
    const provArb = fc.array(
      fc.record({
        slug: fc.string({ minLength: 1, maxLength: 6 }),
        title: fc.string({ minLength: 1, maxLength: 8 }),
        providerType: fc.constantFrom('platform' as const, 'primitive' as const),
        primitives: fc.dictionary(
          fc.constantFrom(...PRIMITIVE_KEYS),
          fc.constantFrom(...MATURITY_VALUES) as fc.Arbitrary<Maturity>,
        ),
      }),
      { maxLength: 8 },
    );
    fc.assert(
      fc.property(provArb, (provs) => {
        const grouped = providersByPrimitive(provs);
        for (const k of PRIMITIVE_KEYS) {
          for (const e of grouped[k]) {
            expect(['ga', 'partial', 'preview']).toContain(e.maturity);
          }
        }
      }),
      { seed: SEED, numRuns: RUNS },
    );
  });
});
