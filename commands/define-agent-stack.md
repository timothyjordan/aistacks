---
description: Guided composer that chooses a provider for each of the 12 agent primitives and writes them to an editable AGENTS.md.
---

Run the **define-agent-stack** composer: a short, guided conversation that helps me choose a
provider/approach for each of the 12 AI Stacks primitives and writes the result to an editable,
owned block in this project's `AGENTS.md` via `aistacks stack apply`.

Follow the `define-agent-stack` skill: seed from a use-case archetype if one fits, pick a strategy
(single-provider vs best-of-breed), walk the 12 primitives recommending from the AI Stacks directory
and confirming each choice with me, pull current pricing/maturity from the live directory rather than
guessing, then apply the stack with `aistacks stack apply` (never hand-edit `AGENTS.md`). Define only,
don't scaffold code.

$ARGUMENTS
