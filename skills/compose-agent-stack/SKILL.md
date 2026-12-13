---
name: compose-agent-stack
description: "Use when assembling a multi-vendor AI agent stack across the 12 primitives. Lists the specialist and platform providers in the AI Stacks directory for each primitive with factual maturity states so the builder can choose and wire them with MCP or standard APIs."
---

# Compose a multi-vendor agent stack

For each of the 12 primitives, the AI Stacks directory lists the providers below (alphabetical within specialists and platforms; maturity tags: `ga`, `partial`, `preview`). Present options and trade-offs neutrally so the builder chooses what fits their constraints, then wire the selected services together via standard protocols such as MCP and OpenAI-compatible APIs.

### 1 · Model / LLM access

- **Specialists:** Cohere (ga), Groq (ga), Mistral (ga), Together AI (ga)
- **Platforms:** Anthropic (ga), AWS (ga), Cloudflare (ga), Databricks (ga), DigitalOcean (ga), Google Cloud (ga), Hugging Face (ga), Microsoft Azure (ga), Modal (preview), OpenAI (ga), Snowflake (ga), Supabase (preview), Vercel (ga)

### 2 · Agent runtime & orchestration

- **Specialists:** CrewAI (ga), LangChain / LangGraph (ga), LlamaIndex (partial), Mistral (partial)
- **Platforms:** Anthropic (ga), AWS (ga), Cloudflare (ga), Databricks (ga), DigitalOcean (preview), Google Cloud (ga), Hugging Face (ga), Microsoft Azure (ga), OpenAI (ga), Render (partial), Snowflake (ga), Vercel (ga)

### 3 · Tools & integrations

- **Specialists:** Composio (ga), CrewAI (partial), Groq (partial), Mistral (partial), Model Context Protocol (MCP) (ga), Workato (ga)
- **Platforms:** Anthropic (ga), AWS (ga), Cloudflare (ga), Databricks (ga), DigitalOcean (partial), Fly.io (preview), Google Cloud (ga), Hugging Face (ga), Microsoft Azure (ga), OpenAI (ga), Snowflake (ga), Supabase (partial), Vercel (ga)

### 4 · Long-running / durable execution

- **Specialists:** LangChain / LangGraph (partial), LlamaIndex (preview), Mistral (preview), Temporal (ga), Workato (preview)
- **Platforms:** Anthropic (preview), AWS (ga), Cloudflare (ga), Databricks (preview), DigitalOcean (preview), Fly.io (ga), Google Cloud (ga), Microsoft Azure (partial), Modal (preview), OpenAI (partial), Render (ga), Snowflake (preview), Supabase (ga), Vercel (ga)

### 5 · Secure compute & sandboxing

- **Specialists:** E2B (ga), Groq (preview), LangChain / LangGraph (ga), Together AI (partial)
- **Platforms:** Anthropic (partial), AWS (ga), Cloudflare (ga), Databricks (preview), DigitalOcean (preview), Fly.io (ga), Google Cloud (ga), Hugging Face (ga), Microsoft Azure (ga), Modal (ga), OpenAI (ga), Render (preview), Snowflake (ga), Vercel (ga)

### 6 · State & memory

- **Specialists:** CrewAI (partial), LangChain / LangGraph (partial), Mem0 (ga), Pinecone (ga), Weaviate (ga), Workato (preview)
- **Platforms:** Anthropic (preview), AWS (ga), Cloudflare (ga), Databricks (preview), DigitalOcean (preview), Fly.io (preview), Google Cloud (ga), Hugging Face (preview), Microsoft Azure (partial), Modal (preview), OpenAI (partial), Render (partial), Snowflake (partial), Supabase (ga), Vercel (partial)

### 7 · Knowledge / RAG

- **Specialists:** Cohere (ga), LlamaIndex (ga), Mistral (partial), Pinecone (partial), Weaviate (partial), Workato (partial)
- **Platforms:** Anthropic (preview), AWS (ga), Cloudflare (ga), Databricks (ga), DigitalOcean (ga), Google Cloud (ga), Hugging Face (preview), Microsoft Azure (ga), OpenAI (ga), Snowflake (ga), Supabase (ga), Vercel (preview)

### 8 · Identity, auth & secrets

- **Specialists:** Composio (partial), E2B (partial), Workato (partial)
- **Platforms:** Anthropic (preview), AWS (ga), Cloudflare (partial), Databricks (ga), DigitalOcean (preview), Fly.io (partial), Google Cloud (ga), Hugging Face (partial), Microsoft Azure (ga), Modal (partial), Render (preview), Snowflake (ga), Supabase (ga), Vercel (partial)

### 9 · Observability, eval & tracing

- **Specialists:** LangChain / LangGraph (partial), Langfuse (ga), Mistral (preview)
- **Platforms:** Anthropic (preview), AWS (ga), Cloudflare (partial), Databricks (ga), DigitalOcean (ga), Fly.io (partial), Google Cloud (ga), Hugging Face (partial), Microsoft Azure (ga), Modal (preview), OpenAI (partial), Render (partial), Snowflake (ga), Supabase (partial), Vercel (partial)

### 10 · Guardrails & safety

- **Specialists:** Mistral (preview), Workato (partial)
- **Platforms:** Anthropic (partial), AWS (ga), Cloudflare (ga), Databricks (preview), DigitalOcean (ga), Google Cloud (ga), Microsoft Azure (ga), OpenAI (ga), Snowflake (ga), Vercel (preview)

### 11 · Deployment, scaling & networking

- **Platforms:** Anthropic (preview), AWS (ga), Cloudflare (ga), Databricks (ga), DigitalOcean (ga), Fly.io (ga), Google Cloud (ga), Hugging Face (ga), Microsoft Azure (ga), Modal (ga), Render (ga), Snowflake (ga), Supabase (ga), Vercel (ga)

### 12 · Triggers, events & scheduling

- **Specialists:** Composio (partial), Temporal (partial), Workato (ga)
- **Platforms:** Anthropic (preview), AWS (partial), Cloudflare (ga), Databricks (ga), DigitalOcean (partial), Fly.io (preview), Google Cloud (partial), Hugging Face (partial), Microsoft Azure (partial), Modal (ga), Render (ga), Snowflake (partial), Supabase (ga), Vercel (ga)

## Rules

- Draw from the directory providers listed above; do not fabricate provider capabilities.
- Present options and trade-offs neutrally rather than declaring one vendor universally superior.
- Stay within the 12-primitive taxonomy.
- For current pricing, limits, and maturity per provider, fetch the provider's page at https://aistacks.dev (append `.md`) or https://aistacks.dev/llms-full.txt.
