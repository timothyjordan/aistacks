# findBlock
> Locate the agent-stack owned block span within a document.

Signature: `findBlock(content: string): { start: number; end: number } | null`. The block begins at a
marker starting with `<!-- aistacks:stack:begin` and ends with `<!-- aistacks:stack:end -->`.

## Acceptance criteria
- Returns `null` when either marker is absent.
- When both markers are present, returns `start` = index of the begin marker and `end` = index just past the end of the end marker, such that `content.slice(start, end)` is the whole block including both markers.

## Must
- `end` must be greater than `start`.
- The returned slice must start with the begin-marker prefix and end with the end marker.

## Must not
- Must not throw on empty content or content missing one marker (returns null).
- Must not return a span when only one of the two markers is present.
