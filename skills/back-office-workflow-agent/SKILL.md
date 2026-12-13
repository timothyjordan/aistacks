---
name: back-office-workflow-agent
description: "Use when building a long-running back-office or business-process agent (onboarding, claims, procurement) running hours to weeks with human approval gates. Explains the anchor primitive (Durable execution + identity), workload constraints, and illustrative single-vendor and multi-vendor stack patterns from the AI Stacks directory."
---

# Long-running back-office workflow agent (durable, human-in-the-loop)

**Anchor primitive:** Durable execution + identity.

## Illustrative stack patterns

These are example compositions from the directory, not exclusive endorsements. Other providers covering the same primitives can substitute for any slot.

- **Single-vendor example:** AWS (AgentCore Runtime + Step Functions + Memory + Identity) combines durable wait-for-callback workflows with per-agent workload identity in one cloud.
- **Multi-vendor example:** Temporal for deterministic durable execution, LangGraph or OpenAI Agents SDK for the loop, Composio or Workato for authenticated SaaS/ERP actions and event triggers, Pinecone or Mem0 for memory, host-cloud scoped identity, and Langfuse for audit traces.

- **No-code example:** For teams preferring a visual builder over a developer SDK, Workato covers enterprise connectors, triggers, no-code agents, approvals, and governance under quote-based enterprise pricing.

## Workload considerations

Durability and human-in-the-loop approvals drive the architecture. Durable workflow engines preserve progress across crashes, deploys, and multi-day waits, while scoped identity protects external systems of record.

## Rules

- Start from the anchor primitive and workload constraints above, and let the builder substitute any directory provider that offers the required primitives.
- Stay scoped to this archetype; do not invent capabilities outside the directory.
- For current pricing and maturity, fetch https://aistacks.dev/use-cases/back-office-workflow.md or https://aistacks.dev/llms-full.txt.
