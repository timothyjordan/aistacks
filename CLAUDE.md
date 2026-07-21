# CLAUDE.md: AI Stacks (public open core)

This is the **public open-core** repo for AI Stacks: the directory site, the provider dataset, the
`aistacks` CLI, the agent-stack composer, and the skills marketplace. It has a private sibling,
**`aistacks-internal`**, for everything that is not part of the open core.

## Public vs private: what goes where

Keep the boundary clean. When in doubt, it goes in `aistacks-internal`. The public repo is the stage;
the private repo is where the rough work happens. Only finished results reach the stage.

**This repo (`aistacks`, public open core):**

- The Astro/Starlight site and its content (`src/`, provider and primitive MDX, `data/`).
- The `aistacks` CLI and the agent-stack composer (`cli/`, `commands/`).
- The skills and the marketplace (`plugin/`, `static-skills/`, `templates/`, `scripts/generate-skills.ts`).
- Published research-study writeups (finished and cited).
- Contributor-facing overview docs (`README.md`, `CONTRIBUTING.md`, `DESIGN.md`, `PRODUCT.md`) and the licenses.

**Private sibling (`aistacks-internal`):**

- Implementation design docs, feature specs, and plans (for example the composer design), plus drafts and review notes.
- The benchmark and research-study engine and its raw telemetry.
- The freshness automation (per-provider change watcher, new-entrant scout, staleness sweeper).
- Anything with secrets, internal strategy, or half-built tooling.

The distinction for docs: the high-level, contributor-facing overview (`DESIGN.md`, `PRODUCT.md`) is
public; detailed implementation specs and plans are private. Automation in `aistacks-internal` (the
freshness agent) contributes to this repo only by opening reviewed pull requests, never by pushing
directly.

We run this as two sibling repos by hand (the same pattern the `greenroom` tool formalizes); we did
not adopt the tool, so the boundary is enforced by this directive and by keeping design work in
`aistacks-internal`.

## Status: invite-only alpha

This repo and the site are in a private, invite-only alpha. Do not make the repository public or
remove the site's password gate without an explicit, separate decision.
