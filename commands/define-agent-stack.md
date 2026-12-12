---
description: Guided composer to choose a provider for each of the 12 agent primitives and write them to an editable AGENTS.md block.
---

Run the **define-agent-stack** composer: a short, guided conversation that helps me choose a
provider or approach for each of the 12 AI Stacks primitives and writes my choices to an editable,
owned block in this project's `AGENTS.md` via `aistacks stack apply` (or `npx aistacks stack apply`).

Follow the `define-agent-stack` skill: optionally seed from a use-case archetype, ask whether I want
a single-provider or multi-vendor approach, walk the 12 primitives presenting options, maturity
states, and trade-offs neutrally from the AI Stacks directory, pull current pricing and maturity
from the live directory rather than guessing, and apply the stack with `aistacks stack apply` (never
hand-edit `AGENTS.md`). Define only; do not scaffold code.

$ARGUMENTS
