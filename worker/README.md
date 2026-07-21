# Worker: invite-only alpha gate

The site is a static Astro build served as **Cloudflare Workers Static Assets**
(`dist/`, via the `ASSETS` binding in `wrangler.toml`). `index.js` is the Worker
entrypoint. Because `wrangler.toml` sets `run_worker_first = true`, this Worker
runs on every request and gates the whole site behind a single shared password
while AI Stacks is in private alpha. The auth logic lives in `alpha-gate.js`
(pure, unit-tested in `tests/alpha-gate.test.ts`).

**How it behaves**

- If the `ALPHA_PASSWORD` variable is **unset** on the Worker, the gate is a
  no-op: the Worker immediately serves the asset (`env.ASSETS.fetch(request)`).
  This is the local-dev and preview default.
- If `ALPHA_PASSWORD` is **set**, an unauthenticated request gets a branded
  "invite-only alpha" interstitial. Submitting the correct password sets an
  `HttpOnly; Secure; SameSite=Lax` cookie (a SHA-256 token of the password, never
  the raw password) that grants access for 30 days; the request then falls
  through to the static site.

This is a soft gate for a private preview, not a security boundary.

**Enable it (production)**

Set the variable on the Worker (dashboard, or `wrangler secret put
ALPHA_PASSWORD`), then redeploy.

**Test it locally**

Put `ALPHA_PASSWORD=<something>` in an uncommitted `.dev.vars`, then
`npm run build && npm run worker:dev`.

**Billing note**

`run_worker_first` means every request invokes the Worker (billed as a Worker
request) rather than a free static-asset request, which is fine at alpha volume.
Removing the gate (below) returns the site to free, unlimited static serving.

**Remove the gate entirely**

Delete `worker/index.js` and `worker/alpha-gate.js`, drop `main` and
`run_worker_first` from `wrangler.toml`, and unset `ALPHA_PASSWORD` on the Worker.
The site then serves as pure static assets.
