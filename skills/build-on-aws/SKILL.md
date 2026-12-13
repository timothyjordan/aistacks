---
name: build-on-aws
description: "Use when the team has chosen AWS and wants to build an AI agent using AWS's primitives. Lists what AWS offers first-party GA, what is partial or preview, and what you must bring yourself. Defer to https://aistacks.dev/platforms/aws/ for current pricing and maturity."
---

# Build on AWS: Bedrock AgentCore

A modular hyperscaler offering: a set of independently-usable, framework-agnostic services that work with any framework and any model, in or outside Bedrock.

Use this skill when your team has chosen AWS for an AI agent and wants to map the stack to AWS primitives across the 12-primitive taxonomy.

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

- Stay within **AWS** primitives and services unless asked for external options.
- Where AWS does not offer a primitive above, state that gap plainly so the builder can choose how to supply it. Do not silently introduce another vendor.
- Prices and feature maturity change monthly. For current figures, fetch https://aistacks.dev/platforms/aws.md or https://aistacks.dev/llms-full.txt rather than relying on memorized numbers.
- Keep guidance at the architecture and primitive-mapping level, then let the builder decide implementation details.
