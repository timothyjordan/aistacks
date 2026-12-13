# buildComposeStackSkill
> Build the neutral `compose-agent-stack` skill listing directory providers across all 12 primitives.

## Acceptance criteria
- Returns `name: "compose-agent-stack"`, `family: "composition"`, and `content` containing all 12 numbered primitives (`<num> · <label>`).
- Groups offering providers into `Specialists` and `Platforms` alphabetically within each primitive, tagged with their factual maturity (`ga`, `partial`, `preview`).
- Output is deterministic and independent of input provider order.

## Must not
- Must not rank providers or endorse one vendor over another.
- Must not include em-dashes or throw on an empty provider array.
