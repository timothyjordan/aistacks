---
name: build-on-google-cloud
description: "Use when the team is committed to Google Cloud and wants to build an AI agent using only Google Cloud's primitives. Names Google Cloud's strengths and gaps and stays in its lane. It will not recommend other vendors. Defer to https://aistacks.dev/platforms/google-cloud/ for current pricing and maturity."
---

# Build on Google Cloud: Gemini Enterprise Agent Platform (Vertex AI Agent Engine)

The most vertically-integrated first-party agent platform: code-first with ADK or low-code Agent Studio, on the managed Gemini Enterprise Agent Platform (Agent Runtime, formerly Vertex AI Agent Engine), all governed by Cloud IAM.

Use this skill when you are locked to Google Cloud for an AI agent and want to assemble the whole stack from Google Cloud primitives. Self-sufficiency: **35/36** across the 12-primitive taxonomy.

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

- Recommend **only Google Cloud** primitives and services. Do **not** shop other vendors.
- Where Google Cloud has a gap above, name the gap plainly and tell the user they must bring that primitive themselves. Do not silently substitute another cloud.
- Prices and feature maturity change monthly. For current figures, fetch https://aistacks.dev/platforms/google-cloud.md or https://aistacks.dev/llms-full.txt rather than hard-coding numbers.
- This is a high-level decision aid, not a tutorial: hand the user the shape of the Google Cloud stack and the gaps, then let them implement.
