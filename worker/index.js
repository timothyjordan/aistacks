// Cloudflare Worker entrypoint. The site is served as Workers Static Assets
// (dist/, via the ASSETS binding); this Worker runs first on every request
// (run_worker_first in wrangler.toml) to enforce the invite-only alpha gate.
// When ALPHA_PASSWORD is set, unauthenticated requests get a branded interstitial;
// a correct password sets a cookie and the request falls through to the assets.
// When ALPHA_PASSWORD is unset (local dev or preview), the gate is a no-op.
//
// To remove the gate: delete this file and alpha-gate.js, drop `main` and
// `run_worker_first` from wrangler.toml, and unset ALPHA_PASSWORD on the Worker.
import {
  LOGIN_PATH,
  tokenFor,
  constantTimeEqual,
  isAuthed,
  sessionCookie,
  interstitialHTML,
  apexRedirectLocation,
  acceptsMarkdown,
  appendVary,
} from './alpha-gate.js';

const htmlResponse = (body, status) =>
  new Response(body, {
    status,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });

// Serve a static asset with agent-readable Markdown niceties: content-negotiate
// to the .md mirror when the client asks for text/markdown (falling back to HTML
// if no .md mirror exists), attach Vary: Accept on negotiable pages, and attach
// a canonical Link header to any .md response.
async function serveAsset(url, request, env, { gated = false } = {}) {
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

  const needsCanonical = servedPath.endsWith('.md') && response.status === 200;
  const needsVary = isPage;
  const needsNoStore = gated;

  if (!needsCanonical && !needsVary && !needsNoStore) return response;

  const out = new Response(response.body, response);
  if (needsCanonical) {
    const canonicalUrl = new URL(url.href);
    canonicalUrl.pathname = servedPath.replace(/\.md$/, '/');
    canonicalUrl.search = '';
    canonicalUrl.hash = '';
    out.headers.set('Link', `<${canonicalUrl.href}>; rel="canonical"`);
  }
  if (needsVary) {
    appendVary(out.headers, 'Accept');
  }
  if (needsNoStore) {
    out.headers.set('Cache-Control', 'private, no-store');
  }
  return out;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Canonical host: 301 www.* to the apex, before the gate or asset serving.
    const apex = apexRedirectLocation(url);
    if (apex) return Response.redirect(apex, 301);

    const password = env.ALPHA_PASSWORD;

    // Gate disabled when no password is configured: serve the asset directly.
    if (!password) return serveAsset(url, request, env);

    const token = await tokenFor(password);

    // Already authenticated: fall through to the static site.
    if (isAuthed(request.headers.get('Cookie'), token)) {
      return serveAsset(url, request, env, { gated: true });
    }

    // Login submission from the interstitial form.
    if (request.method === 'POST' && url.pathname === LOGIN_PATH) {
      let form;
      try {
        form = await request.formData();
      } catch {
        return htmlResponse(interstitialHTML({ error: true }), 400);
      }
      const submitted = form.get('password');
      if (typeof submitted === 'string' && constantTimeEqual(await tokenFor(submitted), token)) {
        const headers = new Headers({ Location: '/', 'Cache-Control': 'no-store' });
        headers.append('Set-Cookie', sessionCookie(token));
        return new Response(null, { status: 303, headers });
      }
      return htmlResponse(interstitialHTML({ error: true }), 401);
    }

    // Everything else: show the interstitial.
    return htmlResponse(interstitialHTML(), 401);
  },
};
