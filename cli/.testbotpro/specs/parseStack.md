# parseStack
> Parse the agent-stack from a full AGENTS.md document by reading the YAML header inside the owned block.

Signature: `parseStack(content: string): Stack | null`.

## Acceptance criteria
- Returns `null` when the document has no owned block (no begin/end markers).
- When a block is present, returns a `Stack` whose `primitives` match the `yaml aistacks-stack` header's primitives (provider, choice, maturity, source, why preserved).
- **Round-trips with renderBlock:** for any Stack `s`, `parseStack(renderBlock(s))` yields a Stack equal to `s` in version, archetype, strategy, primitives, and build.

## Must
- Read only the YAML header inside the block (ignore the prose lines and the "Build this" list when reconstructing the machine state).
- Default `version` to 1 when the header omits it.
- Tolerate other Markdown around the block (only the owned block is parsed).

## Must not
- Must not throw on a document with no block (returns null), or on a block whose YAML is malformed (returns null).
