---
name: build-on-hugging-face
description: "Use when the team has chosen Hugging Face and wants to build an AI agent using Hugging Face's primitives. Lists what Hugging Face offers first-party GA, what is partial or preview, and what you must bring yourself. Defer to https://aistacks.dev/platforms/hugging-face/ for current pricing and maturity."
---

# Build on Hugging Face: models / Inference / Spaces

An end-to-end ML platform around the Hub with serverless Inference Providers, dedicated Endpoints, Spaces, and the open-source smolagents runtime; durable execution, identity, memory/RAG, and guardrails are left to you.

Use this skill when your team has chosen Hugging Face for an AI agent and wants to map the stack to Hugging Face primitives across the 12-primitive taxonomy.

## First-party GA

- **Model / LLM access:** first-party GA
- **Agent runtime & orchestration:** first-party GA
- **Tools & integrations:** first-party GA
- **Secure compute & sandboxing:** first-party GA
- **Deployment, scaling & networking:** first-party GA

## Partial, preview, or partner

- **State & memory:** preview, beta, or partner
- **Knowledge / RAG:** preview, beta, or partner
- **Identity, auth & secrets:** GA via partial or adjacent services
- **Observability, eval & tracing:** GA via partial or adjacent services
- **Triggers, events & scheduling:** GA via partial or adjacent services

## Not offered (bring your own)

- **Long-running / durable execution:** not offered
- **Guardrails & safety:** not offered

## Rules

- Stay within **Hugging Face** primitives and services unless asked for external options.
- Where Hugging Face does not offer a primitive above, state that gap plainly so the builder can choose how to supply it. Do not silently introduce another vendor.
- Prices and feature maturity change monthly. For current figures, fetch https://aistacks.dev/platforms/hugging-face.md or https://aistacks.dev/llms-full.txt rather than relying on memorized numbers.
- Keep guidance at the architecture and primitive-mapping level, then let the builder decide implementation details.
