# selfSufficiency
> Sum a provider's 12 primitive scores into a self-sufficiency total out of 36.

## Acceptance criteria
- Returns the sum of the normalized (clamped to [0,3]) scores across all 12 primitives.
- A provider scoring 3 on every primitive totals 36 (the maximum).
- A provider with no scores (undefined, or an empty object) totals 0.

## Must
- Accept a partial object: primitives that are missing/undefined count as 0.
- Only the 12 known primitive keys contribute (model, runtime, tools, durable, sandbox, memory, rag, identity, observability, guardrails, deploy, triggers).
- Clamp each contributing score to [0,3] before summing (a stray 5 counts as 3; a stray -2 counts as 0).
- Return 0 when the argument is `undefined`.

## Must not
- Must not throw for `undefined` or a partial scores object.
- Must not exceed 36 or go below 0.
- Must not count unknown extra keys toward the total.
