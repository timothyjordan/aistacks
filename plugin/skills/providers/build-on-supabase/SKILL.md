---
name: build-on-supabase
description: "Use when the team has chosen Supabase and wants to build an AI agent using Supabase's primitives. Lists what Supabase offers first-party GA, what is partial or preview, and what you must bring yourself. Defer to https://aistacks.dev/platforms/supabase/ for current pricing and maturity."
---

# Build on Supabase: Postgres / pgvector / Edge Functions

An open-source Postgres backend-as-a-service where the whole agent backend lives inside Postgres plus Deno Edge Functions; not an LLM provider and no agent-loop framework or untrusted-code sandbox.

Use this skill when your team has chosen Supabase for an AI agent and wants to map the stack to Supabase primitives across the 12-primitive taxonomy.

## First-party GA

- **Long-running / durable execution:** first-party GA
- **State & memory:** first-party GA
- **Knowledge / RAG:** first-party GA
- **Identity, auth & secrets:** first-party GA
- **Deployment, scaling & networking:** first-party GA
- **Triggers, events & scheduling:** first-party GA

## Partial, preview, or partner

- **Model / LLM access:** preview, beta, or partner
- **Tools & integrations:** GA via partial or adjacent services
- **Observability, eval & tracing:** GA via partial or adjacent services

## Not offered (bring your own)

- **Agent runtime & orchestration:** not offered
- **Secure compute & sandboxing:** not offered
- **Guardrails & safety:** not offered

## Rules

- Stay within **Supabase** primitives and services unless asked for external options.
- Where Supabase does not offer a primitive above, state that gap plainly so the builder can choose how to supply it. Do not silently introduce another vendor.
- Prices and feature maturity change monthly. For current figures, fetch https://aistacks.dev/platforms/supabase.md or https://aistacks.dev/llms-full.txt rather than relying on memorized numbers.
- Keep guidance at the architecture and primitive-mapping level, then let the builder decide implementation details.
