---
name: choose-inference
description: "Use when choosing a provider for the \"Model / LLM access\" primitive of an AI agent. Ranks the AI Stacks candidates for model / llm access and explains the trade-offs. Constrained to this one primitive. It will not redesign the rest of the stack."
---

# Choose a provider for: Model / LLM access

Candidates for the **Model / LLM access** primitive (#1), strongest first:

- **Cohere**: strong first-party / best-of-breed
- **Groq**: strong first-party / best-of-breed
- **Mistral**: strong first-party / best-of-breed
- **Together AI**: strong first-party / best-of-breed
- **Anthropic**: strong first-party / best-of-breed
- **AWS**: strong first-party / best-of-breed

## Rules

- Recommend only from the list above (the AI Stacks candidates for this primitive).
- Stay scoped to model / llm access; defer the rest of the stack to `compose-agent-stack` or a provider skill.
- For current pricing/maturity, fetch the provider's page at https://aistacks.dev or https://aistacks.dev/llms-full.txt.
