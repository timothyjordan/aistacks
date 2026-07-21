// Cloudflare Pages middleware: the invite-only alpha gate. Runs on every request
// at the edge before any static asset is served. When ALPHA_PASSWORD is set on
// the Pages project, unauthenticated requests get a branded interstitial; a
// correct password sets a cookie and lets the request through. When
// ALPHA_PASSWORD is unset (e.g. local dev or preview), the gate is a no-op.
//
// To remove the gate: delete this file and alpha-gate.js, and unset
// ALPHA_PASSWORD on the Pages project.
import {
  LOGIN_PATH,
  tokenFor,
  isAuthed,
  sessionCookie,
  interstitialHTML,
} from './alpha-gate.js';

const htmlResponse = (body, status) =>
  new Response(body, {
    status,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });

export async function onRequest(context) {
  const { request, env, next } = context;
  const password = env.ALPHA_PASSWORD;

  // Gate disabled when no password is configured.
  if (!password) return next();

  const token = await tokenFor(password);

  // Already authenticated: let the request through to the site.
  if (isAuthed(request.headers.get('Cookie'), token)) return next();

  const url = new URL(request.url);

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
}
