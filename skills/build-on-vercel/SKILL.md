---
name: build-on-vercel
description: "Use when the team has chosen Vercel and wants to build an AI agent using Vercel's primitives. Lists what Vercel offers first-party GA, what is partial or preview, and what you must bring yourself. Defer to https://aistacks.dev/platforms/vercel/ for current pricing and maturity."
---

# Build on Vercel: AI SDK / AI Gateway / Fluid compute

A frontend-and-serverless cloud that built a genuine agent stack on its compute layer: AI SDK, AI Gateway, Fluid compute, Sandbox, and durable Workflows.

Use this skill when your team has chosen Vercel for an AI agent and wants to map the stack to Vercel primitives across the 12-primitive taxonomy.

## First-party GA

- **Model / LLM access:** first-party GA
- **Agent runtime & orchestration:** first-party GA
- **Tools & integrations:** first-party GA
- **Long-running / durable execution:** first-party GA
- **Secure compute & sandboxing:** first-party GA
- **Deployment, scaling & networking:** first-party GA
- **Triggers, events & scheduling:** first-party GA

## Partial, preview, or partner

- **State & memory:** GA via partial or adjacent services
- **Knowledge / RAG:** preview, beta, or partner
- **Identity, auth & secrets:** GA via partial or adjacent services
- **Observability, eval & tracing:** GA via partial or adjacent services
- **Guardrails & safety:** preview, beta, or partner

## Not offered (bring your own)

- _(none)_

## Rules

- Stay within **Vercel** primitives and services unless asked for external options.
- Where Vercel does not offer a primitive above, state that gap plainly so the builder can choose how to supply it. Do not silently introduce another vendor.
- Prices and feature maturity change monthly. For current figures, fetch https://aistacks.dev/platforms/vercel.md or https://aistacks.dev/llms-full.txt rather than relying on memorized numbers.
- Keep guidance at the architecture and primitive-mapping level, then let the builder decide implementation details.
