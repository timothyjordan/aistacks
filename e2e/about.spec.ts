import { test, expect } from '@playwright/test';

/**
 * E2E for the About page (TJ-871). Oracle is the issue intent: the page must
 * explain the why and what (agents as the new users, the plumbing around the
 * model), the 12-primitive methodology and 0-3 scoring, how the directory stays
 * fresh, the open-source model and licensing, and the machine-readable outputs.
 * The page must also be reachable from the nav/footer and served as agent-readable Markdown.
 */

test('about page renders and covers the required topics', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

  await page.goto('/about/');
  await expect(page).toHaveTitle(/About AI Stacks/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/About AI Stacks/i);

  const body = page.locator('.sl-markdown-content');
  // Thesis: the engineering is the plumbing around the model.
  await expect(body).toContainText(/plumbing/i);
  // The 12-primitive methodology and the 0-to-3 scoring scale.
  await expect(page.getByRole('heading', { name: /how the scoring works/i })).toBeVisible();
  await expect(body.getByRole('link', { name: /the 12 primitives/i }).first()).toBeVisible();
  // Freshness mechanism.
  await expect(body).toContainText(/lastVerified/);
  // Open source and licensing (the current stack, not the old MIT/CC-BY).
  await expect(page.getByRole('heading', { name: /open source and licensing/i })).toBeVisible();
  await expect(body).toContainText('Apache-2.0');
  await expect(body).toContainText('ODbL');
  await expect(body).toContainText('CC-BY-SA');
  // Machine-readable outputs.
  await expect(body.getByRole('link', { name: /llms\.txt/i }).first()).toBeVisible();

  expect(errors.filter((e) => !/favicon|partytown/i.test(e))).toEqual([]);
});

test('about is reachable from the footer', async ({ page }) => {
  await page.goto('/');
  const link = page.locator('footer').getByRole('link', { name: /^About$/ });
  await expect(link).toHaveAttribute('href', '/about/');
  await link.click();
  await expect(page).toHaveURL(/\/about\/?$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/About AI Stacks/i);
});

test('about serves its agent-readable Markdown equivalent', async ({ page }) => {
  const res = await page.request.get('/about.md');
  expect(res.ok()).toBeTruthy();
  const md = await res.text();
  expect(md).toContain('# About AI Stacks');
  expect(md).toContain('Apache-2.0');
  expect(md).toContain('CC-BY-SA');
});
