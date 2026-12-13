import { test, expect } from '@playwright/test';

/**
 * E2E for the landing page (the front door at `/`). Verifies the brand identity
 * and the foundational functional diagram render, the data-driven sections are
 * present, the CTAs route into the directory, and the theme toggle works. Oracle
 * is the design intent (the shape brief / PRODUCT.md), not the implementation.
 */

test('landing renders the hero, headline, and functional diagram', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

  await page.goto('/');
  await expect(page).toHaveTitle(/AI Stacks/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/build any agent on any stack/i);
  // The foundational diagram is an SVG figure.
  await expect(page.locator('.fd svg')).toBeVisible();
  expect(errors.filter((e) => !/favicon/i.test(e))).toEqual([]);
});

test('the 12 primitives are all listed', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.prim-grid .prim-cell')).toHaveCount(12);
});

test('the coverage map and six use-case stacks render', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('table.coverage-map')).toBeVisible();
  await expect(page.locator('.uc-grid .uc-card')).toHaveCount(6);
});

test('the hero primary CTA routes into the directory', async ({ page }) => {
  await page.goto('/');
  const browse = page.getByRole('link', { name: 'Browse the directory' }).first();
  await expect(browse).toHaveAttribute('href', '/primitives/');
  await browse.click();
  await expect(page).toHaveURL(/\/primitives\/?$/);
  await expect(page.getByRole('heading', { name: /12 primitives/i })).toBeVisible();
});

test('the Compare providers CTA routes to the comparison matrix', async ({ page }) => {
  await page.goto('/');
  const compare = page.getByRole('link', { name: 'Compare providers' }).first();
  await expect(compare).toHaveAttribute('href', '/compare/');
  await compare.click();
  await expect(page).toHaveURL(/\/compare\/?$/);
  await expect(page.locator('table.coverage-map')).toBeVisible();
});

test('the primary nav links point at directory pages without a Skills link', async ({ page }) => {
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Primary' });
  await expect(nav.getByRole('link', { name: 'Primitives' })).toHaveAttribute('href', '/primitives/');
  await expect(nav.getByRole('link', { name: 'Compare' })).toHaveAttribute('href', '/compare/');
  await expect(nav.getByRole('link', { name: 'Use cases' })).toHaveAttribute('href', '/use-cases/');
  await expect(nav.getByRole('link', { name: 'About' })).toHaveAttribute('href', '/about/');
  await expect(nav.getByRole('link', { name: /skills/i })).toHaveCount(0);
});

test('the theme toggle flips and persists the theme', async ({ page }) => {
  await page.goto('/');
  const html = page.locator('html');
  const before = await html.getAttribute('data-theme');
  await page.getByRole('button', { name: /toggle color theme/i }).click();
  const after = await html.getAttribute('data-theme');
  expect(after).not.toEqual(before);
  const stored = await page.evaluate(() => localStorage.getItem('starlight-theme'));
  expect(stored).toBe(after);
});

test('headings use the editorial serif (Newsreader)', async ({ page }) => {
  await page.goto('/');
  const family = await page
    .getByRole('heading', { level: 1 })
    .evaluate((el) => getComputedStyle(el).fontFamily);
  expect(family.toLowerCase()).toContain('newsreader');
});
