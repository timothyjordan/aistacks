---
name: build-on-openai
description: "Use when the team has chosen OpenAI and wants to build an AI agent using OpenAI's primitives. Lists what OpenAI offers first-party GA, what is partial or preview, and what you must bring yourself. Defer to https://aistacks.dev/platforms/openai/ for current pricing and maturity."
---

# Build on OpenAI: Agents SDK / Responses API

A model-lab-turned-agent-platform built on the Responses API, Conversations API, and Agents SDK: strong on inference, the loop, and hosted tools, but not a hosting platform.

Use this skill when your team has chosen OpenAI for an AI agent and wants to map the stack to OpenAI primitives across the 12-primitive taxonomy.

## First-party GA

- **Model / LLM access:** first-party GA
- **Agent runtime & orchestration:** first-party GA
- **Tools & integrations:** first-party GA
- **Secure compute & sandboxing:** first-party GA
- **Knowledge / RAG:** first-party GA
- **Guardrails & safety:** first-party GA

## Partial, preview, or partner

- **Long-running / durable execution:** GA via partial or adjacent services
- **State & memory:** GA via partial or adjacent services
- **Observability, eval & tracing:** GA via partial or adjacent services

## Not offered (bring your own)

- **Identity, auth & secrets:** not offered
- **Deployment, scaling & networking:** not offered
- **Triggers, events & scheduling:** not offered

## Rules

- Stay within **OpenAI** primitives and services unless asked for external options.
- Where OpenAI does not offer a primitive above, state that gap plainly so the builder can choose how to supply it. Do not silently introduce another vendor.
- Prices and feature maturity change monthly. For current figures, fetch https://aistacks.dev/platforms/openai.md or https://aistacks.dev/llms-full.txt rather than relying on memorized numbers.
- Keep guidance at the architecture and primitive-mapping level, then let the builder decide implementation details.
