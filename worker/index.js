// Cloudflare Worker entrypoint. The site is served as Workers Static Assets
// (dist/, via the ASSETS binding); this Worker runs first on every request
// (run_worker_first in wrangler.toml) to handle canonical host redirects
// (www. to apex) and agent-readable Markdown content negotiation.
import {
  apexRedirectLocation,
  retiredPathRedirectLocation,
  acceptsMarkdown,
  appendVary,
  canonicalLinkHeader,
} from './routing.js';

// Serve a static asset with agent-readable Markdown support: content-negotiate
// to the .md mirror when the client asks for text/markdown (falling back to
// HTML if no .md mirror exists), attach Vary: Accept on negotiable pages, and
// attach a canonical Link header to any 200 .md response.
async function serveAsset(url, request, env) {
  const isReadMethod = request.method === 'GET' || request.method === 'HEAD';
  const wantsMarkdown = isReadMethod && acceptsMarkdown(request.headers.get('Accept'));
  const trimmedPath = url.pathname.replace(/\/+$/, '');
  const isPage = url.pathname.endsWith('/') && trimmedPath.length > 0;
  let servedPath = url.pathname;
  let response;

  if (wantsMarkdown && isPage) {
    const mdPath = `${trimmedPath}.md`;
    const mdUrl = new URL(url.href);
    mdUrl.pathname = mdPath;
    const mdRequest = new Request(mdUrl, request);
    const mdResponse = await env.ASSETS.fetch(mdRequest);
    if (mdResponse.status === 404) {
      await mdResponse.body?.cancel();
      response = await env.ASSETS.fetch(request);
    } else {
      servedPath = mdPath;
      response = mdResponse;
    }
  } else {
    response = await env.ASSETS.fetch(request);
  }

  const canonicalLink = response.status === 200 ? canonicalLinkHeader(servedPath, url) : null;
  const needsVary = isPage;

  if (!canonicalLink && !needsVary) return response;

  const out = new Response(response.body, response);
  if (canonicalLink) {
    out.headers.set('Link', canonicalLink);
  }
  if (needsVary) {
    appendVary(out.headers, 'Accept');
  }
  return out;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Canonical host: 301 www.* to the apex before serving assets.
    const apex = apexRedirectLocation(url);
    if (apex) return Response.redirect(apex, 301);

    // Retired routes: 301 former public paths (such as /skills/) to live equivalents.
    const retired = retiredPathRedirectLocation(url);
    if (retired) return Response.redirect(retired, 301);

    return serveAsset(url, request, env);
  },
};
