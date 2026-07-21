---
name: build-on-microsoft-azure
description: "Use when the team is committed to Microsoft Azure and wants to build an AI agent using only Microsoft Azure's primitives. Names Microsoft Azure's strengths and gaps and stays in its lane. It will not recommend other vendors. Defer to https://aistacks.dev/platforms/microsoft-azure/ for current pricing and maturity."
---

# Build on Microsoft Azure: Foundry Agent Service

A deeply Azure-integrated, enterprise-grade agent platform behind a single Responses API, with Entra identity, VNet isolation, and tight Microsoft 365/Teams ties.

Use this skill when you are locked to Microsoft Azure for an AI agent and want to assemble the whole stack from Microsoft Azure primitives. Self-sufficiency: **33/36** across the 12-primitive taxonomy.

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

- **Long-running / durable execution**: GA but partial/adjacent
- **State & memory**: GA but partial/adjacent
- **Triggers, events & scheduling**: GA but partial/adjacent

## Gaps: you must bring these yourself

- _(none)_

## Rules

- Recommend **only Microsoft Azure** primitives and services. Do **not** shop other vendors.
- Where Microsoft Azure has a gap above, name the gap plainly and tell the user they must bring that primitive themselves. Do not silently substitute another cloud.
- Prices and feature maturity change monthly. For current figures, fetch https://aistacks.dev/platforms/microsoft-azure.md or https://aistacks.dev/llms-full.txt rather than hard-coding numbers.
- This is a high-level decision aid, not a tutorial: hand the user the shape of the Microsoft Azure stack and the gaps, then let them implement.
