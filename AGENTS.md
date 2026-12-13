# AI Stacks (public open source)

## This project

This is the **public open-source** repository for AI Stacks: the Astro/Starlight directory site, provider dataset, `aistacks` CLI, agent-stack composer, and skills marketplace. It has a private sibling, **`aistacks-internal`**, for internal tooling, freshness automation, and unpublished drafts.

## Context map

- [README.md](README.md), [PRODUCT.md](PRODUCT.md), [DESIGN.md](DESIGN.md): public product and architecture overviews.
- [CONTRIBUTING.md](CONTRIBUTING.md): provider fit gate, factual maturity states (`ga`, `partial`, `preview`, `none`), primary-source citation rule, and DCO commit sign-off (`git commit -s`).
- `src/` and `data/`: Astro/Starlight site, provider and primitive MDX pages, and dataset.
- `cli/`: `aistacks` CLI (has its own `npm test` in `cli/`) and agent-stack composer.
- `skills/`, `plugin.json`, `.claude-plugin/`, `static-skills/`, `templates/`, `scripts/generate-skills.ts`: flat skills marketplace; run `npm run generate:skills` after frontmatter or dataset edits instead of hand-editing generated outputs.
- `worker/` and `wrangler.toml`: Cloudflare Workers deployment and alpha password gate.

## Repo boundaries

- **Public vs private (`aistacks-internal`):** When in doubt, put internal work in `aistacks-internal`. Design docs, feature specs, implementation plans, internal strategy, raw benchmark telemetry, freshness automation internals, secrets, and unreleased private plans belong in `aistacks-internal`, not in this public repository. Freshness automation contributes here only via reviewed PRs, never direct pushes.
- **Invite-only alpha:** This repo and site are in private, invite-only alpha. Do not make the repository public or remove the site's password gate without an explicit, separate decision.

<!-- reporig:start -->
<!-- Managed by /reporig (.agents/reporig.json). Edit outside this fence or run /reporig to reconfigure. -->

## Workflow rules

1. **Sync first:** Check `git status` and pull the latest default branch from origin before starting new work.

2. **Branching:** Create a focused feature branch from the default branch before editing code; never commit directly to `main`.

3. **Intent and planning:** Write and get user approval on a spec and implementation plan in the private `aistacks-internal` sibling repo (matching `CONTRIBUTING.md`) before non-trivial code changes; do not commit specs or plans into this public repository.

4. **Verification oracle:** Verify against written specs as a black-box oracle rather than mirroring implementation details. Cover user-facing UI flows with Playwright E2E tests (see `.agents/references/playwright-e2e.md`).

5. **Pre-commit checks:** Run `npm run check`, `npm run test:unit`, `npm run test:e2e` and confirm green output before committing.

6. **Commit and push cadence:** Commit atomically after each completed plan task; push the feature branch once all planned tasks and local checks pass.

7. **PR and merge gate:** Push feature branch when automated checks pass, open a PR, monitor CI and roborev, fix any issues that come up, and provide verification and testing steps once CI and roborev are green. Never merge without explicit user approval. Confirm GitHub Actions checks pass.

8. **Issue tracking:** Track all work in Linear (project: `aistacks`) through `Todo` -> `In Progress` -> `In Review` -> `Done`. Reference exact issue IDs in commits and PRs only when directly addressed.

## Autonomy boundaries

- **Always (autonomous):** Run local read-only repo inspection, linters, typechecks, and test suites.
- **Ask first (human gate):**
  1. Install new third-party dependencies.
  2. Edit applied database migrations or public API contracts.
  3. Modify CI/CD workflows or deployment configurations.
  4. Modify any sibling or external repository.
- **Never (hard stops):**
  1. Commit, print, or expose `.env` files, API keys, tokens, or secrets.
  2. Hand-edit lockfiles or generated directories instead of running the package manager or generator.
  3. Delete or weaken failing spec tests to force a green build without user triage.
  4. Commit directly to `main` or force-push shared branches.
- **Protected paths (ask before editing):** `skills/**`, `plugin.json`, `.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json`.

## Tooling & references

- **SDLC providers:** Source: GitHub (`gh` CLI or GitHub MCP). Issues: Linear (project: `aistacks`). CI: GitHub Actions.
- **Vendored skills:** Load repository skills from `.agents/skills/` (linked at `.claude/skills/`; run `/reporig` to reconfigure workflows or update vendored packs).
- **Workflow spine:** Follow `obra/superpowers` skills in `.agents/skills/` across discovery, planning, implementation, and review.
- **Playwright E2E:** Follow `.agents/references/playwright-e2e.md` for selector, fixture, and browser test conventions.
- **Craft and domain packs:** Apply `cloudflare/security-audit-skill`, `blader/humanizer`, `pbakaus/impeccable`, `emilkowalski/skills`, `addyosmani/web-quality-skills` (and 3 more in `.agents/reporig.json`) from `.agents/skills/`.
- **Linear CLI fallback:** Prefer the connected Linear MCP server; when unavailable in remote sessions, read and follow `.agents/references/linear-cli-shim.md` to bootstrap `.agents/references/linear-cli.mjs` (never hardcode keys).

## Writing style

- Use plain, direct English in specs, code comments, commit messages, PR descriptions, and documentation; avoid filler and buzzwords.
- Never use em dashes or spaced hyphens as sentence punctuation; use commas, colons, parentheses, or separate sentences instead.
<!-- reporig:end -->
