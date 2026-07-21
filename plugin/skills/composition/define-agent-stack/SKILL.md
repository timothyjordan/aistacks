---
name: define-agent-stack
description: "Use when the user wants to choose or set up the stack for an AI agent they're building: compose/define the providers for each of the 12 primitives through a guided conversation and write them to an editable AGENTS.md. Recommends from the AI Stacks directory, confirms each choice with the user, and never hand-edits config for them."
---

# Define an agent stack (guided)

Run a short, friendly conversation that helps the user choose a provider/approach for each of the 12
agent primitives, then write the result to a clearly-owned block in their project's `AGENTS.md` using
the deterministic `aistacks stack apply` command. You drive the decisions from the AI Stacks
directory; the user confirms. Do **not** make them hand-edit config. That's the whole point.

You compose and **define** the stack (a decision record + build spec + machine-readable config). You
do **not** scaffold or build the runtime in this flow.

## Before you start

- If `aistacks` (the CLI) is unavailable, tell the user to install it (`npx aistacks install`). You
  need its `stack apply` command to write the block safely.
- If `AGENTS.md` already has a stack block, run `aistacks stack show` first and treat it as the
  current state. You're refining, not starting over.

## The conversation

1. **Frame it (1 line).** "Let's define your agent's stack. I'll suggest a provider for each of the
   12 primitives and you confirm or override. It lands in AGENTS.md, editable any time."
2. **Seed from an archetype (optional).** Ask what kind of agent this is and map it to one of the six
   use-case archetypes (customer-support, coding, back-office, real-time voice, enterprise-data,
   indie/solo) to pre-fill sensible defaults. (The matching `*-agent` skill has the recommended
   stack.) If none fits, start blank.
3. **Pick a strategy.** Ask: lock to one provider (simplest, one bill) or best-of-breed across
   vendors? This sets `strategy` and biases your recommendations toward `build-on-<provider>` or
   `compose-agent-stack` / `choose-*`.
4. **Walk the 12 primitives in order:** model, runtime, tools, durable, sandbox, memory, rag,
   identity, observability, guardrails, deploy, triggers. For each:
   - Recommend one provider with a one-line *why*, its maturity (GA / preview / partner), and a
     source link, drawn from the AI Stacks directory and the relevant `choose-<primitive>` /
     `build-on-<provider>` / `compose-agent-stack` skill.
   - Let the user confirm, override, or skip (a skipped primitive is `provider: none` with a short
     reason).
   - Keep it moving: batch obvious ones ("for a coding agent I'd suggest … sound right?") rather
     than interrogating all twelve one-by-one.
5. **Get current data, don't guess.** Prices and maturity change monthly. Pull current details from
   the live directory rather than hard-coding figures: fetch `https://aistacks.dev/llms-full.txt`, or
   a provider's page as Markdown (e.g. `https://aistacks.dev/platforms/aws.md`). Surface maturity
   flags and any "unconfirmed" pricing honestly. Name the gaps.

## Writing AGENTS.md

When the choices are settled, build a stack definition and apply it deterministically. Do **not**
hand-write the AGENTS.md block yourself:

1. Write the choices to a temp YAML file in this shape (omit fields you don't have; `none` for skipped
   primitives):

   ```yaml
   version: 1
   archetype: coding-agent
   strategy: best-of-breed
   primitives:
     model:   { provider: anthropic, choice: "Claude Opus 4.x", maturity: GA, source: "https://aistacks.dev/platforms/anthropic/", why: "Frontier coding." }
     sandbox: { provider: e2b, choice: "E2B", maturity: GA, source: "https://aistacks.dev/primitive-providers/e2b/", why: "Run model-written code safely." }
     triggers: { provider: none, why: "Invoked from the IDE." }
   build:
     - "Route the model via an aggregator; run the loop with the chosen runtime."
     - "Execute model-written code in the sandbox; never in-process."
   ```

2. Run `aistacks stack apply --from <that-file>` (or pipe the YAML on stdin). It upserts an owned,
   marker-delimited block into `./AGENTS.md`, leaving the rest of the file untouched, and is
   idempotent. Use `--file <path>` for a non-default location and `--check` to preview.

3. Show the user what changed and tell them: the block is theirs to edit (the YAML header is the
   source of truth), and re-running this skill, or `aistacks stack apply`, reconciles without
   clobbering the rest of `AGENTS.md`.

## Rules

- Recommend only providers in the AI Stacks directory; stay within the 12-primitive taxonomy.
- The user confirms every choice; never silently overwrite a stack the user already edited. Read the
  existing block first and treat the user's values as authoritative.
- Define only, don't scaffold code or pick a runtime to run on in this flow.
- Always write the block via `aistacks stack apply`, never by editing `AGENTS.md` by hand, so the
  block stays well-formed and the rest of the file is never touched.
