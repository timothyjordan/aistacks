# AI Stacks

> **Status: invite-only alpha.** The repository is private and the site is password-gated while we
> refine it. Public launch is a later, separate step.

An open-source, **agent-readable** directory of the primitives, platforms, and canonical building
blocks for production AI agents. It scores 15 end-to-end platforms and 16 canonical primitive
providers against a fixed **12-primitive taxonomy**, then ships the recommendations as both rendered
docs and installable, constrained **agent skills**.

Built with [Astro](https://astro.build) + [Starlight](https://starlight.astro.build), with
[Pagefind](https://pagefind.app) search, [`llms.txt`](https://llmstxt.org) generation, per-page
`.md` equivalents, and a [mermaid](https://mermaid.js.org) diagram renderer.

## Why "agent-readable"

The site is *about* building for agents, so it is built to be read *by* agents:

- **Per-page Markdown.** Every page is also served as raw Markdown at a `.md` URL (e.g.
  `/platforms/aws.md`), so an agent can fetch the exact source of one page without scraping HTML.
- **Site-wide `llms.txt`.** `/llms.txt`, `/llms-full.txt`, and `/llms-small.txt` are generated at
  build time from the same content.
- **Installable skills.** The recommendations ship as `SKILL.md` files under `skills/`, generated
  from the same page frontmatter that drives the comparison tables, so they can never contradict
  the docs.

## Install the skills

The skills install into your coding agents via the [`aistacks`](./cli) CLI:

```sh
npx aistacks install      # pick which skills + which agents, then install
npx aistacks update       # refresh installed skills
npx aistacks uninstall    # remove them
```

It detects your configured agents (Claude Code, Cursor, Copilot, Gemini, Codex, Windsurf, and more),
installs as a per-agent copy or a shared symlink, and tracks what it installed so updates and
removals only touch AI Stacks skills. See [`cli/README.md`](./cli/README.md) for the full flags.

## Compose your stack

A guided composer turns the directory into an editable stack definition. After installing, ask your
agent to **"compose my agent stack"** (or run `/define-agent-stack`): it walks the 12 primitives,
recommends a provider for each (you confirm or override), and writes an owned block to your project's
`AGENTS.md`: a decision record, a build spec, and config every coding agent already reads. It's
editable and re-runnable (the YAML header is the source of truth), and the rest of your `AGENTS.md`
is never touched. Under the hood it uses `aistacks stack apply` / `aistacks stack show`; see
[`cli/README.md`](./cli/README.md#compose-your-stack).

## Single source of truth

Each provider page carries frontmatter with a 0–3 score per primitive. That frontmatter drives
**everything** else:

```
src/content/docs/**/*.mdx (frontmatter)
        │
        ├─► CoverageMap / SelfSufficiencyMatrix components (rendered tables)
        ├─► llms.txt / llms-full.txt (starlight-llms-txt)
        ├─► per-page .md equivalents (src/pages/[...slug].md.ts)
        └─► skills/ (scripts/generate-skills.ts → committed SKILL.md files)
```

Change a score on one page and the matrices, the machine-readable copies, and (after
`npm run generate:skills`) the skills all update from that one edit.

## Commands

| Command | Action |
| :------ | :----- |
| `npm install` | Install dependencies |
| `npm run dev` | Local dev server at `localhost:4321` |
| `npm run build` | Build the production site to `./dist/` (also emits `llms*.txt`, `.md`, Pagefind index) |
| `npm run preview` | Preview the production build locally |
| `npm run generate:skills` | Regenerate the `skills/` tree from page frontmatter + `data/use-cases.json` |
| `npm run check` | Type-check with `astro check` |
| `npm test` | Run the unit/property tests with Vitest |

## Project structure

```
src/
  content/docs/
    index.mdx                  Overview + executive summary
    primitives.mdx             The 12-primitive taxonomy
    platforms/*.mdx            15 end-to-end platform pages
    primitive-providers/*.mdx  16 canonical primitive-provider pages
    compare.mdx                Coverage map + self-sufficiency matrix + per-primitive picks
    use-cases/*.mdx            6 use-case stacks
    sources.mdx, changelog.mdx
  components/                  CoverageMap, SelfSufficiencyMatrix, LastVerified
  lib/                         scoring.ts (pure taxonomy helpers), skills.ts (pure skill builders)
  pages/[...slug].md.ts        Per-page raw-Markdown equivalents
scripts/generate-skills.ts     Skills generator (IO)
data/use-cases.json            Use-case archetype data
skills/                        Generated, committed SKILL.md files (3 families)
templates/provider.mdx         Provider page template (see CONTRIBUTING.md)
```

## Analytics

Google Analytics 4 is wired through [Partytown](https://partytown.builder.io) (so it runs in a web
worker and never blocks the main thread) but is **inert until you provide a measurement ID**. Copy
`.env.example` to `.env` and set `PUBLIC_GA_ID` to activate it. With no ID, nothing loads, which is
the local default.

## Deferred (not yet wired)

These come later (see the docs-site plan): domain registration (Cloudflare Registrar), hosting on
**Cloudflare Pages**, an **a14y.dev** agent-readability score gate, scheduled re-verification, and
**GitHub Actions** CI (build + link-check + a14y). The site is currently local-first.

## License

- **Code** (`src/`, `scripts/`, config): [Apache-2.0](./LICENSE).
- **Data** (`data/`, page frontmatter): [ODbL-1.0](./LICENSES/ODbL-1.0.txt): attribution + share-alike.
- **Written content** (`src/content/` prose, `skills/`): [CC-BY-SA-4.0](./LICENSES/CC-BY-SA-4.0.txt): attribution + share-alike.

The data and content are copyleft (share-alike): reuse freely with attribution, but a public
product built on the dataset must share its derivative database under the same terms. See
[`LICENSE-content`](./LICENSE-content) for details, attribution, and the commercial-use path.

See [CONTRIBUTING.md](./CONTRIBUTING.md) to propose a provider or fix the data.
