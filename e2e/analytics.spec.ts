import { test, expect } from '@playwright/test';
import { loadEnv } from 'vite';
import { normalizeGaId } from '../src/lib/analytics.ts';

/**
 * E2E for GA4 analytics wiring across both the standalone landing layout (`/`)
 * and Starlight docs pages (`/primitives/`).
 *
 * When PUBLIC_GA_ID is unset (the local default), no Google tag or Partytown
 * scripts should be rendered. When PUBLIC_GA_ID is set to a valid GA4 ID, both
 * layouts must render the standard async gtag.js script and initialize
 * window.dataLayer with the configured measurement ID.
 */
// Mirror Astro/Vite's env loading (.env, .env.local, and process.env) so local
// runs with PUBLIC_GA_ID set in .env match what `astro dev` renders.
const env = loadEnv('development', process.cwd(), 'PUBLIC_');
const expectedGaId = normalizeGaId(env.PUBLIC_GA_ID);
const routes = ['/', '/primitives/'];

for (const route of routes) {
  test(`analytics tag state matches PUBLIC_GA_ID on ${route}`, async ({ page }) => {
    // Avoid live external network hits to Google Analytics during E2E runs.
    await page.route('https://www.googletagmanager.com/**', (req) =>
      req.fulfill({ status: 200, contentType: 'application/javascript', body: '' }),
    );
    await page.route('https://www.google-analytics.com/**', (req) =>
      req.fulfill({ status: 204, body: '' }),
    );

    await page.goto(route);

    // Partytown is no longer used anywhere on the site.
    await expect(page.locator('script[type="text/partytown"]')).toHaveCount(0);

    const gtagLoader = page.locator('script[src*="googletagmanager.com/gtag/js"]');

    if (!expectedGaId) {
      await expect(gtagLoader).toHaveCount(0);
      return;
    }

    await expect(gtagLoader).toHaveCount(1);
    await expect(gtagLoader).toHaveAttribute(
      'src',
      `https://www.googletagmanager.com/gtag/js?id=${expectedGaId}`,
    );
    await expect(gtagLoader).toHaveAttribute('async', '');

    const configCall = await page.evaluate(() => {
      const layer = (window as unknown as { dataLayer?: unknown[] }).dataLayer;
      if (!Array.isArray(layer)) return null;
      const entries = layer.map((item) => Array.from(item as ArrayLike<unknown>));
      return entries.find((entry) => entry[0] === 'config') ?? null;
    });
    expect(configCall).toEqual(['config', expectedGaId]);
  });
}
