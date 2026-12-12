/**
 * Per-page Markdown equivalents. Every docs page is also served as raw Markdown
 * at a predictable `.md` URL (e.g. /platforms/aws.md), so an agent can fetch the
 * exact source of a single page without scraping rendered HTML. This is the
 * per-page complement to the site-wide llms.txt and llms-full.txt.
 */
import type { APIRoute, GetStaticPaths } from 'astro';
import { getCollection, type CollectionEntry } from 'astro:content';
import {
  PRIMITIVES,
  coverageSymbol,
  sortAlphabetically,
  shortName,
} from '../lib/taxonomy';

type DocsEntry = CollectionEntry<'docs'>;

export const getStaticPaths: GetStaticPaths = async () => {
  const docs = await getCollection('docs');
  return docs.map((entry) => ({
    params: { slug: entry.id },
    props: { entry, docs },
  }));
};

/**
 * Canonical text/Mermaid architecture representation emitted in `.md` mirrors
 * when a docs page embeds `<FunctionalDiagram />`. Keeps every primitive and
 * edge legible to agents reading `/primitives.md` without scraping SVG.
 */
const FUNCTIONAL_DIAGRAM_MARKDOWN = `\`\`\`mermaid
flowchart LR
    T["12 · Trigger"] -->|request| RT["2 · Runtime loop (plan -> call tool -> observe)"]
    RT <--> M["1 · Model · LLM"]
    RT --> TOOLS["3 · Tools · MCP"]
    TOOLS -->|runs untrusted code| SBX["5 · Sandbox"]
    RT <--> MEM["6 · Memory"]
    RT <--> RAG["7 · Knowledge · RAG"]
    RT -.->|pause · resume| DUR["4 · Durable execution"]
    RT -->|where it runs| DEP["11 · Deploy"]
    subgraph FOUND["Cross-cutting foundation (applies to every step above)"]
        ID["8 · Identity (auth, permissions, secrets)"]
        OBS["9 · Observability (traces, evals, cost)"]
        GR["10 · Guardrails (policy, PII, safety)"]
    end
    DEP -.-> FOUND
    DUR -.-> FOUND
    RAG -.-> FOUND
\`\`\``;

/** Render a Markdown Capability Matrix table for /compare.md so agents get the full data. */
function renderCapabilityMatrixMarkdown(
  docs: DocsEntry[],
  type: 'platform' | 'primitive',
  base: string,
): string {
  const providers = sortAlphabetically(
    docs
      .filter((e) => e.data.providerType === type)
      .map((e) => ({
        title: e.data.title,
        short: shortName(e.data.title),
        href: `${base}/${e.id}/`,
        primitives: e.data.primitives ?? {},
      })),
  );

  const header = `| Provider | ${PRIMITIVES.map((p) => p.short).join(' | ')} |`;
  const divider = `| --- | ${PRIMITIVES.map(() => ':---:').join(' | ')} |`;
  const rows = providers.map(
    (prov) =>
      `| [${prov.short}](${prov.href}) | ${PRIMITIVES.map((p) => coverageSymbol(prov.primitives[p.key])).join(' | ')} |`,
  );

  return [
    header,
    divider,
    ...rows,
    '',
    'Legend: `●` first-party GA · `◐` partial, preview, or partner · `○` not offered (bring your own) · sorted alphabetically.',
  ].join('\n');
}

/** Convert standalone multi-line or single-line <LinkCard ... /> blocks to plain Markdown links. */
function replaceLinkCards(body: string): string {
  return body.replace(/^<LinkCard\s([^>]*?)\/>/gm, (_match, attrs: string) => {
    const title = /title="([^"]*)"/.exec(attrs)?.[1] ?? 'Link';
    const href = /href="([^"]*)"/.exec(attrs)?.[1] ?? '';
    const desc = /description="([^"]*)"/.exec(attrs)?.[1] ?? '';
    const link = href ? `[${title}](${href})` : title;
    return desc ? `- **${link}:** ${desc}` : `- **${link}**`;
  });
}

/**
 * Strip MDX-only syntax and replace dynamic components with clean Markdown:
 * - expands `<FunctionalDiagram />` into its canonical Mermaid diagram;
 * - expands `<CoverageMap />` into the alphabetical Markdown capability matrix;
 * - converts standalone `<LinkCard ... />` blocks into Markdown links;
 * - strips `import ... from ...` lines and remaining standalone JSX tags.
 */
function toCleanMarkdown(body: string, docs: DocsEntry[], base: string): string {
  let out = replaceLinkCards(body);
  out = out.replace(/^<CoverageMap(?:\s+type="(platform|primitive)")?\s*\/>$/gm, (_m, type) =>
    renderCapabilityMatrixMarkdown(docs, type === 'primitive' ? 'primitive' : 'platform', base),
  );

  return out
    .split('\n')
    .flatMap((line) => {
      const trimmed = line.trim();
      if (/^import\s.+\sfrom\s.+;?$/.test(trimmed)) return [];
      if (/^<FunctionalDiagram(?:\s[^>]*)?\/>$/.test(trimmed)) {
        return [FUNCTIONAL_DIAGRAM_MARKDOWN];
      }
      if (/^<\/?[A-Z][A-Za-z0-9]*(\s[^>]*)?\/?>$/.test(trimmed)) return [];
      return [line];
    })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export const GET: APIRoute = ({ props, site }) => {
  const { entry, docs } = props as { entry: DocsEntry; docs: DocsEntry[] };
  const title = entry.data.title;
  const description = entry.data.description ?? '';
  const base = site?.href.replace(/\/$/, '') ?? 'https://aistacks.dev';
  const canonical = `${base}/${entry.id}/`;
  const lastUpdated = (
    entry.data.lastVerified ? new Date(entry.data.lastVerified) : new Date()
  )
    .toISOString()
    .slice(0, 10);

  // YAML frontmatter so agents get title/description/version/freshness/pricing up top.
  const fmLines = [
    '---',
    `title: ${JSON.stringify(title)}`,
    `description: ${JSON.stringify(description)}`,
    'doc_version: "1.0"',
    `last_updated: ${lastUpdated}`,
    `canonical: ${canonical}`,
  ];
  if (entry.data.pricingUrl) {
    fmLines.push(`pricing_url: ${entry.data.pricingUrl}`);
  }
  fmLines.push('---');
  const frontmatter = fmLines.join('\n');

  const body = toCleanMarkdown(entry.body ?? '', docs, base);
  const lede = description ? `> ${description}\n\n` : '';
  const markdown = `${frontmatter}\n\n# ${title}\n\n${lede}${body}\n\n## Sitemap\n\nEvery page, with its Markdown mirror: [/sitemap.md](/sitemap.md).\n`;

  return new Response(markdown, {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
  });
};
