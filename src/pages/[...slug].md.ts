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
 * Strip MDX-only syntax so the output is clean Markdown an agent can read:
 * `import ... from ...` lines and standalone JSX component tags (e.g.
 * `<LastVerified ... />`). Inline Markdown and prose are preserved.
 */
function toCleanMarkdown(body: string): string {
  return body
    .split('\n')
    .filter((line) => {
      const trimmed = line.trim();
      if (/^import\s.+\sfrom\s.+;?$/.test(trimmed)) return false;
      // Standalone component tags: <Comp/>, <Comp ...>, </Comp> (capitalized).
      if (/^<\/?[A-Z][A-Za-z0-9]*(\s[^>]*)?\/?>$/.test(trimmed)) return false;
      return true;
    })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export const GET: APIRoute = ({ props }) => {
  const { entry } = props as { entry: Awaited<ReturnType<typeof getCollection>>[number] };
  const title = entry.data.title;
  const description = entry.data.description ? `\n\n> ${entry.data.description}` : '';
  const body = toCleanMarkdown(entry.body ?? '');
  const markdown = `# ${title}${description}\n\n${body}\n`;

  return new Response(markdown, {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
  });
};
