# normalizeScore
> Coerce any incoming primitive score into a clean integer in the range [0, 3].

## Acceptance criteria
- Returns an integer between 0 and 3 inclusive for every input.

## Must
- `undefined`, `null`, and `NaN` all return 0.
- Negative numbers return 0.
- Numbers greater than 3 return 3.
- Numbers already in [0, 3] are returned as-is when integral (0→0, 1→1, 2→2, 3→3).
- Non-integer values within range are rounded to the nearest integer (e.g. 1.4→1, 1.5→2, 2.6→3).

## Must not
- Must not throw for any numeric, `undefined`, or `null` input.
- Must not return a value below 0 or above 3.
- Must not return a non-integer.
