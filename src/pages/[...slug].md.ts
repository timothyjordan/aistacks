/**
 * Per-page Markdown equivalents. Every docs page is also served as raw Markdown
 * at a predictable `.md` URL (e.g. /platforms/aws.md), so an agent can fetch the
 * exact source of a single page without scraping rendered HTML. This is the
 * per-page complement to the site-wide llms.txt / llms-full.txt.
 */
import type { APIRoute, GetStaticPaths } from 'astro';
import { getCollection } from 'astro:content';

export const getStaticPaths: GetStaticPaths = async () => {
  const docs = await getCollection('docs');
  return docs.map((entry) => ({
    params: { slug: entry.id },
    props: { entry },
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

/**
 * Strip MDX-only syntax so the output is clean Markdown an agent can read:
 * `import ... from ...` lines and standalone JSX component tags (e.g.
 * `<LastVerified ... />`). `<FunctionalDiagram />` is expanded to its canonical
 * Mermaid representation so agents keep the architecture relationships.
 */
function toCleanMarkdown(body: string): string {
  return body
    .split('\n')
    .flatMap((line) => {
      const trimmed = line.trim();
      if (/^import\s.+\sfrom\s.+;?$/.test(trimmed)) return [];
      if (/^<FunctionalDiagram(?:\s[^>]*)?\/>$/.test(trimmed)) {
        return [FUNCTIONAL_DIAGRAM_MARKDOWN];
      }
      // Standalone component tags: <Comp/>, <Comp ...>, </Comp> (capitalized).
      if (/^<\/?[A-Z][A-Za-z0-9]*(\s[^>]*)?\/?>$/.test(trimmed)) return [];
      return [line];
    })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export const GET: APIRoute = ({ props, site }) => {
  const { entry } = props as { entry: Awaited<ReturnType<typeof getCollection>>[number] };
  const title = entry.data.title;
  const description = entry.data.description ?? '';
  const base = site?.href.replace(/\/$/, '') ?? 'https://aistacks.dev';
  const canonical = `${base}/${entry.id}/`;
  const lastUpdated = (
    entry.data.lastVerified ? new Date(entry.data.lastVerified) : new Date()
  )
    .toISOString()
    .slice(0, 10);

  // YAML frontmatter so agents get title/description/version/freshness up top.
  const frontmatter = [
    '---',
    `title: ${JSON.stringify(title)}`,
    `description: ${JSON.stringify(description)}`,
    'doc_version: "1.0"',
    `last_updated: ${lastUpdated}`,
    `canonical: ${canonical}`,
    '---',
  ].join('\n');

  const body = toCleanMarkdown(entry.body ?? '');
  const lede = description ? `> ${description}\n\n` : '';
  const markdown = `${frontmatter}\n\n# ${title}\n\n${lede}${body}\n\n## Sitemap\n\nEvery page, with its Markdown mirror: [/sitemap.md](/sitemap.md).\n`;

  return new Response(markdown, {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
  });
};
