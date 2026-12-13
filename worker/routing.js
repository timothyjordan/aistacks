// Pure, testable routing helpers for the AI Stacks Cloudflare Worker.
// Kept separate from the Worker entrypoint (index.js) so host canonicalization
// and Markdown content negotiation can be unit-tested without a Workers runtime.

/**
 * If the request host is a `www.` subdomain, return the apex URL to 301-redirect
 * to (host with the leading `www.` stripped, path and query preserved); otherwise
 * null. Keeps `www.aistacks.dev` canonicalizing to `aistacks.dev`. Never mutates
 * a caller-supplied URL instance.
 */
export function apexRedirectLocation(url) {
  const u = new URL(url instanceof URL ? url.href : url);
  if (!u.hostname.startsWith('www.') || u.hostname.length <= 4) return null;
  u.hostname = u.hostname.slice(4);
  return u.toString();
}

const RETIRED_PATH_REDIRECTS = {
  '/skills': '/about/',
  '/skills/': '/about/',
  '/skills.md': '/about.md',
};

/**
 * If the request pathname matches a retired public URL (such as `/skills/`),
 * return the replacement URL on the same origin for a 301 redirect; otherwise
 * null. Never mutates a caller-supplied URL instance.
 */
export function retiredPathRedirectLocation(url) {
  const u = new URL(url instanceof URL ? url.href : url);
  const target = RETIRED_PATH_REDIRECTS[u.pathname];
  if (!target) return null;
  u.pathname = target;
  return u.toString();
}

/**
 * True when an Accept header explicitly requests `text/markdown` with a
 * non-zero quality weight (q > 0). Rejects `text/markdown;q=0` and malformed q.
 */
export function acceptsMarkdown(acceptHeader) {
  if (typeof acceptHeader !== 'string' || !acceptHeader) return false;
  for (const rawRange of acceptHeader.split(',')) {
    const parts = rawRange.split(';').map((p) => p.trim());
    if (parts[0].toLowerCase() !== 'text/markdown') continue;
    let q = 1;
    let valid = true;
    for (const param of parts.slice(1)) {
      if (!/^q\s*=/i.test(param)) continue;
      const match = /^q\s*=\s*(?:0(?:\.\d{0,3})?|1(?:\.0{0,3})?)$/i.exec(param);
      if (!match) {
        valid = false;
        break;
      }
      q = Number(param.slice(param.indexOf('=') + 1).trim());
    }
    if (valid && q > 0) return true;
  }
  return false;
}

/** Append a token to a Vary header without duplicating existing values. */
export function appendVary(headers, token) {
  const existing = headers.get('Vary');
  if (!existing) {
    headers.set('Vary', token);
    return;
  }
  const values = existing
    .split(',')
    .map((v) => v.trim().toLowerCase())
    .filter(Boolean);
  if (values.includes('*') || values.includes(token.toLowerCase())) return;
  headers.set('Vary', `${existing}, ${token}`);
}

/**
 * Build the `Link` header pointing a served `.md` response back to its canonical
 * HTML page URL (stripping query and hash), or return null for non-Markdown paths.
 */
export function canonicalLinkHeader(servedPath, requestUrl) {
  if (!servedPath.endsWith('.md')) return null;
  const canonicalUrl = new URL(requestUrl instanceof URL ? requestUrl.href : requestUrl);
  canonicalUrl.pathname = servedPath.replace(/\.md$/, '/');
  canonicalUrl.search = '';
  canonicalUrl.hash = '';
  return `<${canonicalUrl.href}>; rel="canonical"`;
}
