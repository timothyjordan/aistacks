---
name: build-on-fly-io
description: "Use when the team is committed to Fly.io and wants to build an AI agent using only Fly.io's primitives. Names Fly.io's strengths and gaps and stays in its lane. It will not recommend other vendors. Defer to https://aistacks.dev/platforms/fly-io/ for current pricing and maturity."
---

# Build on Fly.io: global Machines compute

A developer cloud running apps as fast-booting Firecracker micro-VMs globally; the standout is secure sandboxing of LLM-generated code via Sprites.dev. No model inference, agent runtime, RAG, evals, or guardrails.

Use this skill when you are locked to Fly.io for an AI agent and want to assemble the whole stack from Fly.io primitives. Self-sufficiency: **16/36** across the 12-primitive taxonomy.

## Strong first-party: build on these

- **Long-running / durable execution**: strong first-party (GA)
- **Secure compute & sandboxing**: strong first-party (GA)
- **Deployment, scaling & networking**: strong first-party (GA)

## Partial / preview: use with care

- **Tools & integrations**: preview/partner
- **State & memory**: preview/partner
- **Identity, auth & secrets**: GA but partial/adjacent
- **Observability, eval & tracing**: GA but partial/adjacent
- **Triggers, events & scheduling**: preview/partner

## Gaps: you must bring these yourself

- **Model / LLM access**: not offered
- **Agent runtime & orchestration**: not offered
- **Knowledge / RAG**: not offered
- **Guardrails & safety**: not offered

## Rules

- Recommend **only Fly.io** primitives and services. Do **not** shop other vendors.
- Where Fly.io has a gap above, name the gap plainly and tell the user they must bring that primitive themselves. Do not silently substitute another cloud.
- Prices and feature maturity change monthly. For current figures, fetch https://aistacks.dev/platforms/fly-io.md or https://aistacks.dev/llms-full.txt rather than hard-coding numbers.
- This is a high-level decision aid, not a tutorial: hand the user the shape of the Fly.io stack and the gaps, then let them implement.
