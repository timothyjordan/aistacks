---
name: define-agent-stack
description: "Use when the user wants to choose or document the stack for an AI agent they are building. Walks the 12 primitives through a guided conversation, presents directory options and trade-offs neutrally, and writes the user's choices to an editable AGENTS.md block via aistacks stack apply."
---

# Define an agent stack (guided)

Run a short, structured conversation that helps the user choose a provider or approach for each of
the 12 agent primitives, then write the result to an owned block in their project's `AGENTS.md`
using the deterministic `aistacks stack apply` command. You surface the options, maturity states,
pricing, and trade-offs from the AI Stacks directory; the user chooses. Do **not** ask them to
hand-edit config.

You compose and **define** the stack (a decision record, a build spec, and machine-readable YAML
config). You do **not** scaffold or build application code in this flow.

## Before you start

- Check whether `aistacks` is available on `$PATH`. If it is not installed globally, invoke it via
  `npx aistacks stack apply` and `npx aistacks stack show` (requires Node.js 22+, or install
  globally with `npm install -g aistacks`). Do **not** confuse `npx aistacks install` (which installs
  skills) with installing the CLI binary.
- If `AGENTS.md` already has a stack block, run `aistacks stack show` (or `npx aistacks stack show`)
  first and treat it as the current state. You are refining, not starting over.

## The conversation

1. **Frame it (1 line).** "Let's define your agent's stack: I'll walk through the 12 primitives with
   options and trade-offs from the AI Stacks directory so you can pick, override, or skip each one.
   We'll save it in `AGENTS.md`, editable any time."
2. **Seed from an archetype (optional).** Ask what kind of agent this is and check whether one of
   the six use-case archetypes fits (customer-support, coding, back-office, real-time voice,
   enterprise-data, indie/solo) to highlight the anchor primitive and illustrative patterns. (The
   matching `*-agent` skill lists those patterns.) If none fits, start blank.
3. **Pick an approach.** Ask whether the user wants to consolidate onto one cloud platform (fewer
   bills, one identity model) or combine multiple providers across primitives. This sets `strategy`
   (`single-provider` or `multi-vendor`) and shapes whether you draw from `build-on-<provider>` or
   `compose-agent-stack` / `choose-*`.
4. **Walk the 12 primitives in order:** model, runtime, tools, durable, sandbox, memory, rag,
   identity, observability, guardrails, deploy, triggers. For each:
   - Present the relevant directory providers, their factual maturity (`ga`, `partial`, `preview`),
     key trade-offs, and source link from the AI Stacks directory (`build-on-<provider>`,
     `compose-agent-stack`, or `choose-<primitive>`). Present options neutrally without claiming one
     vendor is universally superior.
   - Let the user choose, override, or skip (a skipped primitive is `provider: none` with a short
     reason).
   - Keep it moving: group obvious slots together rather than interrogating all twelve one by one.
5. **Get current data instead of guessing.** Prices and maturity change monthly. Pull current
   details from the live directory rather than hard-coding figures: fetch
   `https://aistacks.dev/llms-full.txt`, or a provider's page as Markdown (for example,
   `https://aistacks.dev/platforms/aws.md`). Surface maturity flags and any unconfirmed pricing
   plainly.

## Writing AGENTS.md

When the user's choices are settled, build a stack definition and apply it deterministically. Do
**not** hand-write the `AGENTS.md` block yourself:

1. Write the choices to a temp YAML file in this shape (omit fields you do not have; use `none` for
   skipped primitives):

   ```yaml
   version: 1
   archetype: coding-agent
   strategy: multi-vendor
   primitives:
     model:   { provider: anthropic, choice: "Claude Opus 5.5", maturity: ga, source: "https://aistacks.dev/platforms/anthropic/", why: "Chosen for coding workload." }
     sandbox: { provider: e2b, choice: "E2B", maturity: ga, source: "https://aistacks.dev/primitive-providers/e2b/", why: "Isolated Firecracker microVMs for model-written code." }
     triggers: { provider: none, why: "Invoked from the IDE." }
   build:
     - "Route model calls through the selected provider and run the loop in the chosen runtime."
     - "Execute model-written code in the sandbox; never in-process."
   ```

2. Run `aistacks stack apply --from <that-file>` (or `npx aistacks stack apply --from <that-file>`,
   or pipe the YAML on stdin). It upserts an owned, marker-delimited block into `./AGENTS.md`,
   leaving the rest of the file untouched, and is idempotent. Use `--file <path>` for a non-default
   location and `--check` to preview drift.

3. Show the user what changed and remind them: the block is theirs to edit (the YAML header is the
   source of truth), and re-running this skill or `aistacks stack apply` reconciles without touching
   anything outside the block.

## Rules

- Draw only from providers in the AI Stacks directory and stay within the 12-primitive taxonomy.
- Present directory options neutrally with factual maturity, pricing, and trade-offs; never pressure
  or rank one vendor above another.
- The user confirms every choice. Never silently overwrite a stack the user already edited; read the
  existing block first and treat the user's values as authoritative.
- Define only: do not scaffold application code in this flow.
- Always write the block via `aistacks stack apply` (or `npx aistacks stack apply`), never by
  hand-editing `AGENTS.md`, so the block stays well-formed and the rest of the file stays untouched.
