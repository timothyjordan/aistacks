import { describe, it, expect } from 'vitest';
import { removeSkills } from '../src/skill/manifest.ts';
import type { Manifest, ManifestSkill } from '../src/skill/manifest.ts';

// Tests derived strictly from the removeSkills spec:
//   - Returns a Manifest with the named skills removed from its `skills` array.
//   - Removing every remaining skill (empty result) returns null.
//   - A null base returns null.
//   - Remove only entries whose `name` is in `names`; leave the rest untouched.
//   - Preserve `version` and `mode` from the base when entries remain.
//   - Removing an absent name is a no-op.
//   - Must not mutate `base`.
//   - Must not throw on null base / empty names / names not present.
//   - Must not return an empty-`skills` manifest.

const skill = (name: string, family = 'core'): ManifestSkill =>
  ({ name, family } as unknown as ManifestSkill);

const manifest = (
  skills: ManifestSkill[],
  version = '1.2.3',
  mode = 'copy',
): Manifest => ({ version, mode: mode as Manifest['mode'], skills });

describe('removeSkills', () => {
  describe('null / empty handling', () => {
    it('returns null when base is null', () => {
      expect(removeSkills(null, ['anything'])).toBeNull();
    });

    it('returns null when base is null and names is empty', () => {
      expect(removeSkills(null, [])).toBeNull();
    });

    it('does not throw on a null base', () => {
      expect(() => removeSkills(null, ['a', 'b'])).not.toThrow();
    });

    it('returns null when removing every remaining skill', () => {
      const base = manifest([skill('a'), skill('b')]);
      expect(removeSkills(base, ['a', 'b'])).toBeNull();
    });

    it('returns null when removing the single remaining skill', () => {
      const base = manifest([skill('only')]);
      expect(removeSkills(base, ['only'])).toBeNull();
    });

    it('returns null (not an empty-skills manifest) when result would be empty', () => {
      const base = manifest([skill('a')]);
      const result = removeSkills(base, ['a']);
      // Must not return an empty-`skills` manifest.
      expect(result).toBeNull();
      expect(result).not.toEqual(expect.objectContaining({ skills: [] }));
    });

    it('does not throw on an empty names list', () => {
      const base = manifest([skill('a')]);
      expect(() => removeSkills(base, [])).not.toThrow();
    });
  });

  describe('removal behavior', () => {
    it('removes only the named skills, leaving the rest untouched', () => {
      const base = manifest([skill('a'), skill('b'), skill('c')]);
      const result = removeSkills(base, ['b']);
      expect(result).not.toBeNull();
      expect(result!.skills).toEqual([skill('a'), skill('c')]);
    });

    it('removes multiple named skills', () => {
      const base = manifest([skill('a'), skill('b'), skill('c'), skill('d')]);
      const result = removeSkills(base, ['a', 'c']);
      expect(result).not.toBeNull();
      expect(result!.skills).toEqual([skill('b'), skill('d')]);
    });

    it('does not remove skills whose name is not in the names list', () => {
      const base = manifest([skill('keep'), skill('drop')]);
      const result = removeSkills(base, ['drop']);
      expect(result).not.toBeNull();
      expect(result!.skills.map((s) => s.name)).toEqual(['keep']);
    });

    it('removes entries by name regardless of their family', () => {
      const base = manifest([
        skill('a', 'core'),
        skill('b', 'extra'),
        skill('c', 'core'),
      ]);
      const result = removeSkills(base, ['b']);
      expect(result).not.toBeNull();
      expect(result!.skills).toEqual([skill('a', 'core'), skill('c', 'core')]);
    });
  });

  describe('no-op for absent names', () => {
    it('returns the same remaining skills when a name is not present', () => {
      const base = manifest([skill('a'), skill('b')]);
      const result = removeSkills(base, ['not-here']);
      expect(result).not.toBeNull();
      expect(result!.skills).toEqual([skill('a'), skill('b')]);
    });

    it('treats an empty names list as a no-op', () => {
      const base = manifest([skill('a'), skill('b')]);
      const result = removeSkills(base, []);
      expect(result).not.toBeNull();
      expect(result!.skills).toEqual([skill('a'), skill('b')]);
    });

    it('removes present names and ignores absent ones in the same call', () => {
      const base = manifest([skill('a'), skill('b')]);
      const result = removeSkills(base, ['a', 'ghost']);
      expect(result).not.toBeNull();
      expect(result!.skills).toEqual([skill('b')]);
    });
  });

  describe('version and mode preservation', () => {
    it('preserves version and mode from the base when entries remain', () => {
      const base = manifest([skill('a'), skill('b')], '9.9.9', 'link');
      const result = removeSkills(base, ['a']);
      expect(result).not.toBeNull();
      expect(result!.version).toBe('9.9.9');
      expect(result!.mode).toBe('link');
    });

    it('preserves copy mode', () => {
      const base = manifest([skill('a'), skill('b')], '0.0.1', 'copy');
      const result = removeSkills(base, ['b']);
      expect(result).not.toBeNull();
      expect(result!.version).toBe('0.0.1');
      expect(result!.mode).toBe('copy');
    });
  });

  describe('immutability of base', () => {
    it('does not mutate the base argument', () => {
      const base = manifest([skill('a'), skill('b'), skill('c')]);
      const snapshot = manifest([skill('a'), skill('b'), skill('c')]);
      removeSkills(base, ['b']);
      expect(base).toEqual(snapshot);
      expect(base.skills).toHaveLength(3);
    });

    it('does not mutate the base skills array on a no-op', () => {
      const base = manifest([skill('a'), skill('b')]);
      const snapshot = manifest([skill('a'), skill('b')]);
      removeSkills(base, ['absent']);
      expect(base).toEqual(snapshot);
    });

    it('does not mutate the base when the result is null', () => {
      const base = manifest([skill('a')]);
      const snapshot = manifest([skill('a')]);
      removeSkills(base, ['a']);
      expect(base).toEqual(snapshot);
    });

    it('returns a result whose skills array is not the same reference as base.skills', () => {
      const base = manifest([skill('a'), skill('b')]);
      const result = removeSkills(base, ['a']);
      expect(result).not.toBeNull();
      expect(result!.skills).not.toBe(base.skills);
    });
  });
});
