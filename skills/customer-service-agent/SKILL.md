---
name: customer-service-agent
description: "Use when building a customer-support or grounded RAG chat agent over internal docs that requires low latency and PII/hallucination guardrails. Explains the anchor primitive (RAG + guardrails), workload constraints, and illustrative single-vendor and multi-vendor stack patterns from the AI Stacks directory."
---

# Customer-support / RAG chat agent

**Anchor primitive:** RAG + guardrails.

## Illustrative stack patterns

These are example compositions from the directory, not exclusive endorsements. Other providers covering the same primitives can substitute for any slot.

- **Single-vendor example:** Google Cloud (Vertex AI Search + Gemini Flash + Gemini Enterprise Agent Platform / Agent Runtime + Model Armor) or Microsoft Azure (Foundry + AI Search + Content Safety) bundle managed RAG, guardrails, and tracing in one account.
- **Multi-vendor example:** Cohere Embed/Rerank + Pinecone (or Weaviate) for retrieval, Anthropic or OpenAI for generation, LlamaIndex for document ingestion, Langfuse for evals, Cloudflare or Vercel for hosting, and Llama Guard for moderation.

## Workload considerations

Support agents depend on retrieval quality (embeddings, reranking, and citations) and output safety (PII filtering and policy guardrails). They are latency-sensitive but rarely long-running, so durable execution and code sandboxes are usually secondary.

## Rules

- Start from the anchor primitive and workload constraints above, and let the builder substitute any directory provider that offers the required primitives.
- Stay scoped to this archetype; do not invent capabilities outside the directory.
- For current pricing and maturity, fetch https://aistacks.dev/use-cases/customer-support-rag-chat.md or https://aistacks.dev/llms-full.txt.
