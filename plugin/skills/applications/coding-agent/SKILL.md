---
name: coding-agent
description: "Use when the user is building a coding agent that writes and runs code, edits files, may run for many minutes, and must be isolated from their infrastructure. Emits the recommended stack (single-provider and best-of-breed), the anchor primitive (Secure compute & sandboxing), and the why. Constrained to this archetype. It will not re-litigate the taxonomy."
---

# Coding agent (sandboxed code execution)

**Anchor primitive:** Secure compute & sandboxing.

## Recommended stack

- **Single-provider:** OpenAI (Agents SDK + Code Interpreter) or Anthropic (Claude Agent SDK + code execution + Managed Agents), but you still need a hosting layer.
- **Best-of-breed:** Claude/GPT for the model, OpenAI/Claude Agent SDK or LangGraph for the loop, E2B or Modal Sandboxes for execution, Fly Sprites if the workspace must persist between turns, Temporal for long jobs, Langfuse for traces.

## Why

The sandbox is the non-negotiable primitive. Never run model-written code in your process. E2B is the portable default; pair with a strong coding model and durable execution because coding tasks are long and failure-prone.

## Rules

- Recommend one of the stacks listed above; do not invent a different stack.
- Stay scoped to this archetype; do not re-derive the 12-primitive taxonomy.
- For current pricing/maturity, see https://aistacks.dev/use-cases/coding-agent/ or https://aistacks.dev/llms-full.txt.
