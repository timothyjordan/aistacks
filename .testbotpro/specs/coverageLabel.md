# coverageLabel
> Return a concise, factual human-readable label for each of the four maturity states.

## Acceptance criteria
- Produces four distinct, non-empty strings for `'ga'`, `'partial'`, `'preview'`, and `'none'`.
- Avoids evaluative/judgmental language (e.g. no numeric scores or "strong").

## Must
- Normalize unknown/nullish inputs to the `'none'` label.
