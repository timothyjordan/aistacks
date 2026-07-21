# buildComposeStackSkill
> Build the cross-vendor "compose-agent-stack" best-of-breed skill that picks the strongest provider per primitive.

## Acceptance criteria
- Returns an object with `name`, `family`, and `content`.
- `name` is exactly `"compose-agent-stack"`.
- `family` is exactly `"composition"`.
- `content` begins with a YAML frontmatter block containing `name:` and `description:`.

## Must
- The content contains a section for each of the 12 primitives (so all 12 taxonomy primitives are represented).
- For each primitive it presents the strongest provider picks (specialists first), drawn from the given providers.
- The content includes a Rules section instructing the agent not to introduce providers outside the directory and that it selects and wires rather than redesigning the taxonomy.

## Must not
- Must not throw for an empty providers array.
- Must not invent a primitive outside the 12-primitive taxonomy.
