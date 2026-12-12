---
name: compose-agent-stack
description: "Use when assembling a best-of-breed AI agent stack across vendors: pick the strongest provider for each of the 12 primitives and wire them together with MCP and OpenAI-compatible APIs. Constrained to the AI Stacks taxonomy: it selects and wires, it does not redesign the taxonomy or invent providers."
---

# Compose an agent stack (best-of-breed)

For each of the 12 primitives, choose the strongest provider below (specialists are listed first). Wire them together: a model aggregator + an orchestration loop + MCP/Composio for tools + a sandbox + durable execution + memory + RAG + observability, hosted on an idle-cheap runtime.

### 1 · Model / LLM access

Strongest picks: Cohere (strong), Groq (strong), Mistral (strong), Together AI (strong), Anthropic (strong).

### 2 · Agent runtime & orchestration

Strongest picks: CrewAI (strong), LangChain / LangGraph (strong), Anthropic (strong), AWS (strong), Cloudflare (strong).

### 3 · Tools & integrations

Strongest picks: Composio (strong), Model Context Protocol (MCP) (strong), Workato (strong), Anthropic (strong), AWS (strong).

### 4 · Long-running / durable execution

Strongest picks: Temporal (strong), AWS (strong), Cloudflare (strong), Fly.io (strong), Google Cloud (strong).

### 5 · Secure compute & sandboxing

Strongest picks: E2B (strong), LangChain / LangGraph (strong), AWS (strong), Cloudflare (strong), Fly.io (strong).

### 6 · State & memory

Strongest picks: Mem0 (strong), Pinecone (strong), Weaviate (strong), AWS (strong), Cloudflare (strong).

### 7 · Knowledge / RAG

Strongest picks: Cohere (strong), LlamaIndex (strong), AWS (strong), Cloudflare (strong), Databricks (strong).

### 8 · Identity, auth & secrets

Strongest picks: AWS (strong), Databricks (strong), Google Cloud (strong), Microsoft Azure (strong), Snowflake (strong).

### 9 · Observability, eval & tracing

Strongest picks: Langfuse (strong), AWS (strong), Databricks (strong), DigitalOcean (strong), Google Cloud (strong).

### 10 · Guardrails & safety

Strongest picks: AWS (strong), Cloudflare (strong), DigitalOcean (strong), Google Cloud (strong), Microsoft Azure (strong).

### 11 · Deployment, scaling & networking

Strongest picks: AWS (strong), Cloudflare (strong), Databricks (strong), DigitalOcean (strong), Fly.io (strong).

### 12 · Triggers, events & scheduling

Strongest picks: Workato (strong), Cloudflare (strong), Databricks (strong), Modal (strong), Render (strong).

## Rules

- Pick from the lists above; do **not** introduce providers outside the AI Stacks directory.
- Prefer the specialist for a primitive over a do-it-all platform when going best-of-breed.
- You are selecting and wiring, not redesigning the taxonomy.
- For current pricing/maturity per provider, fetch the provider's page at https://aistacks.dev or https://aistacks.dev/llms-full.txt.
