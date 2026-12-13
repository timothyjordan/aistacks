# coverageSymbol
> Map a factual maturity state to its capability-matrix symbol (`●`, `◐`, or `○`).

## Acceptance criteria
- `'ga'` -> `'●'`
- `'partial'` or `'preview'` -> `'◐'`
- `'none'` (or missing/unknown) -> `'○'`

## Must
- Always return one of `['●', '◐', '○']`.

## Must not
- Must not throw on `undefined`, `null`, or unrecognized strings.
