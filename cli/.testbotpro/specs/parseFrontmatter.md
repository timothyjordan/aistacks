# parseFrontmatter
> Extract `name` and `description` from a SKILL.md's leading YAML frontmatter.

## Acceptance criteria
- Given a file whose content starts with a `---` fence, a YAML block, and a closing `---`, returns the `name:` and `description:` values from that block.
- A file with no leading frontmatter fence returns an object with both fields undefined.

## Must
- Strip surrounding double quotes from a quoted value (e.g. `description: "Use when…"` → `Use when…`).
- Correctly read a `description` whose value contains a colon (e.g. `description: Use when: X` keeps the full text after the first `key:`), since SKILL.md descriptions routinely contain colons.
- Only parse the leading frontmatter block (the first `---`…`---`); ignore `---` or `name:`/`description:` lines that appear later in the body.
- Return a plain object with only `name` and/or `description` keys.

## Must not
- Must not throw on empty string, a body-only file (no fences), or a frontmatter block missing one or both keys.
- Must not return a value still wrapped in its surrounding quotes.

## Behavior / Notes
- Whitespace around the value is trimmed.
