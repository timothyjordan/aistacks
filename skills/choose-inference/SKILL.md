---
name: choose-inference
description: "Use when evaluating providers for the \"Model / LLM access\" primitive of an AI agent. Lists the specialist and platform providers in the AI Stacks directory for model / llm access with factual maturity states so the builder can compare trade-offs. Scoped to this one primitive."
---

# Compare providers for: Model / LLM access

Directory providers offering the **Model / LLM access** primitive (#1), listed alphabetically within each category:

## Specialist providers

- **Cohere:** first-party GA
- **Groq:** first-party GA
- **Mistral:** first-party GA
- **Together AI:** first-party GA

## Platform providers

- **Anthropic:** first-party GA
- **AWS:** first-party GA
- **Cloudflare:** first-party GA
- **Databricks:** first-party GA
- **DigitalOcean:** first-party GA
- **Google Cloud:** first-party GA
- **Hugging Face:** first-party GA
- **Microsoft Azure:** first-party GA
- **Modal:** preview, beta, or partner
- **OpenAI:** first-party GA
- **Snowflake:** first-party GA
- **Supabase:** preview, beta, or partner
- **Vercel:** first-party GA

## Rules

- Present the directory options above neutrally with their maturity, pricing, and trade-offs so the builder decides.
- Stay scoped to model / llm access; defer the rest of the stack to `compose-agent-stack` or a provider skill.
- For current pricing and limits, fetch each provider's `.md` page at https://aistacks.dev or https://aistacks.dev/llms-full.txt.
