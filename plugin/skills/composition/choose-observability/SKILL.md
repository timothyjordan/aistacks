---
name: choose-observability
description: "Use when choosing a provider for the \"Observability, eval & tracing\" primitive of an AI agent. Ranks the AI Stacks candidates for observability, eval & tracing and explains the trade-offs. Constrained to this one primitive. It will not redesign the rest of the stack."
---

# Choose a provider for: Observability, eval & tracing

Candidates for the **Observability, eval & tracing** primitive (#9), strongest first:

- **Langfuse**: strong first-party / best-of-breed
- **AWS**: strong first-party / best-of-breed
- **Databricks**: strong first-party / best-of-breed
- **DigitalOcean**: strong first-party / best-of-breed
- **Google Cloud**: strong first-party / best-of-breed
- **Microsoft Azure**: strong first-party / best-of-breed

## Rules

- Recommend only from the list above (the AI Stacks candidates for this primitive).
- Stay scoped to observability, eval & tracing; defer the rest of the stack to `compose-agent-stack` or a provider skill.
- For current pricing/maturity, fetch the provider's page at https://aistacks.dev or https://aistacks.dev/llms-full.txt.
