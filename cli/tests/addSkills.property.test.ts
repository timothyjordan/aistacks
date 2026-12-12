import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { addSkills, type Manifest, type ManifestSkill } from '../src/skill/manifest.ts';
import type { SkillMode } from '../src/skill/plan.ts';

// Spec recap (addSkills):
//   addSkills(base: Manifest | null, version: string, mode: SkillMode, skills: ManifestSkill[]): Manifest
// - Returns a Manifest whose `version` and `mode` equal the passed arguments.
// - result.skills contains every previously-present skill plus the newly-added ones.
// - Dedup by `name`: an added skill whose `name` already exists must NOT create a duplicate.
// - A null `base` => manifest containing just the added skills.
// - Deterministic / order-stable: skills array sorted the same way regardless of input order,
//   so the same set always serializes identically (byte-stable).
// - Each skill's `family` carried through alongside its `name`.
// - Must not mutate `base`; must not include duplicate names; must not throw on null base / empty skills.

const FAMILY_VALUES = ['anthropic', 'openai', 'google', 'meta', 'mistral', 'community'];

const ASSERT_OPTS = { seed: 42, numRuns: 100 } as const;

const skillName = fc.string({ minLength: 1, maxLength: 8 });
const family = fc.constantFrom(...FAMILY_VALUES);

const arbSkill: fc.Arbitrary<ManifestSkill> = fc.record({
  name: skillName,
  family: family as unknown as fc.Arbitrary<ManifestSkill['family']>,
});

// A list of skills with unique names (so we control "the set" of names precisely).
const arbUniqueSkills: fc.Arbitrary<ManifestSkill[]> = fc
  .uniqueArray(arbSkill, {
    selector: (s) => s.name,
    maxLength: 10,
  });

const arbVersion = fc.string({ minLength: 1, maxLength: 6 });
const arbMode: fc.Arbitrary<SkillMode> = fc.constantFrom('copy', 'link');

const arbBase: fc.Arbitrary<Manifest> = fc.record({
  version: arbVersion,
  mode: arbMode,
  skills: arbUniqueSkills,
});

const arbBaseOrNull: fc.Arbitrary<Manifest | null> = fc.option(arbBase, { nil: null });

function namesOf(skills: ManifestSkill[]): string[] {
  return skills.map((s) => s.name);
}

function sortedJson(skills: ManifestSkill[]): string {
  // Sort by name only to compare "same set" regardless of input order; the spec
  // guarantees a stable internal order, so we compare the function's own output bytes.
  return JSON.stringify([...skills].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)));
}

function shuffle<T>(arr: T[], picks: number[]): T[] {
  // Deterministic Fisher-Yates using a provided stream of pick indices.
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = picks.length ? picks[(out.length - 1 - i) % picks.length]! % (i + 1) : 0;
    const tmp = out[i]!;
    out[i] = out[j]!;
    out[j] = tmp;
  }
  return out;
}

describe('addSkills (property)', () => {
  it('carries the passed version and mode through to the result', () => {
    fc.assert(
      fc.property(arbBaseOrNull, arbVersion, arbMode, arbUniqueSkills, (base, version, mode, skills) => {
        const result = addSkills(base, version, mode, skills);
        expect(result.version).toBe(version);
        expect(result.mode).toBe(mode);
      }),
      ASSERT_OPTS,
    );
  });

  it('result contains every previously-present skill plus the newly-added ones (by name)', () => {
    fc.assert(
      fc.property(arbBaseOrNull, arbVersion, arbMode, arbUniqueSkills, (base, version, mode, skills) => {
        const result = addSkills(base, version, mode, skills);
        const resultNames = new Set(namesOf(result.skills));
        const baseNames = base ? namesOf(base.skills) : [];
        for (const n of baseNames) expect(resultNames.has(n)).toBe(true);
        for (const s of skills) expect(resultNames.has(s.name)).toBe(true);
      }),
      ASSERT_OPTS,
    );
  });

  it('never includes duplicate names (dedup by name)', () => {
    fc.assert(
      fc.property(arbBaseOrNull, arbVersion, arbMode, arbUniqueSkills, (base, version, mode, skills) => {
        const result = addSkills(base, version, mode, skills);
        const names = namesOf(result.skills);
        expect(new Set(names).size).toBe(names.length);
      }),
      ASSERT_OPTS,
    );
  });

  it('a null base returns a manifest containing exactly the added skills (by name)', () => {
    fc.assert(
      fc.property(arbVersion, arbMode, arbUniqueSkills, (version, mode, skills) => {
        const result = addSkills(null, version, mode, skills);
        const resultNames = new Set(namesOf(result.skills));
        const addedNames = new Set(namesOf(skills));
        expect(resultNames).toEqual(addedNames);
      }),
      ASSERT_OPTS,
    );
  });

  it('does not throw and yields no skills for a null base with an empty skills array', () => {
    fc.assert(
      fc.property(arbVersion, arbMode, (version, mode) => {
        const result = addSkills(null, version, mode, []);
        expect(result.version).toBe(version);
        expect(result.mode).toBe(mode);
        expect(result.skills).toEqual([]);
      }),
      ASSERT_OPTS,
    );
  });

  it('is order-stable: the same set of skills in any order produces identical output', () => {
    fc.assert(
      fc.property(arbVersion, arbMode, arbUniqueSkills, fc.array(fc.nat(), { maxLength: 20 }), (version, mode, skills, picks) => {
        const reordered = shuffle(skills, picks);
        const a = addSkills(null, version, mode, skills);
        const b = addSkills(null, version, mode, reordered);
        // Byte-stable: same set in any order serializes identically.
        expect(JSON.stringify(a)).toBe(JSON.stringify(b));
      }),
      ASSERT_OPTS,
    );
  });

  it('is idempotent: adding the same set twice equals adding it once', () => {
    fc.assert(
      fc.property(arbBaseOrNull, arbVersion, arbMode, arbUniqueSkills, (base, version, mode, skills) => {
        const once = addSkills(base, version, mode, skills);
        const twice = addSkills(once, version, mode, skills);
        expect(JSON.stringify(twice)).toBe(JSON.stringify(once));
      }),
      ASSERT_OPTS,
    );
  });

  it('does not mutate the base argument', () => {
    fc.assert(
      fc.property(arbBase, arbVersion, arbMode, arbUniqueSkills, (base, version, mode, skills) => {
        const snapshot = JSON.stringify(base);
        addSkills(base, version, mode, skills);
        expect(JSON.stringify(base)).toBe(snapshot);
      }),
      ASSERT_OPTS,
    );
  });

  it('carries each added skill\'s family through alongside its name', () => {
    fc.assert(
      fc.property(arbVersion, arbMode, arbUniqueSkills, (version, mode, skills) => {
        const result = addSkills(null, version, mode, skills);
        const byName = new Map(result.skills.map((s) => [s.name, s.family]));
        for (const s of skills) {
          expect(byName.get(s.name)).toBe(s.family);
        }
      }),
      ASSERT_OPTS,
    );
  });

  it('compares as the same set regardless of input order (name+family preserved)', () => {
    fc.assert(
      fc.property(arbVersion, arbMode, arbUniqueSkills, fc.array(fc.nat(), { maxLength: 20 }), (version, mode, skills, picks) => {
        const a = addSkills(null, version, mode, skills);
        const b = addSkills(null, version, mode, shuffle(skills, picks));
        expect(sortedJson(a.skills)).toBe(sortedJson(b.skills));
      }),
      ASSERT_OPTS,
    );
  });
});
