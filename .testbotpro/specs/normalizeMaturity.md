# normalizeMaturity
> Normalize an arbitrary maturity value into one of the four factual states (`ga`, `partial`, `preview`, `none`).

## Acceptance criteria
- Returns `'ga'`, `'partial'`, `'preview'`, or `'none'`.
- Matches canonical values case-insensitively and ignores surrounding whitespace.

## Must
- Map `undefined`, `null`, empty string, and unrecognized strings to `'none'`.

## Must not
- Must not throw on any input.
- Must not return any value outside `['ga', 'partial', 'preview', 'none']`.
