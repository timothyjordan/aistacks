/**
 * Per-page Markdown equivalents. Every docs page is also served as raw Markdown
 * at a predictable `.md` URL (e.g. /platforms/aws.md), so an agent can fetch the
 * exact source of a single page without scraping rendered HTML. This is the
 * per-page complement to the site-wide llms.txt and llms-full.txt.
 */
import type { APIRoute, GetStaticPaths } from 'astro';
import { getCollection, type CollectionEntry } from 'astro:content';
import { toCleanMarkdown } from '../lib/markdown';

type DocsEntry = CollectionEntry<'docs'>;

export const getStaticPaths: GetStaticPaths = async () => {
  const docs = await getCollection('docs');
  return docs.map((entry) => ({
    params: { slug: entry.id },
    props: { entry, docs },
  }));
};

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
