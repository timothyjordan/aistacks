---
name: realtime-voice-agent
description: "Use when the user is building a real-time voice or low-latency agent needing sub-second responses, streaming audio, and tool calls in the loop. Emits the recommended stack (single-provider and best-of-breed), the anchor primitive (Low latency), and the why. Constrained to this archetype. It will not re-litigate the taxonomy."
---

# Real-time voice / low-latency agent

**Anchor primitive:** Low latency.

## Recommended stack

- **Single-provider:** OpenAI (Realtime API + Agents SDK), the most mature real-time voice stack.
- **Best-of-breed:** Groq for ultra-low-latency text inference, OpenAI Realtime / a TTS-STT provider for audio, a lightweight loop, Cloudflare Workers at the edge for minimal network latency, minimal RAG (precomputed/cached).

## Why

Every millisecond counts. Groq's LPU inference and Cloudflare's edge proximity minimize latency; keep RAG and durability out of the hot path (precompute, cache, or defer).

## Rules

- Recommend one of the stacks listed above; do not invent a different stack.
- Stay scoped to this archetype; do not re-derive the 12-primitive taxonomy.
- For current pricing/maturity, see https://aistacks.dev/use-cases/realtime-voice/ or https://aistacks.dev/llms-full.txt.
