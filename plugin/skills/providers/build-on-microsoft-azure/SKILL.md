---
name: build-on-microsoft-azure
description: "Use when the team has chosen Microsoft Azure and wants to build an AI agent using Microsoft Azure's primitives. Lists what Microsoft Azure offers first-party GA, what is partial or preview, and what you must bring yourself. Defer to https://aistacks.dev/platforms/microsoft-azure/ for current pricing and maturity."
---

# Build on Microsoft Azure: Foundry Agent Service

An Azure-integrated agent platform behind a single Responses API, with Entra identity, VNet isolation, and tight Microsoft 365/Teams ties.

Use this skill when your team has chosen Microsoft Azure for an AI agent and wants to map the stack to Microsoft Azure primitives across the 12-primitive taxonomy.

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

- **Long-running / durable execution:** GA via partial or adjacent services
- **State & memory:** GA via partial or adjacent services
- **Triggers, events & scheduling:** GA via partial or adjacent services

## Not offered (bring your own)

- _(none)_

## Rules

- Stay within **Microsoft Azure** primitives and services unless asked for external options.
- Where Microsoft Azure does not offer a primitive above, state that gap plainly so the builder can choose how to supply it. Do not silently introduce another vendor.
- Prices and feature maturity change monthly. For current figures, fetch https://aistacks.dev/platforms/microsoft-azure.md or https://aistacks.dev/llms-full.txt rather than relying on memorized numbers.
- Keep guidance at the architecture and primitive-mapping level, then let the builder decide implementation details.
