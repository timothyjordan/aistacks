---
name: build-on-databricks
description: "Use when the team has chosen Databricks and wants to build an AI agent using Databricks's primitives. Lists what Databricks offers first-party GA, what is partial or preview, and what you must bring yourself. Defer to https://aistacks.dev/platforms/databricks/ for current pricing and maturity."
---

# Build on Databricks: Mosaic AI Agent Framework

A data-centric platform for governed enterprise agents on the lakehouse, where the agent and everything it touches live inside one Unity-Catalog identity/lineage/audit boundary.

Use this skill when your team has chosen Databricks for an AI agent and wants to map the stack to Databricks primitives across the 12-primitive taxonomy.

## First-party GA

- **Model / LLM access:** first-party GA
- **Agent runtime & orchestration:** first-party GA
- **Tools & integrations:** first-party GA
- **Knowledge / RAG:** first-party GA
- **Identity, auth & secrets:** first-party GA
- **Observability, eval & tracing:** first-party GA
- **Deployment, scaling & networking:** first-party GA
- **Triggers, events & scheduling:** first-party GA

## Partial, preview, or partner

- **Long-running / durable execution:** preview, beta, or partner
- **Secure compute & sandboxing:** preview, beta, or partner
- **State & memory:** preview, beta, or partner
- **Guardrails & safety:** preview, beta, or partner

## Not offered (bring your own)

- _(none)_

## Rules

- Stay within **Databricks** primitives and services unless asked for external options.
- Where Databricks does not offer a primitive above, state that gap plainly so the builder can choose how to supply it. Do not silently introduce another vendor.
- Prices and feature maturity change monthly. For current figures, fetch https://aistacks.dev/platforms/databricks.md or https://aistacks.dev/llms-full.txt rather than relying on memorized numbers.
- Keep guidance at the architecture and primitive-mapping level, then let the builder decide implementation details.
