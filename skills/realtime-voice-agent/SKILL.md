---
name: realtime-voice-agent
description: "Use when building a real-time voice or low-latency agent needing sub-second responses, streaming audio, and tool calls in the hot path. Explains the anchor primitive (Low latency), workload constraints, and illustrative single-vendor and multi-vendor stack patterns from the AI Stacks directory."
---

# Real-time voice / low-latency agent

**Anchor primitive:** Low latency.

## Illustrative stack patterns

These are example compositions from the directory, not exclusive endorsements. Other providers covering the same primitives can substitute for any slot.

- **Single-vendor example:** OpenAI (Realtime API + Agents SDK) provides streaming audio I/O and tool calling in one API surface.
- **Multi-vendor example:** Groq for low-latency text inference, OpenAI Realtime or a dedicated STT/TTS provider for audio, a lightweight loop hosted on Cloudflare Workers at the edge to minimize network hops, and precomputed or cached context.

## Workload considerations

Latency budgets dominate every turn. Edge hosting and low-latency inference minimize round-trip delay, while heavy RAG lookups and durable workflow checkpoints belong off the hot path (precomputed, cached, or deferred).

## Rules

- Start from the anchor primitive and workload constraints above, and let the builder substitute any directory provider that offers the required primitives.
- Stay scoped to this archetype; do not invent capabilities outside the directory.
- For current pricing and maturity, fetch https://aistacks.dev/use-cases/realtime-voice.md or https://aistacks.dev/llms-full.txt.
