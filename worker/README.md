# Worker: host canonicalization and Markdown content negotiation

The site is a static Astro build served as **Cloudflare Workers Static Assets**
(`dist/`, via the `ASSETS` binding in `wrangler.toml`). `index.js` is the Worker
entrypoint. Because `wrangler.toml` sets `run_worker_first = true`, this Worker
runs on every request before falling through to static assets. Pure routing
helpers live in `routing.js` and are unit-tested in `tests/worker-routing.test.ts`
and `tests/worker.test.ts`.

## What the Worker does

- **Canonical host redirect (`www.` to apex):** Any request whose hostname starts
  with `www.` receives a `301` redirect to the apex hostname with the original
  path and query string preserved (for example, `https://www.aistacks.dev/platforms/aws/`
  redirects to `https://aistacks.dev/platforms/aws/`).
- **Retired path redirects:** Requests to retired paths (`/skills`, `/skills/`,
  `/skills.md`) receive a `301` redirect to `/about/` (or `/about.md`) on the same
  origin.
- **`Accept: text/markdown` content negotiation:** `GET` and `HEAD` requests for
  non-root page paths ending in `/` (for example, `/platforms/aws/`) that include
  `text/markdown` with a non-zero quality weight (`q > 0`) in their `Accept`
  header are rewritten to fetch the corresponding `.md` mirror
  (`/platforms/aws.md`) from `env.ASSETS`. If no `.md` mirror exists (`404`),
  the Worker cancels the 404 body and falls back to the HTML asset. Negotiable
  page responses include `Vary: Accept`.
- **Canonical `Link` header on Markdown responses:** Any `200` response for a
  `.md` path (whether requested directly or via `Accept: text/markdown`
  negotiation) gets a `Link: <https://.../>; rel="canonical"` header pointing to
  the corresponding HTML page URL with query parameters and hash stripped.

## Local testing

Build the static site first, then run the Worker locally with Wrangler:

```sh
npm run build && npm run worker:dev
```

You can also run the agent-readability check against the local Worker:

```sh
npm run test:a14y
```

To verify behavior directly against a running `wrangler dev` instance:

```sh
# Markdown content negotiation and canonical Link header
curl -i -H "Accept: text/markdown" http://127.0.0.1:8787/platforms/aws/

# Direct .md fetch with canonical Link header
curl -i http://127.0.0.1:8787/platforms/aws.md
```
