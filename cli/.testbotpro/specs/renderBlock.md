# renderBlock
> Render the agent-stack owned block (markers included) deterministically from a Stack.

Signature: `renderBlock(stack: Stack): string`. `Stack` has `{ version, archetype?, strategy?,
primitives: Record<key, {provider, choice?, maturity?, source?, why?}>, build?: string[] }`. The 12
primitive keys, in canonical order, are: model, runtime, tools, durable, sandbox, memory, rag,
identity, observability, guardrails, deploy, triggers.

## Acceptance criteria
- The output starts with the begin marker (`<!-- aistacks:stack:begin` …) and ends with the end marker (`<!-- aistacks:stack:end -->`).
- It contains a fenced code block tagged `yaml aistacks-stack` holding the machine-readable header.
- It contains one prose line per primitive present in `stack.primitives`, and a "Build this" section when `stack.build` is non-empty.

## Must
- Be deterministic: the same `Stack` always renders to the identical string (stable key order, no timestamps or randomness).
- Order primitives by the canonical taxonomy order above, regardless of the input object's key order.
- Represent a primitive whose `provider` is `"none"` as "not used" rather than as a normal pick.
- Only include primitives that are present in `stack.primitives` (a partial stack renders only those).

## Must not
- Must not emit a "Build this" section when `build` is empty or absent.
- Must not throw for a stack with an empty `primitives` map.
