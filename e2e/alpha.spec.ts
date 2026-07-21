import { test, expect } from '@playwright/test';

/**
 * The invite-only alpha banner renders site-wide, on both the Starlight docs and
 * the custom landing layout. The password gate itself is a Cloudflare Pages
 * Function (functions/_middleware.js), exercised by the unit tests in
 * tests/alpha-gate.test.ts and by `wrangler pages dev`, not by the Astro dev
 * server this suite runs against.
 */

test('the alpha banner shows on the landing page', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.alpha-banner')).toContainText(/invite-only alpha/i);
});

test('the alpha banner shows on a docs page', async ({ page }) => {
  await page.goto('/platforms/aws/');
  await expect(page.locator('.alpha-banner')).toContainText(/invite-only alpha/i);
});
