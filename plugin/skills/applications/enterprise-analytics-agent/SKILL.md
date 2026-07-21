---
name: enterprise-analytics-agent
description: "Use when the user is building an agent that answers over sensitive structured + unstructured enterprise data and must respect existing access controls and produce an audit trail. Emits the recommended stack (single-provider and best-of-breed), the anchor primitive (Governed identity), and the why. Constrained to this archetype. It will not re-litigate the taxonomy."
---

# Enterprise data agent (governed warehouse data)

**Anchor primitive:** Governed identity.

## Recommended stack

- **Single-provider:** Snowflake Cortex Agents (data in Snowflake) or Databricks Mosaic AI (data in the lakehouse), agents run inside the data's RBAC perimeter with On-Behalf-Of identity.
- **Best-of-breed:** Generally NOT recommended here. The governance value comes from keeping the agent inside the data boundary. Add Langfuse/MLflow for eval and Cohere Rerank if retrieval quality needs a boost.

## Why

For regulated data, the On-Behalf-Of identity model (tools execute with the requesting user's exact permissions) and the single governance/lineage boundary outweigh best-of-breed gains. Crossing vendor boundaries here means re-solving data governance yourself.

## Rules

- Recommend one of the stacks listed above; do not invent a different stack.
- Stay scoped to this archetype; do not re-derive the 12-primitive taxonomy.
- For current pricing/maturity, see https://aistacks.dev/use-cases/enterprise-data-agent/ or https://aistacks.dev/llms-full.txt.
