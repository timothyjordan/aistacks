# buildChoosePrimitiveSkill
> Build a neutral, per-primitive comparison skill (`choose-<suffix>`) listing every directory provider offering that primitive.

## Acceptance criteria
- Returns an object with `name` (`"choose-" + skillSuffix`), `family` (`"composition"`), and `content` with YAML frontmatter.
- Excludes providers with maturity `'none'` or missing for the target primitive.
- Groups offering providers into Specialist providers and Platform providers, sorted alphabetically within each group, with factual maturity labels.

## Must not
- Must not rank providers by score or truncate valid directory entries to a top-N leaderboard.
- Must not include em-dashes or throw on an empty providers array.
