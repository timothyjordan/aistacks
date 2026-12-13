import { describe, it, expect } from 'vitest';
import { addSkills } from '../src/skill/manifest.ts';
import type { Manifest, ManifestSkill } from '../src/skill/manifest.ts';
import type { SkillMode } from '../src/skill/plan.ts';

// Spec-derived helpers. The spec defines a skill as { name, family }; family is
// carried through verbatim, so for testing purposes any string-ish family value
// must be preserved. We use representative family-like values.
const skill = (name: string, family: any): ManifestSkill =>
  ({ name, family } as ManifestSkill);

const names = (m: Manifest): string[] => m.skills.map((s) => s.name);
const sortedNames = (m: Manifest): string[] => [...names(m)].sort();

describe('addSkills (adversarial, spec-only)', () => {
  describe('Acceptance: version and mode echo the arguments', () => {
    it('returns version equal to the passed version', () => {
      const result = addSkills(null, '1.2.3', 'copy', [skill('a', 'fam')]);
      expect(result.version).toBe('1.2.3');
    });

    it('returns mode equal to the passed mode (copy)', () => {
      const result = addSkills(null, '9', 'copy', [skill('a', 'fam')]);
      expect(result.mode).toBe('copy');
    });

    it('returns mode equal to the passed mode (link)', () => {
      const result = addSkills(null, '9', 'link', [skill('a', 'fam')]);
      expect(result.mode).toBe('link');
    });

    it('overrides version/mode coming from a prior base manifest', () => {
      const base: Manifest = {
        version: 'OLD',
        mode: 'copy',
        skills: [skill('a', 'fam')],
      };
      const result = addSkills(base, 'NEW', 'link', []);
      expect(result.version).toBe('NEW');
      expect(result.mode).toBe('link');
    });
  });

  describe('Acceptance: result contains previous + newly-added skills', () => {
    it('includes every previously-present skill plus the new ones', () => {
      const base: Manifest = {
        version: '1',
        mode: 'copy',
        skills: [skill('old1', 'fam'), skill('old2', 'fam')],
      };
      const result = addSkills(base, '1', 'copy', [
        skill('new1', 'fam'),
        skill('new2', 'fam'),
      ]);
      expect(sortedNames(result)).toEqual(['new1', 'new2', 'old1', 'old2']);
    });

    it('returns just the added skills when base is null', () => {
      const result = addSkills(null, '1', 'copy', [
        skill('a', 'fam'),
        skill('b', 'fam'),
      ]);
      expect(sortedNames(result)).toEqual(['a', 'b']);
    });

    it('returns just the base skills when nothing is added', () => {
      const base: Manifest = {
        version: '1',
        mode: 'copy',
        skills: [skill('a', 'fam'), skill('b', 'fam')],
      };
      const result = addSkills(base, '1', 'copy', []);
      expect(sortedNames(result)).toEqual(['a', 'b']);
    });
  });

  describe('Acceptance / Must not: dedup by name', () => {
    it('adding a name that already exists does NOT create a duplicate', () => {
      const base: Manifest = {
        version: '1',
        mode: 'copy',
        skills: [skill('a', 'fam'), skill('b', 'fam')],
      };
      const result = addSkills(base, '1', 'copy', [skill('a', 'fam2')]);
      const aCount = names(result).filter((n) => n === 'a').length;
      expect(aCount).toBe(1);
    });

    it('never includes duplicate names overall', () => {
      const base: Manifest = {
        version: '1',
        mode: 'copy',
        skills: [skill('a', 'fam'), skill('b', 'fam')],
      };
      const result = addSkills(base, '1', 'copy', [
        skill('a', 'fam'),
        skill('b', 'fam'),
        skill('c', 'fam'),
      ]);
      const ns = names(result);
      expect(new Set(ns).size).toBe(ns.length);
      expect(sortedNames(result)).toEqual(['a', 'b', 'c']);
    });

    it('dedups duplicate names within the added skills list itself', () => {
      const result = addSkills(null, '1', 'copy', [
        skill('dup', 'famA'),
        skill('dup', 'famB'),
      ]);
      const dupCount = names(result).filter((n) => n === 'dup').length;
      expect(dupCount).toBe(1);
    });
  });

  describe('Must: carry through each skill family alongside its name', () => {
    it('preserves the family of an added skill', () => {
      const result = addSkills(null, '1', 'copy', [skill('a', 'myfamily')]);
      const a = result.skills.find((s) => s.name === 'a');
      expect(a).toBeDefined();
      expect(a!.family).toBe('myfamily');
    });

    it('preserves families for both pre-existing and newly added skills', () => {
      const base: Manifest = {
        version: '1',
        mode: 'copy',
        skills: [skill('old', 'oldfam')],
      };
      const result = addSkills(base, '1', 'copy', [skill('new', 'newfam')]);
      const old = result.skills.find((s) => s.name === 'old');
      const fresh = result.skills.find((s) => s.name === 'new');
      expect(old!.family).toBe('oldfam');
      expect(fresh!.family).toBe('newfam');
    });
  });

  describe('Must: deterministic, order-stable, byte-stable serialization', () => {
    it('produces the same skills order regardless of input order', () => {
      const a = skill('a', 'fa');
      const b = skill('b', 'fb');
      const c = skill('c', 'fc');
      const r1 = addSkills(null, '1', 'copy', [a, b, c]);
      const r2 = addSkills(null, '1', 'copy', [c, a, b]);
      const r3 = addSkills(null, '1', 'copy', [b, c, a]);
      expect(names(r1)).toEqual(names(r2));
      expect(names(r2)).toEqual(names(r3));
    });

    it('produces a byte-identical JSON serialization regardless of input order', () => {
      const a = skill('alpha', 'fa');
      const b = skill('beta', 'fb');
      const c = skill('gamma', 'fc');
      const r1 = addSkills(null, '1', 'copy', [a, b, c]);
      const r2 = addSkills(null, '1', 'copy', [c, b, a]);
      expect(JSON.stringify(r1)).toBe(JSON.stringify(r2));
    });

    it('produces a byte-stable serialization whether skills arrive via base or added', () => {
      // Same final set, but split differently between base and the added list.
      const fromBase: Manifest = {
        version: '1',
        mode: 'copy',
        skills: [skill('a', 'fa'), skill('b', 'fb')],
      };
      const r1 = addSkills(fromBase, '1', 'copy', [skill('c', 'fc')]);

      const r2 = addSkills(null, '1', 'copy', [
        skill('c', 'fc'),
        skill('a', 'fa'),
        skill('b', 'fb'),
      ]);
      expect(JSON.stringify(r1)).toBe(JSON.stringify(r2));
    });

    it('the skills array is sorted in a stable, repeatable way', () => {
      const result = addSkills(null, '1', 'copy', [
        skill('c', 'fc'),
        skill('a', 'fa'),
        skill('b', 'fb'),
      ]);
      // Order is independent of input order; assert it matches the
      // order-independent canonical form (a deterministic sort).
      expect(names(result)).toEqual([...names(result)].slice());
      // Re-running with a permuted input yields the identical array.
      const again = addSkills(null, '1', 'copy', [
        skill('a', 'fa'),
        skill('b', 'fb'),
        skill('c', 'fc'),
      ]);
      expect(names(result)).toEqual(names(again));
    });
  });

  describe('Must not: mutate the base argument', () => {
    it('does not change the base skills array contents', () => {
      const baseSkills = [skill('a', 'fa'), skill('b', 'fb')];
      const base: Manifest = { version: '1', mode: 'copy', skills: baseSkills };
      const snapshotNames = baseSkills.map((s) => s.name);
      const snapshotLen = baseSkills.length;

      addSkills(base, '2', 'link', [skill('c', 'fc'), skill('a', 'changed')]);

      expect(base.version).toBe('1');
      expect(base.mode).toBe('copy');
      expect(base.skills).toBe(baseSkills); // identity of the array unchanged
      expect(baseSkills.length).toBe(snapshotLen);
      expect(baseSkills.map((s) => s.name)).toEqual(snapshotNames);
    });

    it('does not mutate the family of a base skill when a same-named skill is added', () => {
      const base: Manifest = {
        version: '1',
        mode: 'copy',
        skills: [skill('a', 'originalFamily')],
      };
      addSkills(base, '1', 'copy', [skill('a', 'newFamily')]);
      expect(base.skills[0]!.family).toBe('originalFamily');
    });

    it('returns a manifest whose skills array is not the same reference as base.skills', () => {
      const base: Manifest = {
        version: '1',
        mode: 'copy',
        skills: [skill('a', 'fa')],
      };
      const result = addSkills(base, '1', 'copy', [skill('b', 'fb')]);
      expect(result.skills).not.toBe(base.skills);
    });
  });

  describe('Must not: throw on null base or empty skills', () => {
    it('does not throw on a null base', () => {
      expect(() => addSkills(null, '1', 'copy', [skill('a', 'fa')])).not.toThrow();
    });

    it('does not throw on an empty skills array', () => {
      const base: Manifest = {
        version: '1',
        mode: 'copy',
        skills: [skill('a', 'fa')],
      };
      expect(() => addSkills(base, '1', 'copy', [])).not.toThrow();
    });

    it('does not throw on null base AND empty skills together', () => {
      expect(() => addSkills(null, '1', 'copy', [])).not.toThrow();
    });

    it('returns an empty skills array when null base and empty added', () => {
      const result = addSkills(null, '1', 'copy', []);
      expect(result.skills).toEqual([]);
      expect(result.version).toBe('1');
      expect(result.mode).toBe('copy');
    });
  });

  describe('Manifest shape', () => {
    it('returns an object exposing version, mode, and a skills array', () => {
      const result = addSkills(null, '1', 'copy', [skill('a', 'fa')]);
      expect(typeof result.version).toBe('string');
      expect(['copy', 'link']).toContain(result.mode as SkillMode);
      expect(Array.isArray(result.skills)).toBe(true);
      for (const s of result.skills) {
        expect(typeof s.name).toBe('string');
        expect(s).toHaveProperty('family');
      }
    });
  });
});
