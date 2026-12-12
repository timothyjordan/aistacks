import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { parseFrontmatter } from '../src/skill/frontmatter.ts';

const RUN = { seed: 42, numRuns: 100 } as const;

/**
 * Properties derived strictly from the parseFrontmatter spec:
 *  - Round-trips name/description out of a leading `---` fenced YAML block.
 *  - Strips surrounding double quotes.
 *  - Keeps the full description text even when it contains colons.
 *  - Only parses the leading block; ignores later fences / key lines.
 *  - Returns a plain object with only name/description keys.
 *  - Never throws; body-only / fence-less inputs yield undefined fields.
 */

// A YAML-safe single-line value: no newlines, no leading/trailing whitespace,
// no surrounding double quotes (so the produced value is what we expect back),
// and no leading `---` so we never accidentally build a fence.
const plainValue = fc
  .string({ minLength: 1, maxLength: 40 })
  .map((s) => s.replace(/[\r\n]/g, ' ').trim())
  .filter((s) => s.length > 0 && s[0] !== '"' && s !== '---' && !s.startsWith('---'));

// A YAML key token: word-ish, non-empty, no colon/whitespace/newlines.
const keyToken = fc
  .string({ minLength: 1, maxLength: 20 })
  .map((s) => s.replace(/[\s:\r\n"]/g, ''))
  .filter((s) => s.length > 0);

describe('parseFrontmatter (property)', () => {
  it('round-trips arbitrary name and description from a leading frontmatter block', () => {
    fc.assert(
      fc.property(plainValue, plainValue, (name, description) => {
        const text = `---\nname: ${name}\ndescription: ${description}\n---\nbody text here`;
        const result = parseFrontmatter(text);
        expect(result.name).toBe(name);
        expect(result.description).toBe(description);
      }),
      RUN,
    );
  });

  it('strips surrounding double quotes from quoted values', () => {
    fc.assert(
      fc.property(plainValue, plainValue, (name, description) => {
        const text = `---\nname: ${JSON.stringify(name)}\ndescription: ${JSON.stringify(description)}\n---\n`;
        const result = parseFrontmatter(text);
        expect(result.name).toBe(name);
        expect(result.description).toBe(description);
        // Must not return a value still wrapped in its surrounding quotes.
        expect(result.name?.startsWith('"')).not.toBe(true);
        expect(result.description?.startsWith('"')).not.toBe(true);
      }),
      RUN,
    );
  });

  it('keeps the full description text after the first key colon even when it contains colons', () => {
    fc.assert(
      fc.property(
        plainValue,
        fc.array(plainValue, { minLength: 1, maxLength: 4 }),
        (lead, rest) => {
          // Build a value that itself contains colons, e.g. "Use when: X: Y".
          const valueWithColons = [lead, ...rest].join(': ');
          const text = `---\ndescription: ${valueWithColons}\n---\n`;
          const result = parseFrontmatter(text);
          expect(result.description).toBe(valueWithColons);
        },
      ),
      RUN,
    );
  });

  it('only parses the leading block; ignores later fences and key lines in the body', () => {
    fc.assert(
      fc.property(plainValue, plainValue, plainValue, plainValue, (name, description, otherName, otherDesc) => {
        const text =
          `---\nname: ${name}\ndescription: ${description}\n---\n` +
          `Some body paragraph.\n` +
          `---\nname: ${otherName}\ndescription: ${otherDesc}\n---\n` +
          `name: ${otherName}\ndescription: ${otherDesc}\n`;
        const result = parseFrontmatter(text);
        expect(result.name).toBe(name);
        expect(result.description).toBe(description);
      }),
      RUN,
    );
  });

  it('trims whitespace around values', () => {
    fc.assert(
      fc.property(
        plainValue,
        plainValue,
        fc.integer({ min: 0, max: 4 }),
        fc.integer({ min: 0, max: 4 }),
        (name, description, padName, padDesc) => {
          const sp = (n: number) => ' '.repeat(n);
          const text =
            `---\nname:${sp(padName + 1)}${name}${sp(padName)}\n` +
            `description:${sp(padDesc + 1)}${description}${sp(padDesc)}\n---\n`;
          const result = parseFrontmatter(text);
          expect(result.name).toBe(name);
          expect(result.description).toBe(description);
        },
      ),
      RUN,
    );
  });

  it('returns a plain object with only name and/or description keys', () => {
    fc.assert(
      fc.property(plainValue, plainValue, (name, description) => {
        const text = `---\nname: ${name}\ndescription: ${description}\nextra: ignored\n---\n`;
        const result = parseFrontmatter(text);
        const keys = Object.keys(result);
        for (const k of keys) {
          expect(['name', 'description']).toContain(k);
        }
      }),
      RUN,
    );
  });

  it('returns both fields undefined when there is no leading frontmatter fence', () => {
    // Body-only content: arbitrary text that does not begin with a `---` fence.
    const bodyOnly = fc
      .string({ maxLength: 200 })
      .filter((s) => !s.startsWith('---'));
    fc.assert(
      fc.property(bodyOnly, (text) => {
        const result = parseFrontmatter(text);
        expect(result.name).toBeUndefined();
        expect(result.description).toBeUndefined();
      }),
      RUN,
    );
  });

  it('does not throw on arbitrary string input', () => {
    fc.assert(
      fc.property(fc.string(), (text) => {
        expect(() => parseFrontmatter(text)).not.toThrow();
        const result = parseFrontmatter(text);
        expect(typeof result).toBe('object');
        expect(result).not.toBeNull();
      }),
      RUN,
    );
  });

  it('does not throw and yields undefined for missing keys in a frontmatter block', () => {
    fc.assert(
      fc.property(plainValue, fc.boolean(), (value, keepName) => {
        // A block containing only one of the two keys.
        const line = keepName ? `name: ${value}` : `description: ${value}`;
        const text = `---\n${line}\n---\n`;
        let result!: ReturnType<typeof parseFrontmatter>;
        expect(() => {
          result = parseFrontmatter(text);
        }).not.toThrow();
        if (keepName) {
          expect(result.name).toBe(value);
          expect(result.description).toBeUndefined();
        } else {
          expect(result.description).toBe(value);
          expect(result.name).toBeUndefined();
        }
      }),
      RUN,
    );
  });

  it('does not throw on an empty string', () => {
    expect(() => parseFrontmatter('')).not.toThrow();
    const result = parseFrontmatter('');
    expect(result.name).toBeUndefined();
    expect(result.description).toBeUndefined();
  });
});
