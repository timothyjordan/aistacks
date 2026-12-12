---
name: customer-service-agent
description: "Use when the user is building a customer-support or grounded RAG chat agent that answers over their own docs, is latency-sensitive, and must not hallucinate or leak PII. Emits the recommended stack (single-provider and best-of-breed), the anchor primitive (RAG + guardrails), and the why. Constrained to this archetype. It will not re-litigate the taxonomy."
---

# Customer-support / RAG chat agent

**Anchor primitive:** RAG + guardrails.

## Recommended stack

- **Single-provider:** Google Cloud (Vertex AI Search + Gemini Flash + Gemini Enterprise Agent Platform / Agent Runtime + Model Armor) or Azure (Foundry + AI Search + Content Safety), turnkey RAG, guardrails, and tracing in one bill.
- **Best-of-breed:** Cohere Embed/Rerank + Pinecone for retrieval, Anthropic/OpenAI for generation, LlamaIndex for ingestion, Langfuse for eval, Cloudflare/Vercel for hosting, Llama Guard for moderation.

## Why

Support agents live or die on retrieval quality (Cohere Rerank) and trustworthiness (guardrails + citations). They are latency-sensitive but rarely long-running, so durability and sandboxing matter less.

## Rules

- Recommend one of the stacks listed above; do not invent a different stack.
- Stay scoped to this archetype; do not re-derive the 12-primitive taxonomy.
- For current pricing/maturity, see https://aistacks.dev/use-cases/customer-support-rag-chat/ or https://aistacks.dev/llms-full.txt.
