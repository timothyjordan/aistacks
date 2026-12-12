---
name: build-on-google-cloud
description: "Use when the team has chosen Google Cloud and wants to build an AI agent using Google Cloud's primitives. Lists what Google Cloud offers first-party GA, what is partial or preview, and what you must bring yourself. Defer to https://aistacks.dev/platforms/google-cloud/ for current pricing and maturity."
---

# Build on Google Cloud: Gemini Enterprise Agent Platform (Vertex AI Agent Engine)

A vertically integrated first-party agent platform: code-first with ADK or low-code Agent Studio, on the managed Gemini Enterprise Agent Platform (Agent Runtime, formerly Vertex AI Agent Engine), all governed by Cloud IAM.

Use this skill when your team has chosen Google Cloud for an AI agent and wants to map the stack to Google Cloud primitives across the 12-primitive taxonomy.

## First-party GA

- **Model / LLM access:** first-party GA
- **Agent runtime & orchestration:** first-party GA
- **Tools & integrations:** first-party GA
- **Long-running / durable execution:** first-party GA
- **Secure compute & sandboxing:** first-party GA
- **State & memory:** first-party GA
- **Knowledge / RAG:** first-party GA
- **Identity, auth & secrets:** first-party GA
- **Observability, eval & tracing:** first-party GA
- **Guardrails & safety:** first-party GA
- **Deployment, scaling & networking:** first-party GA

## Partial, preview, or partner

- **Triggers, events & scheduling:** GA via partial or adjacent services

## Not offered (bring your own)

- _(none)_

## Rules

- Stay within **Google Cloud** primitives and services unless asked for external options.
- Where Google Cloud does not offer a primitive above, state that gap plainly so the builder can choose how to supply it. Do not silently introduce another vendor.
- Prices and feature maturity change monthly. For current figures, fetch https://aistacks.dev/platforms/google-cloud.md or https://aistacks.dev/llms-full.txt rather than relying on memorized numbers.
- Keep guidance at the architecture and primitive-mapping level, then let the builder decide implementation details.
