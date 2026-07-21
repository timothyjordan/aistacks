---
name: build-on-modal
description: "Use when the team is committed to Modal and wants to build an AI agent using only Modal's primitives. Names Modal's strengths and gaps and stays in its lane. It will not recommend other vendors. Defer to https://aistacks.dev/platforms/modal/ for current pricing and maturity."
---

# Build on Modal: serverless GPU compute

A Python-native serverless cloud for compute-heavy work, centered on Functions, GPU compute, and Sandboxes for untrusted/LLM-generated code; infrastructure, not an agent framework.

Use this skill when you are locked to Modal for an AI agent and want to assemble the whole stack from Modal primitives. Self-sufficiency: **15/36** across the 12-primitive taxonomy.

## Strong first-party: build on these

- **Secure compute & sandboxing**: strong first-party (GA)
- **Deployment, scaling & networking**: strong first-party (GA)
- **Triggers, events & scheduling**: strong first-party (GA)

## Partial / preview: use with care

- **Model / LLM access**: preview/partner
- **Long-running / durable execution**: preview/partner
- **State & memory**: preview/partner
- **Identity, auth & secrets**: GA but partial/adjacent
- **Observability, eval & tracing**: preview/partner

## Gaps: you must bring these yourself

- **Agent runtime & orchestration**: not offered
- **Tools & integrations**: not offered
- **Knowledge / RAG**: not offered
- **Guardrails & safety**: not offered

## Rules

- Recommend **only Modal** primitives and services. Do **not** shop other vendors.
- Where Modal has a gap above, name the gap plainly and tell the user they must bring that primitive themselves. Do not silently substitute another cloud.
- Prices and feature maturity change monthly. For current figures, fetch https://aistacks.dev/platforms/modal.md or https://aistacks.dev/llms-full.txt rather than hard-coding numbers.
- This is a high-level decision aid, not a tutorial: hand the user the shape of the Modal stack and the gaps, then let them implement.
