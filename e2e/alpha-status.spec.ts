import { test, expect } from '@playwright/test';

/**
 * Persistent site-wide alpha status indicator. Remains visible in the header
 * (and landing footer + About page) even after the temporary invite-only alpha
 * banner is removed for public launch.
 */

test('persistent alpha status shows on the landing page', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('[data-alpha-status]')).toBeVisible();
  await expect(page.locator('[data-alpha-status]')).toHaveText(/alpha/i);
  await expect(page.locator('footer.sf')).toContainText(/alpha/i);
});

test('persistent alpha status shows on docs pages', async ({ page }) => {
  await page.goto('/platforms/aws/');
  await expect(page.locator('[data-alpha-status]')).toBeVisible();
  await expect(page.locator('[data-alpha-status]')).toHaveText(/alpha/i);

  await page.goto('/about/');
  await expect(page.locator('main')).toContainText(/AI Stacks is in alpha/i);
});
