# AI Stacks

An open-source, **agent-readable** directory mapping the primitives, platforms, and specialist
building blocks for production AI agents. It documents 15 end-to-end platforms and 16 specialist
primitive providers against a fixed **12-primitive taxonomy** using factual availability and
maturity states (no numeric ratings or leaderboards).

Built with [Astro](https://astro.build) + [Starlight](https://starlight.astro.build), with
[Pagefind](https://pagefind.app) search, [`llms.txt`](https://llmstxt.org) generation, per-page
`.md` equivalents, `Accept: text/markdown` content negotiation, and a
[mermaid](https://mermaid.js.org) diagram renderer.

## Why "agent-readable"

The site is *about* building for agents, so it is built to be read *by* agents:

- **Per-page Markdown.** Every page is also served as raw Markdown at a `.md` URL (for example,
  `/platforms/aws.md`), so an agent can fetch the exact source of one page without scraping HTML.
- **Content negotiation.** Sending `Accept: text/markdown` to any directory page URL returns its
  `.md` mirror directly with a canonical `Link` header and `Vary: Accept`.
- **Site-wide `llms.txt`.** `/llms.txt`, `/llms-full.txt`, `/llms-small.txt`, and `/sitemap.md`
  are generated at build time from the same content.

## Single source of truth

Each provider page carries frontmatter with a factual maturity state (`ga`, `partial`, `preview`, or
`none`) per primitive. That frontmatter drives **everything** else:

```text
src/content/docs/**/*.mdx (frontmatter)
        │
        ├─► CoverageMap component (alphabetical capability matrix)
        ├─► llms.txt / llms-full.txt (starlight-llms-txt)
        └─► per-page .md equivalents (src/pages/[...slug].md.ts)
```

Change a maturity state on one page and the matrix and machine-readable copies update from that one
edit.

## Commands

| Command | Action |
| :------ | :----- |
| `npm install` | Install dependencies |
| `npm run dev` | Local dev server at `localhost:4321` |
| `npm run build` | Build the production site to `./dist/` (also emits `llms*.txt`, `.md`, Pagefind index) |
| `npm run preview` | Preview the production build locally |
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
    platforms/*.mdx            15 end-to-end platform pages
    primitive-providers/*.mdx  16 specialist primitive-provider pages
    compare.mdx                Alphabetical capability matrix + per-primitive breakdown
    use-cases.mdx, use-cases/  Overview + 6 illustrative use-case architectures
    glossary.mdx, sources.mdx, changelog.mdx
  components/                  CoverageMap, LastVerified, Analytics, Head, landing/*
  lib/                         taxonomy.ts (pure taxonomy helpers), markdown.ts, analytics.ts
data/use-cases.json            Use-case archetype data
worker/                        Cloudflare Worker (www. redirect + Markdown content negotiation)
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

- **Code** (`src/`, `worker/`, config): [Apache-2.0](./LICENSE).
- **Data** (`data/`, page frontmatter): [ODbL-1.0](./LICENSES/ODbL-1.0.txt): attribution + share-alike.
- **Written content** (`src/content/` prose): [CC-BY-SA-4.0](./LICENSES/CC-BY-SA-4.0.txt): attribution + share-alike.

The data and content are copyleft (share-alike): reuse freely with attribution, but a public
product built on the dataset must share its derivative database under the same terms. See
[`LICENSE-content`](./LICENSE-content) for details and attribution.

See [CONTRIBUTING.md](./CONTRIBUTING.md) to propose a provider or fix the data.
