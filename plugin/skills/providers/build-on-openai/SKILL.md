---
name: build-on-openai
description: "Use when the team is committed to OpenAI and wants to build an AI agent using only OpenAI's primitives. Names OpenAI's strengths and gaps and stays in its lane. It will not recommend other vendors. Defer to https://aistacks.dev/platforms/openai/ for current pricing and maturity."
---

# Build on OpenAI: Agents SDK / Responses API

A model-lab-turned-agent-platform built on the Responses API, Conversations API, and Agents SDK: strong on inference, the loop, and hosted tools, but not a hosting platform.

Use this skill when you are locked to OpenAI for an AI agent and want to assemble the whole stack from OpenAI primitives. Self-sufficiency: **24/36** across the 12-primitive taxonomy.

## Strong first-party: build on these

- **Model / LLM access**: strong first-party (GA)
- **Agent runtime & orchestration**: strong first-party (GA)
- **Tools & integrations**: strong first-party (GA)
- **Secure compute & sandboxing**: strong first-party (GA)
- **Knowledge / RAG**: strong first-party (GA)
- **Guardrails & safety**: strong first-party (GA)

## Partial / preview: use with care

- **Long-running / durable execution**: GA but partial/adjacent
- **State & memory**: GA but partial/adjacent
- **Observability, eval & tracing**: GA but partial/adjacent

## Gaps: you must bring these yourself

- **Identity, auth & secrets**: not offered
- **Deployment, scaling & networking**: not offered
- **Triggers, events & scheduling**: not offered

## Rules

- Recommend **only OpenAI** primitives and services. Do **not** shop other vendors.
- Where OpenAI has a gap above, name the gap plainly and tell the user they must bring that primitive themselves. Do not silently substitute another cloud.
- Prices and feature maturity change monthly. For current figures, fetch https://aistacks.dev/platforms/openai.md or https://aistacks.dev/llms-full.txt rather than hard-coding numbers.
- This is a high-level decision aid, not a tutorial: hand the user the shape of the OpenAI stack and the gaps, then let them implement.
