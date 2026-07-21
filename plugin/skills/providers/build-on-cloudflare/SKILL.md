---
name: build-on-cloudflare
description: "Use when the team is committed to Cloudflare and wants to build an AI agent using only Cloudflare's primitives. Names Cloudflare's strengths and gaps and stays in its lane. It will not recommend other vendors. Defer to https://aistacks.dev/platforms/cloudflare/ for current pricing and maturity."
---

# Build on Cloudflare: Workers AI / Agents SDK

An edge-native agent platform where each agent is a Durable Object with its own SQLite state, scheduling, and hibernation: millions of agents that cost nothing when idle.

Use this skill when you are locked to Cloudflare for an AI agent and want to assemble the whole stack from Cloudflare primitives. Self-sufficiency: **34/36** across the 12-primitive taxonomy.

## Strong first-party: build on these

- **Model / LLM access**: strong first-party (GA)
- **Agent runtime & orchestration**: strong first-party (GA)
- **Tools & integrations**: strong first-party (GA)
- **Long-running / durable execution**: strong first-party (GA)
- **Secure compute & sandboxing**: strong first-party (GA)
- **State & memory**: strong first-party (GA)
- **Knowledge / RAG**: strong first-party (GA)
- **Guardrails & safety**: strong first-party (GA)
- **Deployment, scaling & networking**: strong first-party (GA)
- **Triggers, events & scheduling**: strong first-party (GA)

## Partial / preview: use with care

- **Identity, auth & secrets**: GA but partial/adjacent
- **Observability, eval & tracing**: GA but partial/adjacent

## Gaps: you must bring these yourself

- _(none)_

## Rules

- Recommend **only Cloudflare** primitives and services. Do **not** shop other vendors.
- Where Cloudflare has a gap above, name the gap plainly and tell the user they must bring that primitive themselves. Do not silently substitute another cloud.
- Prices and feature maturity change monthly. For current figures, fetch https://aistacks.dev/platforms/cloudflare.md or https://aistacks.dev/llms-full.txt rather than hard-coding numbers.
- This is a high-level decision aid, not a tutorial: hand the user the shape of the Cloudflare stack and the gaps, then let them implement.
