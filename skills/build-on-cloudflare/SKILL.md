---
name: build-on-cloudflare
description: "Use when the team has chosen Cloudflare and wants to build an AI agent using Cloudflare's primitives. Lists what Cloudflare offers first-party GA, what is partial or preview, and what you must bring yourself. Defer to https://aistacks.dev/platforms/cloudflare/ for current pricing and maturity."
---

# Build on Cloudflare: Workers AI / Agents SDK

An edge-native agent platform where each agent is a Durable Object with its own SQLite state, scheduling, and hibernation: millions of agents that cost nothing when idle.

Use this skill when your team has chosen Cloudflare for an AI agent and wants to map the stack to Cloudflare primitives across the 12-primitive taxonomy.

## First-party GA

- **Model / LLM access:** first-party GA
- **Agent runtime & orchestration:** first-party GA
- **Tools & integrations:** first-party GA
- **Long-running / durable execution:** first-party GA
- **Secure compute & sandboxing:** first-party GA
- **State & memory:** first-party GA
- **Knowledge / RAG:** first-party GA
- **Guardrails & safety:** first-party GA
- **Deployment, scaling & networking:** first-party GA
- **Triggers, events & scheduling:** first-party GA

## Partial, preview, or partner

- **Identity, auth & secrets:** GA via partial or adjacent services
- **Observability, eval & tracing:** GA via partial or adjacent services

## Not offered (bring your own)

- _(none)_

## Rules

- Stay within **Cloudflare** primitives and services unless asked for external options.
- Where Cloudflare does not offer a primitive above, state that gap plainly so the builder can choose how to supply it. Do not silently introduce another vendor.
- Prices and feature maturity change monthly. For current figures, fetch https://aistacks.dev/platforms/cloudflare.md or https://aistacks.dev/llms-full.txt rather than relying on memorized numbers.
- Keep guidance at the architecture and primitive-mapping level, then let the builder decide implementation details.
