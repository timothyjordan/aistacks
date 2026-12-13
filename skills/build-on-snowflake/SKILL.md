---
name: build-on-snowflake
description: "Use when the team has chosen Snowflake and wants to build an AI agent using Snowflake's primitives. Lists what Snowflake offers first-party GA, what is partial or preview, and what you must bring yourself. Defer to https://aistacks.dev/platforms/snowflake/ for current pricing and maturity."
---

# Build on Snowflake: Cortex Agents

A fully-managed agentic platform that runs agents inside Snowflake's governed data perimeter: tightly coupled to enterprise data via Cortex Analyst and Cortex Search under existing RBAC.

Use this skill when your team has chosen Snowflake for an AI agent and wants to map the stack to Snowflake primitives across the 12-primitive taxonomy.

## First-party GA

- **Model / LLM access:** first-party GA
- **Agent runtime & orchestration:** first-party GA
- **Tools & integrations:** first-party GA
- **Secure compute & sandboxing:** first-party GA
- **Knowledge / RAG:** first-party GA
- **Identity, auth & secrets:** first-party GA
- **Observability, eval & tracing:** first-party GA
- **Guardrails & safety:** first-party GA
- **Deployment, scaling & networking:** first-party GA

## Partial, preview, or partner

- **Long-running / durable execution:** preview, beta, or partner
- **State & memory:** GA via partial or adjacent services
- **Triggers, events & scheduling:** GA via partial or adjacent services

## Not offered (bring your own)

- _(none)_

## Rules

- Stay within **Snowflake** primitives and services unless asked for external options.
- Where Snowflake does not offer a primitive above, state that gap plainly so the builder can choose how to supply it. Do not silently introduce another vendor.
- Prices and feature maturity change monthly. For current figures, fetch https://aistacks.dev/platforms/snowflake.md or https://aistacks.dev/llms-full.txt rather than relying on memorized numbers.
- Keep guidance at the architecture and primitive-mapping level, then let the builder decide implementation details.
