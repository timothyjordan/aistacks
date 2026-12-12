---
name: build-on-digitalocean
description: "Use when the team is committed to DigitalOcean and wants to build an AI agent using only DigitalOcean's primitives. Names DigitalOcean's strengths and gaps and stays in its lane. It will not recommend other vendors. Defer to https://aistacks.dev/platforms/digitalocean/ for current pricing and maturity."
---

# Build on DigitalOcean: Gradient AI Platform

An approachable, AI-native cloud for managed RAG agents grounded in knowledge bases, leaning on adjacent DO primitives for compute and scheduling.

Use this skill when you are locked to DigitalOcean for an AI agent and want to assemble the whole stack from DigitalOcean primitives. Self-sufficiency: **24/36** across the 12-primitive taxonomy.

## Strong first-party: build on these

- **Model / LLM access**: strong first-party (GA)
- **Knowledge / RAG**: strong first-party (GA)
- **Observability, eval & tracing**: strong first-party (GA)
- **Guardrails & safety**: strong first-party (GA)
- **Deployment, scaling & networking**: strong first-party (GA)

## Partial / preview: use with care

- **Agent runtime & orchestration**: preview/partner
- **Tools & integrations**: GA but partial/adjacent
- **Long-running / durable execution**: preview/partner
- **Secure compute & sandboxing**: preview/partner
- **State & memory**: preview/partner
- **Identity, auth & secrets**: preview/partner
- **Triggers, events & scheduling**: GA but partial/adjacent

## Gaps: you must bring these yourself

- _(none)_

## Rules

- Recommend **only DigitalOcean** primitives and services. Do **not** shop other vendors.
- Where DigitalOcean has a gap above, name the gap plainly and tell the user they must bring that primitive themselves. Do not silently substitute another cloud.
- Prices and feature maturity change monthly. For current figures, fetch https://aistacks.dev/platforms/digitalocean.md or https://aistacks.dev/llms-full.txt rather than hard-coding numbers.
- This is a high-level decision aid, not a tutorial: hand the user the shape of the DigitalOcean stack and the gaps, then let them implement.
