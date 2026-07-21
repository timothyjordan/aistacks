---
name: build-on-vercel
description: "Use when the team is committed to Vercel and wants to build an AI agent using only Vercel's primitives. Names Vercel's strengths and gaps and stays in its lane. It will not recommend other vendors. Defer to https://aistacks.dev/platforms/vercel/ for current pricing and maturity."
---

# Build on Vercel: AI SDK / AI Gateway / Fluid compute

A frontend-and-serverless cloud that built a genuine agent stack on its compute layer: AI SDK, AI Gateway, Fluid compute, Sandbox, and durable Workflows.

Use this skill when you are locked to Vercel for an AI agent and want to assemble the whole stack from Vercel primitives. Self-sufficiency: **29/36** across the 12-primitive taxonomy.

## Strong first-party: build on these

- **Model / LLM access**: strong first-party (GA)
- **Agent runtime & orchestration**: strong first-party (GA)
- **Tools & integrations**: strong first-party (GA)
- **Long-running / durable execution**: strong first-party (GA)
- **Secure compute & sandboxing**: strong first-party (GA)
- **Deployment, scaling & networking**: strong first-party (GA)
- **Triggers, events & scheduling**: strong first-party (GA)

## Partial / preview: use with care

- **State & memory**: GA but partial/adjacent
- **Knowledge / RAG**: preview/partner
- **Identity, auth & secrets**: GA but partial/adjacent
- **Observability, eval & tracing**: GA but partial/adjacent
- **Guardrails & safety**: preview/partner

## Gaps: you must bring these yourself

- _(none)_

## Rules

- Recommend **only Vercel** primitives and services. Do **not** shop other vendors.
- Where Vercel has a gap above, name the gap plainly and tell the user they must bring that primitive themselves. Do not silently substitute another cloud.
- Prices and feature maturity change monthly. For current figures, fetch https://aistacks.dev/platforms/vercel.md or https://aistacks.dev/llms-full.txt rather than hard-coding numbers.
- This is a high-level decision aid, not a tutorial: hand the user the shape of the Vercel stack and the gaps, then let them implement.
