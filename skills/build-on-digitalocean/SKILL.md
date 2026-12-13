---
name: build-on-digitalocean
description: "Use when the team has chosen DigitalOcean and wants to build an AI agent using DigitalOcean's primitives. Lists what DigitalOcean offers first-party GA, what is partial or preview, and what you must bring yourself. Defer to https://aistacks.dev/platforms/digitalocean/ for current pricing and maturity."
---

# Build on DigitalOcean: Gradient AI Platform

An approachable, AI-native cloud for managed RAG agents grounded in knowledge bases, leaning on adjacent DO primitives for compute and scheduling.

Use this skill when your team has chosen DigitalOcean for an AI agent and wants to map the stack to DigitalOcean primitives across the 12-primitive taxonomy.

## First-party GA

- **Model / LLM access:** first-party GA
- **Knowledge / RAG:** first-party GA
- **Observability, eval & tracing:** first-party GA
- **Guardrails & safety:** first-party GA
- **Deployment, scaling & networking:** first-party GA

## Partial, preview, or partner

- **Agent runtime & orchestration:** preview, beta, or partner
- **Tools & integrations:** GA via partial or adjacent services
- **Long-running / durable execution:** preview, beta, or partner
- **Secure compute & sandboxing:** preview, beta, or partner
- **State & memory:** preview, beta, or partner
- **Identity, auth & secrets:** preview, beta, or partner
- **Triggers, events & scheduling:** GA via partial or adjacent services

## Not offered (bring your own)

- _(none)_

## Rules

- Stay within **DigitalOcean** primitives and services unless asked for external options.
- Where DigitalOcean does not offer a primitive above, state that gap plainly so the builder can choose how to supply it. Do not silently introduce another vendor.
- Prices and feature maturity change monthly. For current figures, fetch https://aistacks.dev/platforms/digitalocean.md or https://aistacks.dev/llms-full.txt rather than relying on memorized numbers.
- Keep guidance at the architecture and primitive-mapping level, then let the builder decide implementation details.
