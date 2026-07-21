---
name: build-on-supabase
description: "Use when the team is committed to Supabase and wants to build an AI agent using only Supabase's primitives. Names Supabase's strengths and gaps and stays in its lane. It will not recommend other vendors. Defer to https://aistacks.dev/platforms/supabase/ for current pricing and maturity."
---

# Build on Supabase: Postgres / pgvector / Edge Functions

An open-source Postgres backend-as-a-service where the whole agent backend lives inside Postgres plus Deno Edge Functions; not an LLM provider and no agent-loop framework or untrusted-code sandbox.

Use this skill when you are locked to Supabase for an AI agent and want to assemble the whole stack from Supabase primitives. Self-sufficiency: **23/36** across the 12-primitive taxonomy.

## Strong first-party: build on these

- **Long-running / durable execution**: strong first-party (GA)
- **State & memory**: strong first-party (GA)
- **Knowledge / RAG**: strong first-party (GA)
- **Identity, auth & secrets**: strong first-party (GA)
- **Deployment, scaling & networking**: strong first-party (GA)
- **Triggers, events & scheduling**: strong first-party (GA)

## Partial / preview: use with care

- **Model / LLM access**: preview/partner
- **Tools & integrations**: GA but partial/adjacent
- **Observability, eval & tracing**: GA but partial/adjacent

## Gaps: you must bring these yourself

- **Agent runtime & orchestration**: not offered
- **Secure compute & sandboxing**: not offered
- **Guardrails & safety**: not offered

## Rules

- Recommend **only Supabase** primitives and services. Do **not** shop other vendors.
- Where Supabase has a gap above, name the gap plainly and tell the user they must bring that primitive themselves. Do not silently substitute another cloud.
- Prices and feature maturity change monthly. For current figures, fetch https://aistacks.dev/platforms/supabase.md or https://aistacks.dev/llms-full.txt rather than hard-coding numbers.
- This is a high-level decision aid, not a tutorial: hand the user the shape of the Supabase stack and the gaps, then let them implement.
