---
name: indie-fast-ship-agent
description: "Use when the user is a solo developer who wants to ship an agent this week, keep idle cost near zero, and minimize moving parts. Emits the recommended stack (single-provider and best-of-breed), the anchor primitive (Idle-cheap hosting), and the why. Constrained to this archetype. It will not re-litigate the taxonomy."
---

# Indie / solo-dev fast-to-ship agent

**Anchor primitive:** Idle-cheap hosting.

## Recommended stack

- **Single-provider:** Vercel (AI SDK + AI Gateway + Fluid compute + Sandbox + Workflows) or Supabase (Postgres + pgvector + Edge Functions + Queues + Auth), one account, batteries included.
- **Best-of-breed:** Vercel AI Gateway (one key to all models) + AI SDK loop + Supabase for memory/RAG/auth + E2B if it runs code + Langfuse free tier for traces.

## Why

Solo developers optimize for time-to-ship and idle-cheap billing. Vercel's AI SDK + AI Gateway + Fluid compute (active-CPU billing) and Supabase's all-in-Postgres backend minimize integration work and idle cost; reach for E2B/Langfuse only when needed.

## Rules

- Recommend one of the stacks listed above; do not invent a different stack.
- Stay scoped to this archetype; do not re-derive the 12-primitive taxonomy.
- For current pricing/maturity, see https://aistacks.dev/use-cases/indie-fast-ship/ or https://aistacks.dev/llms-full.txt.
