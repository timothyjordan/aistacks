---
name: build-on-aws
description: "Use when the team is committed to AWS and wants to build an AI agent using only AWS's primitives. Names AWS's strengths and gaps and stays in its lane. It will not recommend other vendors. Defer to https://aistacks.dev/platforms/aws/ for current pricing and maturity."
---

# Build on AWS: Bedrock AgentCore

The most modular hyperscaler offering: a set of independently-usable, framework-agnostic services that work with any framework and any model, in or outside Bedrock.

Use this skill when you are locked to AWS for an AI agent and want to assemble the whole stack from AWS primitives. Self-sufficiency: **35/36** across the 12-primitive taxonomy.

## Strong first-party: build on these

- **Model / LLM access**: strong first-party (GA)
- **Agent runtime & orchestration**: strong first-party (GA)
- **Tools & integrations**: strong first-party (GA)
- **Long-running / durable execution**: strong first-party (GA)
- **Secure compute & sandboxing**: strong first-party (GA)
- **State & memory**: strong first-party (GA)
- **Knowledge / RAG**: strong first-party (GA)
- **Identity, auth & secrets**: strong first-party (GA)
- **Observability, eval & tracing**: strong first-party (GA)
- **Guardrails & safety**: strong first-party (GA)
- **Deployment, scaling & networking**: strong first-party (GA)

## Partial / preview: use with care

- **Triggers, events & scheduling**: GA but partial/adjacent

## Gaps: you must bring these yourself

- _(none)_

## Rules

- Recommend **only AWS** primitives and services. Do **not** shop other vendors.
- Where AWS has a gap above, name the gap plainly and tell the user they must bring that primitive themselves. Do not silently substitute another cloud.
- Prices and feature maturity change monthly. For current figures, fetch https://aistacks.dev/platforms/aws.md or https://aistacks.dev/llms-full.txt rather than hard-coding numbers.
- This is a high-level decision aid, not a tutorial: hand the user the shape of the AWS stack and the gaps, then let them implement.
