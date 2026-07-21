# buildProviderSkill
> Build a single-provider, constrained "build-on-<provider>" agent skill from a platform's frontmatter.

## Acceptance criteria
- Returns an object with `name`, `family`, and `content`.
- `family` is exactly `"providers"`.
- `name` is `"build-on-"` followed by the provider slug with any leading `"platforms/"` stripped (e.g. slug `platforms/aws` → name `build-on-aws`).
- `content` begins with a YAML frontmatter block (starts with `---`) containing a `name:` line equal to the skill name and a `description:` line.

## Must
- The skill is CONSTRAINED: the content states it will not recommend other vendors / stays in its lane.
- The content lists the provider's strong primitives (those scoring 3), separately from partial (1–2) and gaps (0/missing).
- The content includes the provider's self-sufficiency total out of 36.
- The content includes a Rules section.
- The provider's `position` text, when present, appears in the content.

## Must not
- Must not throw when the provider has a partial or empty `primitives` object.
- Must not put a primitive that scores 3 into the "gaps" section, nor a 0/missing primitive into the "strong" section.

## Behavior / Notes
- The description is intended as the skill's trigger and names the provider.
