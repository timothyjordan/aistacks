import { test, expect } from '@playwright/test';

/**
 * Verifies the site-wide invite-only alpha banner has been removed from both
 * the custom landing layout and Starlight documentation pages.
 */

test('no alpha banner renders on the landing page', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('.alpha-banner')).toHaveCount(0);
  await expect(page.getByText(/invite-only alpha/i)).toHaveCount(0);
});

test('no alpha banner renders on a docs page', async ({ page }) => {
  await page.goto('/platforms/aws/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('.alpha-banner')).toHaveCount(0);
  await expect(page.getByText(/invite-only alpha/i)).toHaveCount(0);
});
