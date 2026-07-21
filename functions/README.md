# Cloudflare Pages Functions

## Invite-only alpha gate

`_middleware.js` runs on every request at the Cloudflare edge and gates the whole
site behind a single shared password while AI Stacks is in private alpha. The auth
logic lives in `alpha-gate.js` (pure, unit-tested in `tests/alpha-gate.test.ts`).

**How it behaves**

- If the `ALPHA_PASSWORD` variable is **unset** on the Pages project, the gate is a
  no-op and the site serves normally. This is the local-dev and preview default.
- If `ALPHA_PASSWORD` is **set**, an unauthenticated request gets a branded
  "invite-only alpha" interstitial. Submitting the correct password sets an
  `HttpOnly; Secure; SameSite=Lax` cookie (a SHA-256 token of the password, never
  the raw password) that grants access for 30 days.

This is a soft gate for a private preview, not a security boundary.

**Enable it (production)**

Set the variable on the Pages project (dashboard, or `wrangler pages secret put
ALPHA_PASSWORD`), then redeploy.

**Test it locally**

Put `ALPHA_PASSWORD=<something>` in an uncommitted `.dev.vars`, then
`npm run build && npm run pages:dev`.

**Remove the gate entirely**

Delete `functions/_middleware.js` and `functions/alpha-gate.js`, and unset
`ALPHA_PASSWORD` on the Pages project. Nothing else references them.
