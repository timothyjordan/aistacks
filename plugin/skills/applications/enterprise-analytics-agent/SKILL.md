---
name: enterprise-analytics-agent
description: "Use when building an enterprise analytics agent answering over sensitive structured and unstructured warehouse data under existing access controls and audit trails. Explains the anchor primitive (Governed identity), workload constraints, and illustrative single-vendor and multi-vendor stack patterns from the AI Stacks directory."
---

# Enterprise data agent (governed warehouse data)

**Anchor primitive:** Governed identity.

## Illustrative stack patterns

These are example compositions from the directory, not exclusive endorsements. Other providers covering the same primitives can substitute for any slot.

- **Single-vendor example:** Databricks Mosaic AI (for lakehouse data in Unity Catalog) or Snowflake Cortex Agents (for data in Snowflake) execute inside the data perimeter with On-Behalf-Of or RBAC identity.
- **Multi-vendor example:** Crossing vendor boundaries requires re-implementing row and column governance outside the warehouse; teams augmenting an in-perimeter platform commonly add Langfuse or MLflow for evals and Cohere Rerank when retrieval quality needs extra tuning.

## Workload considerations

For regulated warehouse data, executing tools with the requesting user's exact permissions (On-Behalf-Of or RBAC) inside one lineage and audit boundary is the central constraint.

## Rules

- Start from the anchor primitive and workload constraints above, and let the builder substitute any directory provider that offers the required primitives.
- Stay scoped to this archetype; do not invent capabilities outside the directory.
- For current pricing and maturity, fetch https://aistacks.dev/use-cases/enterprise-data-agent.md or https://aistacks.dev/llms-full.txt.
