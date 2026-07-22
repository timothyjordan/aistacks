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
  isAuthed,
  sessionCookie,
  interstitialHTML,
  apexRedirectLocation,
} from './alpha-gate.js';

const htmlResponse = (body, status) =>
  new Response(body, {
    status,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });

// Serve a static asset with agent-readable Markdown niceties: content-negotiate
// to the .md mirror when the client asks for text/markdown, and attach a
// canonical Link header to any .md response.
async function serveAsset(url, request, env) {
  const wantsMarkdown = /text\/markdown/i.test(request.headers.get('Accept') || '');
  const isPage = url.pathname.endsWith('/') && url.pathname !== '/';
  let servedPath = url.pathname;
  let assetRequest = request;

  if (wantsMarkdown && isPage) {
    servedPath = `${url.pathname.replace(/\/$/, '')}.md`;
    assetRequest = new Request(new URL(servedPath + url.search, url), request);
  }

  const response = await env.ASSETS.fetch(assetRequest);

  if (servedPath.endsWith('.md') && response.status === 200) {
    const canonical = new URL(servedPath.replace(/\.md$/, '/'), url).href;
    const withCanonical = new Response(response.body, response);
    withCanonical.headers.set('Link', `<${canonical}>; rel="canonical"`);
    return withCanonical;
  }
  return response;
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
    if (isAuthed(request.headers.get('Cookie'), token)) return serveAsset(url, request, env);

    // Login submission from the interstitial form.
    if (request.method === 'POST' && url.pathname === LOGIN_PATH) {
      const form = await request.formData();
      if (form.get('password') === password) {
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
