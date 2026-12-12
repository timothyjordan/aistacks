// Pure, testable routing helpers for the AI Stacks Cloudflare Worker.
// Kept separate from the Worker entrypoint (index.js) so host canonicalization
// and Markdown content negotiation can be unit-tested without a Workers runtime.

/**
 * If the request host is a `www.` subdomain, return the apex URL to 301-redirect
 * to (host with the leading `www.` stripped, path and query preserved); otherwise
 * null. Keeps `www.aistacks.dev` canonicalizing to `aistacks.dev`.
 */
export function apexRedirectLocation(url) {
  const u = url instanceof URL ? new URL(url.href) : new URL(url);
  if (!u.hostname.startsWith('www.')) return null;
  u.hostname = u.hostname.slice(4);
  return u.toString();
}

/** True when the Accept header asks for `text/markdown`. */
export function wantsMarkdown(acceptHeader) {
  return /text\/markdown/i.test(acceptHeader || '');
}

/**
 * Resolve the static asset pathname to fetch. When a client sends
 * `Accept: text/markdown` for a non-root page path ending in `/`, rewrite to
 * its `.md` mirror (for example, `/platforms/aws/` to `/platforms/aws.md`).
 * Otherwise return the pathname unchanged.
 */
export function resolveAssetPath(pathname, acceptHeader) {
  const isPage = pathname.endsWith('/') && pathname !== '/';
  if (wantsMarkdown(acceptHeader) && isPage) {
    return `${pathname.replace(/\/$/, '')}.md`;
  }
  return pathname;
}

/**
 * Build the `Link` header pointing a served `.md` response back to its canonical
 * HTML page URL, or return null for non-Markdown paths.
 */
export function canonicalLinkHeader(servedPath, requestUrl) {
  if (!servedPath.endsWith('.md')) return null;
  const canonical = new URL(servedPath.replace(/\.md$/, '/'), requestUrl).href;
  return `<${canonical}>; rel="canonical"`;
}
