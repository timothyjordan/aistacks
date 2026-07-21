# rankBySelfSufficiency
> Order a list of providers by overall self-sufficiency (sum of 12 primitive scores), highest first.

## Acceptance criteria
- Returns the same providers, ordered by descending self-sufficiency total.
- The returned array has the same length as the input (no providers dropped or added).

## Must
- Ties (equal totals) preserve the original input order (stable sort).
- The original input array is not mutated (returns a new array).
- An empty input returns an empty array.
- Each returned element is the original provider object (same identity/fields).

## Must not
- Must not throw when a provider has no `primitives` object (it ranks as total 0).
- Must not change the number of elements.
