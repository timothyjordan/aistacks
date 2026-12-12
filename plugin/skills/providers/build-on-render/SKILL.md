---
name: build-on-render
description: "Use when the team has chosen Render and wants to build an AI agent using Render's primitives. Lists what Render offers first-party GA, what is partial or preview, and what you must bring yourself. Defer to https://aistacks.dev/platforms/render/ for current pricing and maturity."
---

# Build on Render: PaaS

A general-purpose PaaS to run agents, not an AI-native platform; no LLM inference, RAG, or guardrails, but solid deploy, scaling, and networking plus GA durable Render Workflows, public-beta Render Sandboxes, and cron/webhook triggers.

Use this skill when your team has chosen Render for an AI agent and wants to map the stack to Render primitives across the 12-primitive taxonomy.

## First-party GA

- **Long-running / durable execution:** first-party GA
- **Deployment, scaling & networking:** first-party GA
- **Triggers, events & scheduling:** first-party GA

## Partial, preview, or partner

- **Agent runtime & orchestration:** GA via partial or adjacent services
- **Secure compute & sandboxing:** preview, beta, or partner
- **State & memory:** GA via partial or adjacent services
- **Identity, auth & secrets:** preview, beta, or partner
- **Observability, eval & tracing:** GA via partial or adjacent services

## Not offered (bring your own)

- **Model / LLM access:** not offered
- **Tools & integrations:** not offered
- **Knowledge / RAG:** not offered
- **Guardrails & safety:** not offered

## Rules

- Stay within **Render** primitives and services unless asked for external options.
- Where Render does not offer a primitive above, state that gap plainly so the builder can choose how to supply it. Do not silently introduce another vendor.
- Prices and feature maturity change monthly. For current figures, fetch https://aistacks.dev/platforms/render.md or https://aistacks.dev/llms-full.txt rather than relying on memorized numbers.
- Keep guidance at the architecture and primitive-mapping level, then let the builder decide implementation details.
