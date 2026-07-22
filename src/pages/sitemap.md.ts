/**
 * Markdown sitemap (`/sitemap.md`): the agent-readable companion to the XML
 * sitemap. Lists every directory page with a link to its rendered page and its
 * `.md` mirror, so an agent can discover and fetch the whole site as Markdown.
 */
import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';

export const GET: APIRoute = async () => {
  const docs = await getCollection('docs');
  const items = docs
    .map((e) => ({ slug: e.id, title: e.data.title }))
    .sort((a, b) => a.slug.localeCompare(b.slug));

  const lines = items.map((i) => `- [${i.title}](/${i.slug}/) ([Markdown](/${i.slug}.md))`);
  const md = [
    '# AI Stacks sitemap',
    '',
    '> Every page in the directory, with its Markdown mirror.',
    '',
    ...lines,
    '',
  ].join('\n');

  return new Response(md, {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
  });
};
