# strongestPerPrimitive
> For each of the 12 primitives, rank the given providers by their score for that primitive, strongest first.

## Acceptance criteria
- Returns an object keyed by all 12 primitive keys; each value is an array of rankings for that primitive.
- Within each primitive, providers are ordered by descending normalized score.
- A provider whose score for a primitive is 0 or missing is EXCLUDED from that primitive's list.

## Must
- Each ranking entry carries the provider's `slug`, `title`, and its normalized `score` for that primitive.
- Ties (equal scores) preserve the original input order (stable sort).
- A provider can appear in multiple primitives' lists (once per primitive it scores > 0 on).
- Given an empty providers array, every primitive maps to an empty array.

## Must not
- Must not include a provider with score 0 (or undefined) in a primitive's list.
- Must not throw when a provider has no `primitives` object.
- Must not omit any of the 12 primitive keys from the returned object.

## Behavior / Notes
- The reported `score` is the clamped/normalized value, not the raw input.
