# Standard GA4 Analytics and Automated Cloudflare Deploy Design (TJ-2297)

## Intent

Enable standard Google Analytics 4 (GA4) measurement across all pages of `aistacks.dev` without Partytown overhead, and add automated Cloudflare Workers deployment from GitHub Actions on pushes to `main` so the production `PUBLIC_GA_ID` build variable reaches production reliably.

## Goals

- Emit the standard asynchronous Google tag (`gtag.js`) on both the marketing landing page (`/`) and all Starlight documentation pages when `PUBLIC_GA_ID` is set to a valid GA4 Measurement ID (`G-...`).
- Keep analytics completely inert (no scripts emitted) when `PUBLIC_GA_ID` is unset, empty, or invalid, preserving the local-first default.
- Read `PUBLIC_GA_ID` through one shared source (`import.meta.env.PUBLIC_GA_ID`) across all layouts so `.env`, shell exports, and CI variables behave identically everywhere.
- Remove `@astrojs/partytown` and its console-error workarounds in E2E tests.
- Deploy `aistacks` to Cloudflare Workers automatically on push to `main` (and manual `workflow_dispatch`) after all CI gates (`site`, `cli`, `e2e`, `a14y`) pass, passing `PUBLIC_GA_ID` from GitHub Actions variables.
- Pass `PUBLIC_GA_ID` into the CI `a14y` readability job so the agent-readability gate always runs against the analytics-enabled build.

## Non-goals

- Custom GA4 event instrumentation beyond standard GA4 Enhanced Measurement.
- Server-side Measurement Protocol tracking for non-browser `.md` or `llms.txt` requests.
- Removing the invite-only alpha gate (`TJ-2293` tracks that separately).

## Approaches Considered

1. **Keep Partytown and add a Cloudflare Worker reverse proxy for `googletagmanager.com`:** Offloads `gtag.js` to a web worker, but adds proxy routes, extra worker requests, and ongoing Partytown worker maintenance for a small standard async script.
2. **Standard async `gtag.js` via a shared Astro component (selected):** Drops `@astrojs/partytown`, uses a single `<Analytics />` component backed by a pure helper (`src/lib/analytics.ts`), and loads `gtag.js` with `<script is:inline async>` in both `src/layouts/Landing.astro` and `src/components/Head.astro`. Simplest, standard, non-blocking, and zero CORS proxy complexity.

## Architecture

- **`src/lib/analytics.ts`:** Pure, unit-tested helpers:
  - `normalizeGaId(raw?: string): string | null` trims input and accepts only valid GA4 Measurement IDs (`/^G-[A-Z0-9]{4,20}$/i`), returning `null` otherwise.
  - `buildGtagScriptSrc(gaId: string): string` returns `https://www.googletagmanager.com/gtag/js?id=${gaId}`.
  - `buildGtagInlineScript(gaId: string): string` returns the standard `dataLayer` and `gtag('config', ...)` inline bootstrap snippet.
- **`src/components/Analytics.astro`:** Reads `Astro.props.gaId ?? import.meta.env.PUBLIC_GA_ID`, validates via `normalizeGaId`, and renders the two standard `<script is:inline>` tags only when valid.
- **Layouts:**
  - `src/components/Head.astro` renders `<Analytics />` for every Starlight docs page.
  - `src/layouts/Landing.astro` replaces its inline Partytown scripts with `<Analytics />`.
  - `astro.config.mjs` removes `@astrojs/partytown` and the duplicate `process.env.PUBLIC_GA_ID` head config.
- **Dependencies and tests:**
  - Uninstall `@astrojs/partytown` via `npm uninstall @astrojs/partytown`.
  - Unit tests in `tests/analytics.test.ts` cover `normalizeGaId`, `buildGtagScriptSrc`, and `buildGtagInlineScript` (valid IDs, whitespace trimming, empty/unset, and injection-unsafe strings).
  - E2E tests in `e2e/analytics.spec.ts` verify no GA4 scripts render when `PUBLIC_GA_ID` is unset, and existing specs drop the Partytown console-error filter.
  - Build verification checks built HTML (`dist/index.html` and `dist/primitives/index.html`) both with `PUBLIC_GA_ID` unset and with `PUBLIC_GA_ID` set, plus `npm run test:a14y` with `PUBLIC_GA_ID` set.
- **CI/CD (`.github/workflows/ci.yml`):**
  - Add `workflow_dispatch` trigger alongside `pull_request` and `push` to `main`.
  - Set `concurrency.cancel-in-progress: ${{ github.event_name == 'pull_request' }}` so `main` deploys are never cancelled mid-flight.
  - Pass `PUBLIC_GA_ID: ${{ vars.PUBLIC_GA_ID }}` to the `a14y` build step.
  - Add a `deploy` job (`needs: [site, cli, e2e, a14y]`, running on push to `main` or `workflow_dispatch`) that builds with `PUBLIC_GA_ID: ${{ vars.PUBLIC_GA_ID }}` and deploys via `npm run deploy` using `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` secrets.
- **Docs (`README.md`):** Update the Analytics section to reflect standard async `gtag.js` without Partytown.
