---
name: build-on-anthropic
description: "Use when the team has chosen Anthropic and wants to build an AI agent using Anthropic's primitives. Lists what Anthropic offers first-party GA, what is partial or preview, and what you must bring yourself. Defer to https://aistacks.dev/platforms/anthropic/ for current pricing and maturity."
---

# Build on Anthropic: Claude Agent SDK / MCP

Claude frontier models plus a three-tier agent surface (Messages API, Agent SDK, beta Managed Agents), centered on the model-and-tools core with first-class MCP.

Use this skill when your team has chosen Anthropic for an AI agent and wants to map the stack to Anthropic primitives across the 12-primitive taxonomy.

## First-party GA

- **Model / LLM access:** first-party GA
- **Agent runtime & orchestration:** first-party GA
- **Tools & integrations:** first-party GA

## Partial, preview, or partner

- **Long-running / durable execution:** preview, beta, or partner
- **Secure compute & sandboxing:** GA via partial or adjacent services
- **State & memory:** preview, beta, or partner
- **Knowledge / RAG:** preview, beta, or partner
- **Identity, auth & secrets:** preview, beta, or partner
- **Observability, eval & tracing:** preview, beta, or partner
- **Guardrails & safety:** GA via partial or adjacent services
- **Deployment, scaling & networking:** preview, beta, or partner
- **Triggers, events & scheduling:** preview, beta, or partner

## Not offered (bring your own)

- _(none)_

## Rules

- Stay within **Anthropic** primitives and services unless asked for external options.
- Where Anthropic does not offer a primitive above, state that gap plainly so the builder can choose how to supply it. Do not silently introduce another vendor.
- Prices and feature maturity change monthly. For current figures, fetch https://aistacks.dev/platforms/anthropic.md or https://aistacks.dev/llms-full.txt rather than relying on memorized numbers.
- Keep guidance at the architecture and primitive-mapping level, then let the builder decide implementation details.
