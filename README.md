# AI Stacks

> **Status: invite-only alpha.** The repository is private and the site is password-gated while we
> refine it. Public launch is a later, separate step.

An open-source, **agent-readable** directory mapping the primitives, platforms, and specialist
building blocks for production AI agents. It documents 15 end-to-end platforms and 16 specialist
primitive providers against a fixed **12-primitive taxonomy** using factual availability and
maturity states (no numeric ratings or leaderboards), then ships the directory as both rendered
docs and installable, scoped **agent skills**.

Built with [Astro](https://astro.build) + [Starlight](https://starlight.astro.build), with
[Pagefind](https://pagefind.app) search, [`llms.txt`](https://llmstxt.org) generation, per-page
`.md` equivalents, and a [mermaid](https://mermaid.js.org) diagram renderer.

## Why "agent-readable"

The site is *about* building for agents, so it is built to be read *by* agents:

- **Per-page Markdown.** Every page is also served as raw Markdown at a `.md` URL (e.g.
  `/platforms/aws.md`), so an agent can fetch the exact source of one page without scraping HTML.
- **Site-wide `llms.txt`.** `/llms.txt`, `/llms-full.txt`, and `/llms-small.txt` are generated at
  build time from the same content.
- **Installable skills.** The directory ships as `SKILL.md` files under `skills/` (with a
  standalone Apache-2.0 [`skills/LICENSE`](./skills/LICENSE)), generated from the same page
  frontmatter that drives the capability matrix, so skills stay aligned with the docs.

## Install the skills

Requires **Node.js 22+**. Install the skills into your coding agents with the [`aistacks`](./cli)
CLI (a thin wrapper delegating to `npx skills`) or with `npx skills` directly:

```sh
npx aistacks install      # delegates to npx skills add timothyjordan/aistacks
npx aistacks update       # delegates to npx skills update
npx aistacks uninstall    # delegates to npx skills remove
```

Or run `npx skills` directly against the flat `skills/` directory and root plugin manifests:

```sh
npx skills add timothyjordan/aistacks
```

`aistacks install`, `update`, and `uninstall` delegate to `npx skills` with scope (`-g`/`--global`,
or `--local` which omits `--global` and forwards `--project` on `update`), `-a`/`--agent`,
`-y`/`--yes`, and `install`-only flags (`--source`, `--copy`, `--all`, `--list`), while rejecting
`uninstall --all` and wildcard `*` targets for safety. See [`cli/README.md`](./cli/README.md) for
the full flags.

## Compose your stack

A guided composer turns the directory into an editable stack definition using Three-Tier Progressive
Disclosure. After installing `define-agent-stack`, invoke `/define-agent-stack` or ask your agent
to **"compose my agent stack"**: it walks the 12 primitives, shows directory options and
trade-offs neutrally so you choose or skip each slot, and writes the full decision record, build
spec, and YAML config to `.agents/references/agent-stack.md` (Tier 3) plus a compact 6-line pointer
block to `AGENTS.md` (Tier 1). When `AGENTS.md` contains a `<!-- reporig:start -->` fence, the
pointer is placed above `<!-- reporig:start -->` so `reporig` updates never overwrite it.

It is editable and re-runnable (the YAML header in `.agents/references/agent-stack.md` is the
source of truth), and the rest of your `AGENTS.md` is never touched. Under the hood it uses
`aistacks stack apply` / `aistacks stack show` (pass `--inline` for single-file `AGENTS.md` output
or `--no-agents-md` to write only Tier 3); see [`cli/README.md`](./cli/README.md#compose-your-stack).

## Single source of truth

Each provider page carries frontmatter with a factual maturity state (`ga`, `partial`, `preview`, or
`none`) per primitive. That frontmatter drives **everything** else:

```text
src/content/docs/**/*.mdx (frontmatter)
        │
        ├─► CoverageMap component (alphabetical capability matrix)
        ├─► llms.txt / llms-full.txt (starlight-llms-txt)
        ├─► per-page .md equivalents (src/pages/[...slug].md.ts)
        └─► skills/ + manifests (scripts/generate-skills.ts → committed SKILL.md files)
```

Change a maturity state on one page and the matrix, the machine-readable copies, and (after
`npm run generate:skills`) the skills all update from that one edit.

## Commands

| Command | Action |
| :------ | :----- |
| `npm install` | Install dependencies |
| `npm run dev` | Local dev server at `localhost:4321` |
| `npm run build` | Build the production site to `./dist/` (also emits `llms*.txt`, `.md`, Pagefind index) |
| `npm run preview` | Preview the production build locally |
| `npm run generate:skills` | Regenerate `skills/` (plus `skills/LICENSE`, `plugin.json`, and `.claude-plugin/*.json`) from page frontmatter, `data/use-cases.json`, and `static-skills/` |
| `npm run check` | Type-check with `astro check` |
| `npm test` | Run the unit/property tests with Vitest |
| `npm run test:e2e` | Run the Playwright end-to-end test suite |
| `npm run test:links` | Check links in the built site under `./dist/` |
| `npm run test:a14y` | Serve the built site via Wrangler and run the a14y agent-readability gate |

## Project structure

```text
src/
  pages/
    index.astro                Custom landing page
    [...slug].md.ts            Per-page raw-Markdown equivalents
    sitemap.md.ts              Markdown sitemap
  content/docs/
    about.mdx                  About, methodology, and open-source licensing
    primitives.mdx             The 12-primitive taxonomy
    skills.mdx                 Skills installer and stack composer guide
    platforms/*.mdx            15 end-to-end platform pages
    primitive-providers/*.mdx  16 specialist primitive-provider pages
    compare.mdx                Alphabetical capability matrix + per-primitive breakdown
    use-cases.mdx, use-cases/  Overview + 6 illustrative use-case architectures
    glossary.mdx, sources.mdx, changelog.mdx
  components/                  CoverageMap, LastVerified, Analytics, Head, landing/*
  lib/                         taxonomy.ts (pure taxonomy helpers), skills.ts (pure skill builders)
cli/                           The `aistacks` CLI package (`npx skills` shim + `stack apply/show`)
static-skills/                 Hand-authored skills copied into `skills/` on generation
scripts/generate-skills.ts     Skills and plugin-manifest generator (IO)
data/use-cases.json            Use-case archetype data
skills/                        27 flat SKILL.md directories (3 families) + Apache-2.0 `skills/LICENSE`
plugin.json                    Root plugin manifest (`name: "aistacks"`)
.claude-plugin/                Plugin (`plugin.json`) and marketplace (`marketplace.json`, `source: "./"`) manifests
templates/provider.mdx         Provider page template (see CONTRIBUTING.md)
```

## Analytics

Google Analytics 4 is wired with the standard async Google tag (`gtag.js`) via
`src/components/Analytics.astro` and is **inert until you provide a measurement ID**. Copy
`.env.example` to `.env` and set `PUBLIC_GA_ID` (for example, `G-...`) to activate it. With no ID,
nothing loads, which is the local default.

## Maintenance

AI Stacks is an **alpha** project maintained on a best-effort basis. Issues and pull requests are
reviewed intermittently. Data changes require primary-source citations and DCO sign-off
(`git commit -s`); see [CONTRIBUTING.md](./CONTRIBUTING.md) before opening a PR.

## License

- **Code and skills** (`src/`, `scripts/`, `cli/`, `static-skills/`, `skills/`, config): [Apache-2.0](./LICENSE) (with standalone [`skills/LICENSE`](./skills/LICENSE)).
- **Data** (`data/`, page frontmatter): [ODbL-1.0](./LICENSES/ODbL-1.0.txt): attribution + share-alike.
- **Written content** (`src/content/` prose): [CC-BY-SA-4.0](./LICENSES/CC-BY-SA-4.0.txt): attribution + share-alike.

The data and content are copyleft (share-alike): reuse freely with attribution, but a public
product built on the dataset must share its derivative database under the same terms. See
[`LICENSE-content`](./LICENSE-content) for details and attribution.

See [CONTRIBUTING.md](./CONTRIBUTING.md) to propose a provider or fix the data.
