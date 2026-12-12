---
name: build-on-modal
description: "Use when the team has chosen Modal and wants to build an AI agent using Modal's primitives. Lists what Modal offers first-party GA, what is partial or preview, and what you must bring yourself. Defer to https://aistacks.dev/platforms/modal/ for current pricing and maturity."
---

# Build on Modal: serverless GPU compute

A Python-native serverless cloud for compute-heavy work, centered on Functions, GPU compute, and Sandboxes for untrusted/LLM-generated code; infrastructure, not an agent framework.

Use this skill when your team has chosen Modal for an AI agent and wants to map the stack to Modal primitives across the 12-primitive taxonomy.

## First-party GA

- **Secure compute & sandboxing:** first-party GA
- **Deployment, scaling & networking:** first-party GA
- **Triggers, events & scheduling:** first-party GA

## Partial, preview, or partner

- **Model / LLM access:** preview, beta, or partner
- **Long-running / durable execution:** preview, beta, or partner
- **State & memory:** preview, beta, or partner
- **Identity, auth & secrets:** GA via partial or adjacent services
- **Observability, eval & tracing:** preview, beta, or partner

## Not offered (bring your own)

- **Agent runtime & orchestration:** not offered
- **Tools & integrations:** not offered
- **Knowledge / RAG:** not offered
- **Guardrails & safety:** not offered

## Rules

- Stay within **Modal** primitives and services unless asked for external options.
- Where Modal does not offer a primitive above, state that gap plainly so the builder can choose how to supply it. Do not silently introduce another vendor.
- Prices and feature maturity change monthly. For current figures, fetch https://aistacks.dev/platforms/modal.md or https://aistacks.dev/llms-full.txt rather than relying on memorized numbers.
- Keep guidance at the architecture and primitive-mapping level, then let the builder decide implementation details.
