# scoreSymbol
> Map a provider's 0–3 primitive score to the coverage-map symbol used in the directory.

## Acceptance criteria
- A score of 3 returns the strong symbol `●`.
- A score of 1 or 2 returns the partial symbol `◐`.
- A score of 0 returns the not-offered symbol `○`.

## Must
- Treat `undefined` and `null` as not-offered: return `○`.
- Treat any score above 3 the same as 3: return `●` (scores are clamped to [0,3]).
- Treat any negative score as 0: return `○`.
- Return exactly one of the three characters `●`, `◐`, `○` for every input.

## Must not
- Must not throw for any numeric, `undefined`, or `null` input.
- Must not return any string other than `●`, `◐`, or `○`.

## Behavior / Notes
- Non-integer scores are rounded before banding (e.g. 2.5 rounds to 3 → `●`; 0.4 rounds to 0 → `○`).
