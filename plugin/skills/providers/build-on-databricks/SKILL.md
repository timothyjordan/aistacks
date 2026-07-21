---
name: build-on-databricks
description: "Use when the team is committed to Databricks and wants to build an AI agent using only Databricks's primitives. Names Databricks's strengths and gaps and stays in its lane. It will not recommend other vendors. Defer to https://aistacks.dev/platforms/databricks/ for current pricing and maturity."
---

# Build on Databricks: Mosaic AI Agent Framework

A data-centric platform for governed enterprise agents on the lakehouse, where the agent and everything it touches live inside one Unity-Catalog identity/lineage/audit boundary.

Use this skill when you are locked to Databricks for an AI agent and want to assemble the whole stack from Databricks primitives. Self-sufficiency: **28/36** across the 12-primitive taxonomy.

## Strong first-party: build on these

- **Model / LLM access**: strong first-party (GA)
- **Agent runtime & orchestration**: strong first-party (GA)
- **Tools & integrations**: strong first-party (GA)
- **Knowledge / RAG**: strong first-party (GA)
- **Identity, auth & secrets**: strong first-party (GA)
- **Observability, eval & tracing**: strong first-party (GA)
- **Deployment, scaling & networking**: strong first-party (GA)
- **Triggers, events & scheduling**: strong first-party (GA)

## Partial / preview: use with care

- **Long-running / durable execution**: preview/partner
- **Secure compute & sandboxing**: preview/partner
- **State & memory**: preview/partner
- **Guardrails & safety**: preview/partner

## Gaps: you must bring these yourself

- _(none)_

## Rules

- Recommend **only Databricks** primitives and services. Do **not** shop other vendors.
- Where Databricks has a gap above, name the gap plainly and tell the user they must bring that primitive themselves. Do not silently substitute another cloud.
- Prices and feature maturity change monthly. For current figures, fetch https://aistacks.dev/platforms/databricks.md or https://aistacks.dev/llms-full.txt rather than hard-coding numbers.
- This is a high-level decision aid, not a tutorial: hand the user the shape of the Databricks stack and the gaps, then let them implement.
