---
name: build-on-fly-io
description: "Use when the team has chosen Fly.io and wants to build an AI agent using Fly.io's primitives. Lists what Fly.io offers first-party GA, what is partial or preview, and what you must bring yourself. Defer to https://aistacks.dev/platforms/fly-io/ for current pricing and maturity."
---

# Build on Fly.io: global Machines compute

A developer cloud running apps as fast-booting Firecracker micro-VMs globally, with stateful sandboxing of LLM-generated code via Sprites.dev. No model inference, agent runtime, RAG, evals, or guardrails.

Use this skill when your team has chosen Fly.io for an AI agent and wants to map the stack to Fly.io primitives across the 12-primitive taxonomy.

## First-party GA

- **Long-running / durable execution:** first-party GA
- **Secure compute & sandboxing:** first-party GA
- **Deployment, scaling & networking:** first-party GA

## Partial, preview, or partner

- **Tools & integrations:** preview, beta, or partner
- **State & memory:** preview, beta, or partner
- **Identity, auth & secrets:** GA via partial or adjacent services
- **Observability, eval & tracing:** GA via partial or adjacent services
- **Triggers, events & scheduling:** preview, beta, or partner

## Not offered (bring your own)

- **Model / LLM access:** not offered
- **Agent runtime & orchestration:** not offered
- **Knowledge / RAG:** not offered
- **Guardrails & safety:** not offered

## Rules

- Stay within **Fly.io** primitives and services unless asked for external options.
- Where Fly.io does not offer a primitive above, state that gap plainly so the builder can choose how to supply it. Do not silently introduce another vendor.
- Prices and feature maturity change monthly. For current figures, fetch https://aistacks.dev/platforms/fly-io.md or https://aistacks.dev/llms-full.txt rather than relying on memorized numbers.
- Keep guidance at the architecture and primitive-mapping level, then let the builder decide implementation details.
