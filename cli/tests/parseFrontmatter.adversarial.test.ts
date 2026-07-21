import { describe, it, expect } from "vitest";
import { parseFrontmatter, type SkillFrontmatter } from "../src/skill/frontmatter.ts";

/**
 * Adversarial tests for `parseFrontmatter`, derived strictly from the spec
 * (specText), NOT from the implementation.
 *
 * Spec summary:
 *  - Extract `name` and `description` from a SKILL.md's leading YAML frontmatter.
 *  - Frontmatter is the first `---` ... `---` block at the start of the file.
 *  - No leading fence => object with both fields undefined.
 *  - Strip surrounding double quotes from a quoted value.
 *  - A `description` value may itself contain colons; keep all text after the
 *    first `key:`.
 *  - Only parse the leading block; ignore later `---` / `name:` / `description:`.
 *  - Return a plain object with only `name` and/or `description` keys.
 *  - Must not throw on empty string, body-only file, or a block missing keys.
 *  - Whitespace around the value is trimmed.
 */

describe("parseFrontmatter", () => {
  describe("acceptance criteria", () => {
    it("returns name and description from a leading frontmatter block", () => {
      const text = ["---", "name: my-skill", "description: A useful skill", "---", "", "Body content"].join("\n");
      const result = parseFrontmatter(text);
      expect(result.name).toBe("my-skill");
      expect(result.description).toBe("A useful skill");
    });

    it("returns both fields undefined when there is no leading fence", () => {
      const text = "Just some body text\nwith name: not-a-skill\nand more lines";
      const result = parseFrontmatter(text);
      expect(result.name).toBeUndefined();
      expect(result.description).toBeUndefined();
    });
  });

  describe("must: strip surrounding double quotes", () => {
    it("strips surrounding double quotes from a quoted description", () => {
      const text = ["---", 'description: "Use when something happens"', "---"].join("\n");
      const result = parseFrontmatter(text);
      expect(result.description).toBe("Use when something happens");
    });

    it("strips surrounding double quotes from a quoted name", () => {
      const text = ["---", 'name: "my-skill"', "---"].join("\n");
      const result = parseFrontmatter(text);
      expect(result.name).toBe("my-skill");
    });

    it("does not return a value still wrapped in surrounding quotes", () => {
      const text = ["---", 'description: "Quoted value"', "---"].join("\n");
      const result = parseFrontmatter(text);
      expect(result.description).toBeDefined();
      // Must not start/end with the surrounding double quotes.
      expect(result.description!.startsWith('"')).toBe(false);
      expect(result.description!.endsWith('"')).toBe(false);
      expect(result.description).toBe("Quoted value");
    });
  });

  describe("must: descriptions containing colons", () => {
    it("keeps the full text after the first key: when the value contains a colon", () => {
      const text = ["---", "description: Use when: X happens", "---"].join("\n");
      const result = parseFrontmatter(text);
      expect(result.description).toBe("Use when: X happens");
    });

    it("keeps text with multiple colons after the first key:", () => {
      const text = ["---", "description: time is 12:30:45 sharp", "---"].join("\n");
      const result = parseFrontmatter(text);
      expect(result.description).toBe("time is 12:30:45 sharp");
    });

    it("strips quotes AND preserves an inner colon together", () => {
      const text = ["---", 'description: "Use when: do the thing"', "---"].join("\n");
      const result = parseFrontmatter(text);
      expect(result.description).toBe("Use when: do the thing");
    });
  });

  describe("must: only parse the leading block; ignore later lines", () => {
    it("ignores name:/description: lines that appear later in the body", () => {
      const text = [
        "---",
        "name: real-name",
        "description: real description",
        "---",
        "",
        "Body talks about name: fake-name",
        "and description: fake description",
      ].join("\n");
      const result = parseFrontmatter(text);
      expect(result.name).toBe("real-name");
      expect(result.description).toBe("real description");
    });

    it("ignores a later `---` fence and the keys after it", () => {
      const text = [
        "---",
        "name: real-name",
        "---",
        "",
        "Some prose.",
        "",
        "---",
        "name: later-name",
        "description: later description",
        "---",
      ].join("\n");
      const result = parseFrontmatter(text);
      expect(result.name).toBe("real-name");
      // description was never set in the leading block.
      expect(result.description).toBeUndefined();
    });
  });

  describe("must: plain object with only name and/or description keys", () => {
    it("returns an object whose only keys are within {name, description}", () => {
      const text = ["---", "name: my-skill", "description: A skill", "extra: ignored", "---"].join("\n");
      const result = parseFrontmatter(text);
      const allowed = new Set(["name", "description"]);
      for (const key of Object.keys(result)) {
        expect(allowed.has(key)).toBe(true);
      }
    });

    it("does not include unrelated frontmatter keys on the result", () => {
      const text = ["---", "name: my-skill", "version: 1.2.3", "author: someone", "---"].join("\n");
      const result = parseFrontmatter(text) as Record<string, unknown>;
      expect(result.version).toBeUndefined();
      expect(result.author).toBeUndefined();
    });
  });

  describe("must not: throw on edge cases", () => {
    it("does not throw on an empty string", () => {
      expect(() => parseFrontmatter("")).not.toThrow();
      const result = parseFrontmatter("");
      expect(result.name).toBeUndefined();
      expect(result.description).toBeUndefined();
    });

    it("does not throw on a body-only file with no fences", () => {
      const text = "# Title\n\nJust body content, no frontmatter at all.";
      expect(() => parseFrontmatter(text)).not.toThrow();
      const result = parseFrontmatter(text);
      expect(result.name).toBeUndefined();
      expect(result.description).toBeUndefined();
    });

    it("does not throw on a frontmatter block missing the name key", () => {
      const text = ["---", "description: only a description", "---"].join("\n");
      expect(() => parseFrontmatter(text)).not.toThrow();
      const result = parseFrontmatter(text);
      expect(result.description).toBe("only a description");
      expect(result.name).toBeUndefined();
    });

    it("does not throw on a frontmatter block missing the description key", () => {
      const text = ["---", "name: only-a-name", "---"].join("\n");
      expect(() => parseFrontmatter(text)).not.toThrow();
      const result = parseFrontmatter(text);
      expect(result.name).toBe("only-a-name");
      expect(result.description).toBeUndefined();
    });

    it("does not throw on a frontmatter block missing both keys", () => {
      const text = ["---", "version: 1.0.0", "---"].join("\n");
      expect(() => parseFrontmatter(text)).not.toThrow();
      const result = parseFrontmatter(text);
      expect(result.name).toBeUndefined();
      expect(result.description).toBeUndefined();
    });

    it("does not throw on an empty frontmatter block", () => {
      const text = ["---", "---", "", "body"].join("\n");
      expect(() => parseFrontmatter(text)).not.toThrow();
      const result = parseFrontmatter(text);
      expect(result.name).toBeUndefined();
      expect(result.description).toBeUndefined();
    });
  });

  describe("behavior: whitespace around the value is trimmed", () => {
    it("trims surrounding whitespace from the value", () => {
      const text = ["---", "name:    my-skill   ", "description:   A spaced description   ", "---"].join("\n");
      const result = parseFrontmatter(text);
      expect(result.name).toBe("my-skill");
      expect(result.description).toBe("A spaced description");
    });

    it("trims whitespace and then strips surrounding quotes", () => {
      const text = ["---", 'description:   "Padded then quoted"   ', "---"].join("\n");
      const result = parseFrontmatter(text);
      expect(result.description).toBe("Padded then quoted");
    });
  });

  describe("boundary cases", () => {
    it("handles a frontmatter block as the entire file (no body)", () => {
      const text = ["---", "name: my-skill", "description: A skill", "---"].join("\n");
      const result = parseFrontmatter(text);
      expect(result.name).toBe("my-skill");
      expect(result.description).toBe("A skill");
    });

    it("returns a SkillFrontmatter-shaped object", () => {
      const text = ["---", "name: my-skill", "---"].join("\n");
      const result: SkillFrontmatter = parseFrontmatter(text);
      expect(typeof result).toBe("object");
      expect(result).not.toBeNull();
    });
  });
});
