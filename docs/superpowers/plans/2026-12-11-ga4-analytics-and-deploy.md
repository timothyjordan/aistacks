# Standard GA4 Analytics and Automated Cloudflare Deploy Plan (TJ-2297)

## Tasks

1. **Add GA4 helper and unit tests (TDD):**
   - Write failing unit tests in `tests/analytics.test.ts` covering `normalizeGaId`, `buildGtagScriptSrc`, and `buildGtagInlineScript` (valid IDs, trimming, unset/empty, malformed and script-injection inputs).
   - Run `npm run test:unit` and confirm the new tests fail.
   - Implement `src/lib/analytics.ts`.
   - Run `npm run test:unit` and confirm all tests pass.

2. **Wire shared `<Analytics />` component and remove Partytown:**
   - Create `src/components/Analytics.astro` using `src/lib/analytics.ts`.
   - Include `<Analytics />` in `src/components/Head.astro` and `src/layouts/Landing.astro`.
   - Remove `@astrojs/partytown` and `analyticsHead` from `astro.config.mjs`.
   - Run `npm uninstall @astrojs/partytown`.
   - Update `README.md` Analytics documentation.

3. **Add E2E coverage and remove Partytown error ignores:**
   - Add `e2e/analytics.spec.ts` verifying no GA4/Partytown scripts appear when `PUBLIC_GA_ID` is unset and verifying GA4 scripts render cleanly on both `/` and `/primitives/` when built with `PUBLIC_GA_ID`.
   - Remove the `partytown` exception from console-error assertions in `e2e/smoke.spec.ts`, `e2e/landing.spec.ts`, and `e2e/about.spec.ts`.

4. **Update CI/CD workflow for `PUBLIC_GA_ID` and Cloudflare deploy:**
   - Update `.github/workflows/ci.yml` to add `workflow_dispatch`, guard `cancel-in-progress` to pull requests, pass `PUBLIC_GA_ID` into `a14y` build, and add the gated `deploy` job running `npm run build` + `npm run deploy` on `main` pushes and manual dispatches.

5. **Verify everything locally and open PR:**
   - Run `npm run check`, `npm run test:unit`, `npm run test:e2e`, `npm run build`, `npm run test:links`.
   - Run `PUBLIC_GA_ID=G-HJCTSNQ1J2 npm run build` and verify the exact standard `gtag.js` tags appear in both `dist/index.html` and `dist/primitives/index.html`, with zero Partytown references.
   - Run `PUBLIC_GA_ID=G-HJCTSNQ1J2 npm run test:a14y` to confirm the agent-readability score stays above the 90 gate with GA4 active.
   - Commit atomically with DCO sign-off (`git commit -s`), push branch, open PR referencing `TJ-2297`, and confirm GitHub Actions checks pass.
