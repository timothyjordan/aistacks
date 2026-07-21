# scoreLabel
> Human-readable label for a 0–3 primitive score.

## Acceptance criteria
- A score of 3 is labeled as strong first-party / GA.
- A score of 2 is labeled as GA but partial/adjacent.
- A score of 1 is labeled as preview/partner.
- A score of 0 (or missing) is labeled as not offered.

## Must
- Return a non-empty string for every input.
- Treat `undefined`/`null`/negative as 0 ("not offered").
- Treat values above 3 as 3 (the strong label).
- The four bands (3, 2, 1, 0) each produce a DISTINCT label string.

## Must not
- Must not throw for any numeric, `undefined`, or `null` input.
- Must not return an empty string.
