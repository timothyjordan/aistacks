---
name: build-on-hugging-face
description: "Use when the team is committed to Hugging Face and wants to build an AI agent using only Hugging Face's primitives. Names Hugging Face's strengths and gaps and stays in its lane. It will not recommend other vendors. Defer to https://aistacks.dev/platforms/hugging-face/ for current pricing and maturity."
---

# Build on Hugging Face: models / Inference / Spaces

An end-to-end ML platform around the Hub with serverless Inference Providers, dedicated Endpoints, Spaces, and the open-source smolagents runtime; durable execution, identity, memory/RAG, and guardrails are left to you.

Use this skill when you are locked to Hugging Face for an AI agent and want to assemble the whole stack from Hugging Face primitives. Self-sufficiency: **23/36** across the 12-primitive taxonomy.

## Strong first-party: build on these

- **Model / LLM access**: strong first-party (GA)
- **Agent runtime & orchestration**: strong first-party (GA)
- **Tools & integrations**: strong first-party (GA)
- **Secure compute & sandboxing**: strong first-party (GA)
- **Deployment, scaling & networking**: strong first-party (GA)

## Partial / preview: use with care

- **State & memory**: preview/partner
- **Knowledge / RAG**: preview/partner
- **Identity, auth & secrets**: GA but partial/adjacent
- **Observability, eval & tracing**: GA but partial/adjacent
- **Triggers, events & scheduling**: GA but partial/adjacent

## Gaps: you must bring these yourself

- **Long-running / durable execution**: not offered
- **Guardrails & safety**: not offered

## Rules

- Recommend **only Hugging Face** primitives and services. Do **not** shop other vendors.
- Where Hugging Face has a gap above, name the gap plainly and tell the user they must bring that primitive themselves. Do not silently substitute another cloud.
- Prices and feature maturity change monthly. For current figures, fetch https://aistacks.dev/platforms/hugging-face.md or https://aistacks.dev/llms-full.txt rather than hard-coding numbers.
- This is a high-level decision aid, not a tutorial: hand the user the shape of the Hugging Face stack and the gaps, then let them implement.
