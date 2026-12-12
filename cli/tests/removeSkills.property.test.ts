import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { removeSkills, type ManifestSkill } from '../src/skill/manifest.ts';

// Property tests for `removeSkills(base, names)` derived strictly from the spec:
//
// - Returns a Manifest with the named skills removed from its `skills` array.
// - Removing every remaining skill (manifest would be empty) returns `null`.
// - A `null` base returns `null`.
// - Removes only entries whose `name` is in `names`; leaves the rest untouched.
// - Preserves `version` and `mode` from the base when entries remain.
// - Removing a name not present is a no-op.
// - Must not mutate `base`.
// - Must not throw on null base, empty names, or names not present.

const FAMILIES: readonly ManifestSkill['family'][] = ['providers', 'composition', 'applications'];
const SKILL_MODES = ['copy', 'link'] as const;

const ASSERT_OPTS = { seed: 42, numRuns: 100 } as const;

const arbName = fc.string({ minLength: 1, maxLength: 8 });
const arbFamily = fc.constantFrom(...FAMILIES);
const arbMode = fc.constantFrom(...SKILL_MODES);
const arbVersion = fc.string({ minLength: 1, maxLength: 8 });

const arbSkill = fc.record({
  name: arbName,
  family: arbFamily,
});

// A manifest whose skills have unique names (so removal semantics are unambiguous).
const arbManifestWithUniqueNames = fc
  .uniqueArray(arbSkill, { selector: (s) => s.name, minLength: 1, maxLength: 8 })
  .chain((skills) =>
    fc.record({
      version: arbVersion,
      mode: arbMode,
      skills: fc.constant(skills),
    }),
  );

const deepClone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

describe('removeSkills (property)', () => {
  it('a null base returns null', () => {
    fc.assert(
      fc.property(fc.array(arbName), (names) => {
        expect(removeSkills(null, names)).toBeNull();
      }),
      ASSERT_OPTS,
    );
  });

  it('removed names are absent from the result', () => {
    fc.assert(
      fc.property(
        arbManifestWithUniqueNames,
        fc.array(arbName, { maxLength: 8 }),
        (base, names) => {
          const result = removeSkills(deepClone(base), names);
          if (result === null) return;
          const removed = new Set(names);
          for (const skill of result.skills) {
            expect(removed.has(skill.name)).toBe(false);
          }
        },
      ),
      ASSERT_OPTS,
    );
  });

  it('remaining skills are preserved untouched (not in names list)', () => {
    fc.assert(
      fc.property(
        arbManifestWithUniqueNames,
        fc.array(arbName, { maxLength: 8 }),
        (base, names) => {
          const result = removeSkills(deepClone(base), names);
          const removed = new Set(names);
          const expectedRemaining = base.skills.filter((s) => !removed.has(s.name));
          if (expectedRemaining.length === 0) {
            expect(result).toBeNull();
          } else {
            expect(result).not.toBeNull();
            expect(result!.skills).toEqual(expectedRemaining);
          }
        },
      ),
      ASSERT_OPTS,
    );
  });

  it('removing all remaining skills returns null', () => {
    fc.assert(
      fc.property(arbManifestWithUniqueNames, (base) => {
        const allNames = base.skills.map((s) => s.name);
        expect(removeSkills(deepClone(base), allNames)).toBeNull();
      }),
      ASSERT_OPTS,
    );
  });

  it('removing none (empty names) yields the same remaining set', () => {
    fc.assert(
      fc.property(arbManifestWithUniqueNames, (base) => {
        const result = removeSkills(deepClone(base), []);
        expect(result).not.toBeNull();
        expect(result!.skills).toEqual(base.skills);
      }),
      ASSERT_OPTS,
    );
  });

  it('removing a name that is not present is a no-op', () => {
    fc.assert(
      fc.property(arbManifestWithUniqueNames, (base) => {
        const present = new Set(base.skills.map((s) => s.name));
        // Build a name guaranteed not present.
        let absent = '~absent~';
        while (present.has(absent)) absent += '~';
        const result = removeSkills(deepClone(base), [absent]);
        expect(result).not.toBeNull();
        expect(result!.skills).toEqual(base.skills);
      }),
      ASSERT_OPTS,
    );
  });

  it('preserves version and mode from the base when entries remain', () => {
    fc.assert(
      fc.property(
        arbManifestWithUniqueNames,
        fc.array(arbName, { maxLength: 8 }),
        (base, names) => {
          const result = removeSkills(deepClone(base), names);
          if (result === null) return;
          expect(result.version).toBe(base.version);
          expect(result.mode).toBe(base.mode);
        },
      ),
      ASSERT_OPTS,
    );
  });

  it('does not mutate the base argument', () => {
    fc.assert(
      fc.property(
        arbManifestWithUniqueNames,
        fc.array(arbName, { maxLength: 8 }),
        (base, names) => {
          const snapshot = deepClone(base);
          removeSkills(base, names);
          expect(base).toEqual(snapshot);
        },
      ),
      ASSERT_OPTS,
    );
  });

  it('does not throw on null base, empty names, or absent names', () => {
    fc.assert(
      fc.property(arbManifestWithUniqueNames, (base) => {
        expect(() => removeSkills(null, [])).not.toThrow();
        expect(() => removeSkills(deepClone(base), [])).not.toThrow();
        expect(() => removeSkills(deepClone(base), ['~definitely-absent~'])).not.toThrow();
      }),
      ASSERT_OPTS,
    );
  });
});
