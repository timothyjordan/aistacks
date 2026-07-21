---
name: choose-vector-memory
description: "Use when choosing a provider for the \"State & memory\" primitive of an AI agent. Ranks the AI Stacks candidates for state & memory and explains the trade-offs. Constrained to this one primitive. It will not redesign the rest of the stack."
---

# Choose a provider for: State & memory

Candidates for the **State & memory** primitive (#6), strongest first:

- **Mem0**: strong first-party / best-of-breed
- **Pinecone**: strong first-party / best-of-breed
- **Weaviate**: strong first-party / best-of-breed
- **AWS**: strong first-party / best-of-breed
- **Cloudflare**: strong first-party / best-of-breed
- **Google Cloud**: strong first-party / best-of-breed

## Rules

- Recommend only from the list above (the AI Stacks candidates for this primitive).
- Stay scoped to state & memory; defer the rest of the stack to `compose-agent-stack` or a provider skill.
- For current pricing/maturity, fetch the provider's page at https://aistacks.dev or https://aistacks.dev/llms-full.txt.
