---
name: coding-agent
description: "Use when building a coding agent that writes and runs code in an isolated sandbox over multi-minute runs. Explains the anchor primitive (Secure compute & sandboxing), workload constraints, and illustrative single-vendor and multi-vendor stack patterns from the AI Stacks directory."
---

# Coding agent (sandboxed code execution)

**Anchor primitive:** Secure compute & sandboxing.

## Illustrative stack patterns

These are example compositions from the directory, not exclusive endorsements. Other providers covering the same primitives can substitute for any slot.

- **Single-vendor example:** Anthropic (Claude Agent SDK + code execution + Managed Agents) or OpenAI (Agents SDK + Code Interpreter), paired with an external hosting layer for your agent process.
- **Multi-vendor example:** Anthropic or OpenAI for the model, Claude Agent SDK, OpenAI Agents SDK, or LangGraph for the loop, E2B or Modal Sandboxes for isolated execution (or Fly.io Sprites when workspace state must persist between turns), Temporal for long runs, and Langfuse for traces.

## Workload considerations

An isolated sandbox is non-negotiable whenever a model writes and executes code; never run model-generated code in your host process. Pair the sandbox with durable execution when coding tasks span many minutes or require retries.

## Rules

- Start from the anchor primitive and workload constraints above, and let the builder substitute any directory provider that offers the required primitives.
- Stay scoped to this archetype; do not invent capabilities outside the directory.
- For current pricing and maturity, fetch https://aistacks.dev/use-cases/coding-agent.md or https://aistacks.dev/llms-full.txt.
