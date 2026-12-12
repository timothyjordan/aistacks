---
name: build-on-render
description: "Use when the team is committed to Render and wants to build an AI agent using only Render's primitives. Names Render's strengths and gaps and stays in its lane. It will not recommend other vendors. Defer to https://aistacks.dev/platforms/render/ for current pricing and maturity."
---

# Build on Render: PaaS

A general-purpose PaaS to run agents, not an AI-native platform; no LLM inference, RAG, or guardrails, but solid deploy, scaling, and networking plus GA durable Render Workflows, public-beta Render Sandboxes, and cron/webhook triggers.

Use this skill when you are locked to Render for an AI agent and want to assemble the whole stack from Render primitives. Self-sufficiency: **17/36** across the 12-primitive taxonomy.

## Strong first-party: build on these

- **Long-running / durable execution**: strong first-party (GA)
- **Deployment, scaling & networking**: strong first-party (GA)
- **Triggers, events & scheduling**: strong first-party (GA)

## Partial / preview: use with care

- **Agent runtime & orchestration**: GA but partial/adjacent
- **Secure compute & sandboxing**: preview/partner
- **State & memory**: GA but partial/adjacent
- **Identity, auth & secrets**: preview/partner
- **Observability, eval & tracing**: GA but partial/adjacent

## Gaps: you must bring these yourself

- **Model / LLM access**: not offered
- **Tools & integrations**: not offered
- **Knowledge / RAG**: not offered
- **Guardrails & safety**: not offered

## Rules

- Recommend **only Render** primitives and services. Do **not** shop other vendors.
- Where Render has a gap above, name the gap plainly and tell the user they must bring that primitive themselves. Do not silently substitute another cloud.
- Prices and feature maturity change monthly. For current figures, fetch https://aistacks.dev/platforms/render.md or https://aistacks.dev/llms-full.txt rather than hard-coding numbers.
- This is a high-level decision aid, not a tutorial: hand the user the shape of the Render stack and the gaps, then let them implement.
