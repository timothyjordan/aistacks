// Pure, testable helpers for the invite-only alpha gate. Kept separate from the
// Worker entry (index.js) so the auth logic can be unit-tested without a Workers
// runtime. This is a soft gate for a private preview, not a security boundary:
// a single shared password, checked in the Cloudflare Worker.
//
// To remove the gate entirely: delete this file and index.js, drop `main` and
// `run_worker_first` from wrangler.toml, and unset ALPHA_PASSWORD on the Worker.

export const COOKIE_NAME = 'aistacks_alpha';
export const LOGIN_PATH = '/__alpha/login';
// 30 days, in seconds.
export const COOKIE_MAX_AGE = 60 * 60 * 24 * 30;

/**
 * SHA-256 hex of the shared password (namespaced), used as the cookie value so
 * the raw password is never stored client-side. Uses Web Crypto, which is
 * available both in the Workers runtime and in Node 20+.
 */
export async function tokenFor(password) {
  const data = new TextEncoder().encode(`aistacks-alpha:${password}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Constant-time string comparison over UTF-8 bytes so token/password checks do
 * not short-circuit on the first mismatching byte.
 */
export function constantTimeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  const len = Math.max(ab.length, bb.length);
  let diff = ab.length ^ bb.length;
  for (let i = 0; i < len; i++) {
    diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
  }
  return diff === 0;
}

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

/**
 * Parse a Cookie header into a null-prototype map. Returns an empty map for a
 * missing header and falls back to raw values if percent-decoding fails so a
 * malformed sibling cookie cannot throw URIError and crash the Worker.
 */
export function parseCookies(header) {
  const out = Object.create(null);
  if (typeof header !== 'string' || !header) return out;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    const name = part.slice(0, eq).trim();
    if (!name) continue;
    const rawValue = part.slice(eq + 1).trim();
    try {
      out[name] = decodeURIComponent(rawValue);
    } catch {
      out[name] = rawValue;
    }
  }
  return out;
}

/** True when the request's cookies carry the expected alpha token. */
export function isAuthed(cookieHeader, token) {
  if (typeof token !== 'string' || !token) return false;
  const cookies = parseCookies(cookieHeader);
  const actual = Object.prototype.hasOwnProperty.call(cookies, COOKIE_NAME)
    ? cookies[COOKIE_NAME]
    : undefined;
  return typeof actual === 'string' && constantTimeEqual(actual, token);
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

/** The Set-Cookie value that grants access for COOKIE_MAX_AGE. */
export function sessionCookie(token) {
  return `${COOKIE_NAME}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${COOKIE_MAX_AGE}`;
}

/**
 * The branded interstitial page. Self-contained (inline CSS, no external assets)
 * so it renders before any site asset is allowed through the gate. Theme-aware
 * via prefers-color-scheme.
 */
export function interstitialHTML({ error = false } = {}) {
  const note = error
    ? '<p class="err">That password did not match. Try again.</p>'
    : '<p class="sub">This preview is private while we verify the directory. Enter the access password to continue.</p>';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex, nofollow" />
<title>AI Stacks: invite-only alpha</title>
<style>
  :root { color-scheme: light dark; --bg:#fbfaf8; --ink:#1a1a19; --muted:#6b6b66; --line:#e6e3dd; --accent:#2f7d5b; --field:#fff; }
  @media (prefers-color-scheme: dark) { :root { --bg:#161615; --ink:#f2f0ea; --muted:#a4a29a; --line:#2c2b28; --accent:#57b088; --field:#1f1e1c; } }
  * { box-sizing: border-box; }
  body { margin:0; min-height:100vh; display:grid; place-items:center; background:var(--bg); color:var(--ink);
    font:16px/1.5 ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; padding:1.5rem; }
  .card { width:100%; max-width:26rem; border:1px solid var(--line); border-radius:12px; padding:2rem; background:var(--field); }
  .brand { font:600 1.35rem/1.2 ui-serif, Georgia, "Times New Roman", serif; margin:0 0 .25rem; }
  .tag { font-size:.72rem; letter-spacing:.08em; text-transform:uppercase; color:var(--accent); font-weight:600; margin:0 0 1.25rem; }
  h1 { font-size:1.05rem; margin:0 0 .5rem; }
  .sub, .err { color:var(--muted); font-size:.92rem; margin:0 0 1.25rem; }
  .err { color:#c0392b; }
  @media (prefers-color-scheme: dark) { .err { color:#e88; } }
  label { display:block; font-size:.8rem; color:var(--muted); margin:0 0 .35rem; }
  input { width:100%; padding:.6rem .7rem; font-size:1rem; border:1px solid var(--line); border-radius:8px; background:var(--bg); color:var(--ink); }
  button { margin-top:.9rem; width:100%; padding:.65rem; font-size:.95rem; font-weight:600; border:0; border-radius:8px; background:var(--accent); color:#fff; cursor:pointer; }
  button:hover { filter:brightness(1.05); }
  .foot { margin-top:1.25rem; font-size:.8rem; color:var(--muted); }
</style>
</head>
<body>
  <main class="card">
    <p class="brand">AI Stacks</p>
    <p class="tag">Invite-only alpha</p>
    <h1>Access required</h1>
    ${note}
    <form method="POST" action="${LOGIN_PATH}">
      <label for="password">Access password</label>
      <input id="password" name="password" type="password" autocomplete="current-password" autofocus required />
      <button type="submit">Enter</button>
    </form>
    <p class="foot">The agent-readable directory of cloud building blocks for AI agents.</p>
  </main>
</body>
</html>`;
}
