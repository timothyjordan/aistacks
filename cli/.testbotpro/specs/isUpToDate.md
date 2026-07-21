# isUpToDate
> Whether a document already contains exactly the block a given stack would render.

Signature: `isUpToDate(content: string, stack: Stack): boolean`.

## Acceptance criteria
- Returns `true` when the document contains an owned block whose text equals `renderBlock(stack)`.
- Returns `false` when there is no block.
- Returns `false` when a block exists but differs from `renderBlock(stack)` (e.g. a different provider).

## Must
- Be consistent with upsert: immediately after `upsertBlock(content, stack)`, `isUpToDate(result, stack)` is `true`.

## Must not
- Must not throw on empty content or content without a block.
