// Cloudflare Worker entrypoint. The site is served as Workers Static Assets
// (dist/, via the ASSETS binding); this Worker runs first on every request
// (run_worker_first in wrangler.toml) to handle canonical host redirects
// (www. to apex) and agent-readable Markdown content negotiation.
import {
  apexRedirectLocation,
  resolveAssetPath,
  canonicalLinkHeader,
} from './routing.js';

// Serve a static asset with agent-readable Markdown support: content-negotiate
// to the .md mirror when the client asks for text/markdown, and attach a
// canonical Link header to any 200 .md response.
export async function serveAsset(url, request, env) {
  const servedPath = resolveAssetPath(url.pathname, request.headers.get('Accept'));
  const assetRequest =
    servedPath === url.pathname
      ? request
      : new Request(new URL(servedPath + url.search, url), request);

  const response = await env.ASSETS.fetch(assetRequest);

  if (response.status === 200) {
    const link = canonicalLinkHeader(servedPath, url);
    if (link) {
      const withCanonical = new Response(response.body, response);
      withCanonical.headers.set('Link', link);
      return withCanonical;
    }
  }
  return response;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Canonical host: 301 www.* to the apex before serving assets.
    const apex = apexRedirectLocation(url);
    if (apex) return Response.redirect(apex, 301);

    return serveAsset(url, request, env);
  },
};
