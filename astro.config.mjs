// @ts-check
import { defineConfig, fontProviders } from 'astro/config';
import starlight from '@astrojs/starlight';
import starlightLlmsTxt from 'starlight-llms-txt';
import mermaid from 'astro-mermaid';
import partytown from '@astrojs/partytown';

/**
 * GA4 is wired but inert until a measurement ID is provided. Set PUBLIC_GA_ID in
 * the environment (e.g. .env) to activate analytics; with no ID the head stays
 * empty and nothing loads locally. gtag is loaded through Partytown so it runs in
 * a web worker and never blocks the main thread (keeps the pages agent-legible).
 */
const GA_ID = process.env.PUBLIC_GA_ID;
const analyticsHead = GA_ID
  ? [
      {
        tag: /** @type {const} */ ('script'),
        attrs: {
          type: 'text/partytown',
          async: true,
          src: `https://www.googletagmanager.com/gtag/js?id=${GA_ID}`,
        },
      },
      {
        tag: /** @type {const} */ ('script'),
        attrs: { type: 'text/partytown' },
        content: `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${GA_ID}');`,
      },
    ]
  : [];

// https://astro.build/config
export default defineConfig({
  site: 'https://aistacks.dev',
  // Astro Fonts API: self-hosts + subsets + preloads the brand faces and adds
  // fallback metrics to avoid layout shift. Preload links are emitted from the
  // Starlight Head override (src/components/Head.astro).
  fonts: [
    {
      provider: fontProviders.fontsource(),
      name: 'Newsreader',
      cssVariable: '--font-newsreader',
      weights: ['400 600'],
      styles: ['normal', 'italic'],
      subsets: ['latin'],
      fallbacks: ['Georgia', 'serif'],
      display: 'swap',
    },
    {
      provider: fontProviders.fontsource(),
      name: 'IBM Plex Sans',
      cssVariable: '--font-plex-sans',
      weights: ['400 600'],
      styles: ['normal'],
      subsets: ['latin'],
      fallbacks: ['system-ui', 'sans-serif'],
      display: 'swap',
    },
    {
      provider: fontProviders.fontsource(),
      name: 'IBM Plex Mono',
      cssVariable: '--font-plex-mono',
      weights: ['400', '500', '600'],
      styles: ['normal'],
      subsets: ['latin'],
      fallbacks: ['monospace'],
      display: 'swap',
    },
  ],
  integrations: [
    // astro-mermaid must run before Starlight so it can transform ```mermaid
    // fences into client-rendered diagrams before expressive-code sees them.
    // autoTheme switches base light/dark; the brand-neutral node coloring is
    // applied as CSS over the rendered SVG in theme.css (so it adapts per theme).
    mermaid({ theme: 'default', autoTheme: true }),
    starlight({
      title: 'AI Stacks',
      description:
        'An open-source directory of the primitives, platforms, and canonical building blocks for production AI agents, built to be read by agents.',
      tagline: 'The agent-readable directory of cloud building blocks for AI agents.',
      social: [
        { icon: 'github', label: 'GitHub', href: 'https://github.com/timothyjordan/aistacks' },
      ],
      editLink: {
        baseUrl: 'https://github.com/timothyjordan/aistacks/edit/main/',
      },
      head: analyticsHead,
      customCss: ['./src/styles/theme.css'],
      components: {
        // Override Head to emit <Font preload> links for the brand faces.
        Head: './src/components/Head.astro',
        // Override SiteTitle to add the collapse/expand sidebar toggle to the header.
        SiteTitle: './src/components/SiteTitle.astro',
        // Always-on invite-only alpha banner (Starlight has no site-wide banner
        // config in this version, so we override the Banner component).
        Banner: './src/components/AlphaBanner.astro',
      },
      plugins: [starlightLlmsTxt()],
      sidebar: [
        {
          label: 'Start here',
          items: [
            { label: 'About AI Stacks', slug: 'about' },
            { label: 'The 12 primitives', slug: 'primitives' },
            { label: 'Install the skills', slug: 'skills' },
          ],
        },
        {
          label: 'Platforms',
          items: [{ autogenerate: { directory: 'platforms' } }],
        },
        {
          label: 'Canonical primitive providers',
          collapsed: true,
          items: [{ autogenerate: { directory: 'primitive-providers' } }],
        },
        {
          label: 'Compare',
          items: [{ label: 'Compare providers', slug: 'compare' }],
        },
        {
          label: 'Use-case stacks',
          items: [
            { label: 'Overview', slug: 'use-cases' },
            { autogenerate: { directory: 'use-cases' } },
          ],
        },
        {
          label: 'Reference',
          items: [
            { label: 'Glossary', slug: 'glossary' },
            { label: 'Sources', slug: 'sources' },
            { label: 'Changelog', slug: 'changelog' },
          ],
        },
      ],
    }),
    partytown({ config: { forward: ['dataLayer.push'] } }),
  ],
});
