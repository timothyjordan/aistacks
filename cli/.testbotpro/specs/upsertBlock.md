# upsertBlock
> Insert or replace the agent-stack owned block in an AGENTS.md document, leaving everything else untouched.

Signature: `upsertBlock(content: string, stack: Stack): string`. The owned block is delimited by an
HTML-comment begin marker (starting with `<!-- aistacks:stack:begin`) and the end marker
`<!-- aistacks:stack:end -->`.

## Acceptance criteria
- When `content` has no existing block, the returned document **contains** a rendered block (begin + end markers present) and **still contains the entire original `content`** verbatim.
- When `content` already has a block, the returned document replaces only the span between (and including) the markers; the text before the begin marker and after the end marker is byte-for-byte unchanged.
- When `content` is empty (or whitespace only), the result is a new document that contains the block (and a top-level heading).

## Must
- Preserve all user content outside the markers exactly, never modifying, reordering, or dropping it.
- Produce exactly one block (calling it on content that already has a block must not add a second).
- Be idempotent in effect: applying the same stack to already-upserted content yields a document whose block equals the freshly rendered block (re-running converges).

## Must not
- Must not throw for empty content, content without a block, or content with an existing block.
- Must not leave two begin or two end markers in the result.
