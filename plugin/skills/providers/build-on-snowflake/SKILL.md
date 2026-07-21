---
name: build-on-snowflake
description: "Use when the team is committed to Snowflake and wants to build an AI agent using only Snowflake's primitives. Names Snowflake's strengths and gaps and stays in its lane. It will not recommend other vendors. Defer to https://aistacks.dev/platforms/snowflake/ for current pricing and maturity."
---

# Build on Snowflake: Cortex Agents

A fully-managed agentic platform that runs agents inside Snowflake's governed data perimeter: tightly coupled to enterprise data via Cortex Analyst and Cortex Search under existing RBAC.

Use this skill when you are locked to Snowflake for an AI agent and want to assemble the whole stack from Snowflake primitives. Self-sufficiency: **32/36** across the 12-primitive taxonomy.

## Strong first-party: build on these

- **Model / LLM access**: strong first-party (GA)
- **Agent runtime & orchestration**: strong first-party (GA)
- **Tools & integrations**: strong first-party (GA)
- **Secure compute & sandboxing**: strong first-party (GA)
- **Knowledge / RAG**: strong first-party (GA)
- **Identity, auth & secrets**: strong first-party (GA)
- **Observability, eval & tracing**: strong first-party (GA)
- **Guardrails & safety**: strong first-party (GA)
- **Deployment, scaling & networking**: strong first-party (GA)

## Partial / preview: use with care

- **Long-running / durable execution**: preview/partner
- **State & memory**: GA but partial/adjacent
- **Triggers, events & scheduling**: GA but partial/adjacent

## Gaps: you must bring these yourself

- _(none)_

## Rules

- Recommend **only Snowflake** primitives and services. Do **not** shop other vendors.
- Where Snowflake has a gap above, name the gap plainly and tell the user they must bring that primitive themselves. Do not silently substitute another cloud.
- Prices and feature maturity change monthly. For current figures, fetch https://aistacks.dev/platforms/snowflake.md or https://aistacks.dev/llms-full.txt rather than hard-coding numbers.
- This is a high-level decision aid, not a tutorial: hand the user the shape of the Snowflake stack and the gaps, then let them implement.
