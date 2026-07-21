---
name: choose-durable-execution
description: "Use when choosing a provider for the \"Long-running / durable execution\" primitive of an AI agent. Ranks the AI Stacks candidates for long-running / durable execution and explains the trade-offs. Constrained to this one primitive. It will not redesign the rest of the stack."
---

# Choose a provider for: Long-running / durable execution

Candidates for the **Long-running / durable execution** primitive (#4), strongest first:

- **Temporal**: strong first-party / best-of-breed
- **AWS**: strong first-party / best-of-breed
- **Cloudflare**: strong first-party / best-of-breed
- **Fly.io**: strong first-party / best-of-breed
- **Google Cloud**: strong first-party / best-of-breed
- **Supabase**: strong first-party / best-of-breed

## Rules

- Recommend only from the list above (the AI Stacks candidates for this primitive).
- Stay scoped to long-running / durable execution; defer the rest of the stack to `compose-agent-stack` or a provider skill.
- For current pricing/maturity, fetch the provider's page at https://aistacks.dev or https://aistacks.dev/llms-full.txt.
