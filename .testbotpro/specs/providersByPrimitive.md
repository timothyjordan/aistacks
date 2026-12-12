# providersByPrimitive
> Group every directory provider offering each of the 12 primitives, sorted alphabetically without ranking.

## Acceptance criteria
- Returns an object keyed by all 12 canonical `PRIMITIVE_KEYS`.
- Excludes providers whose maturity for that primitive is `'none'` or unset.
- Preserves each entry's `slug`, `title`, `providerType` (defaulting to `'platform'`), and factual `maturity` (`'ga' | 'partial' | 'preview'`).
- Sorts entries within every primitive alphabetically by `shortName(title)` regardless of maturity state or input order.

## Must not
- Must not rank `'ga'` ahead of `'partial'` or `'preview'`.
- Must not throw on providers with missing `primitives`.
