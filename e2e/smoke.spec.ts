import { test, expect } from '@playwright/test';

/**
 * Smoke E2E for the design system + core directory experience. Verifies the
 * brand identity is actually applied (serif display font, brand-green accent,
 * working light/dark themes) and that the data-driven tables render, the things
 * a pure unit test can't see. Oracle is the design intent (DESIGN.md / PRODUCT.md),
 * not the implementation.
 */

test('home renders the wordmark and the coverage map', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

  await page.goto('/');
  await expect(page).toHaveTitle(/AI Stacks/);
  // The coverage map is generated from frontmatter and is the hero of the home page.
  await expect(page.locator('table.coverage-map')).toBeVisible();
  // No severe console errors on load.
  expect(errors.filter((e) => !/favicon|partytown/i.test(e))).toEqual([]);
});

test('headings use the editorial serif (Newsreader)', async ({ page }) => {
  await page.goto('/primitives/');
  const h2 = page.locator('.sl-markdown-content h2').first();
  await expect(h2).toBeVisible();
  const family = await h2.evaluate((el) => getComputedStyle(el).fontFamily);
  expect(family.toLowerCase()).toContain('newsreader');
});

test('the self-sufficiency matrix shows the expected totals', async ({ page }) => {
  await page.goto('/compare/');
  const matrix = page.locator('table.ss-matrix');
  await expect(matrix).toBeVisible();
  // AWS tops the report at 35/36; the value must be present in the matrix.
  await expect(matrix.locator('td.total', { hasText: /^35$/ }).first()).toBeVisible();
  // Score cells are set in the mono family (data-as-reference).
  const cellFont = await matrix
    .locator('tbody td')
    .first()
    .evaluate((el) => getComputedStyle(el).fontFamily);
  expect(cellFont.toLowerCase()).toContain('plex mono');
});

test('light and dark themes both apply', async ({ page }) => {
  await page.goto('/');
  const html = page.locator('html');

  await page.emulateMedia({ colorScheme: 'dark' });
  // Starlight defaults to following system preference; force-set for determinism.
  await page.evaluate(() => document.documentElement.dataset.theme = 'dark');
  const darkBg = await html.evaluate((el) => getComputedStyle(el).getPropertyValue('--sl-color-bg'));
  expect(darkBg.trim().length).toBeGreaterThan(0);

  await page.evaluate(() => document.documentElement.dataset.theme = 'light');
  const lightBg = await html.evaluate((el) => getComputedStyle(el).getPropertyValue('--sl-color-bg'));
  expect(lightBg.trim()).not.toEqual(darkBg.trim());
});

test('the sidebar collapses, expands, and persists across navigation', async ({ page }) => {
  await page.goto('/primitives/');
  const html = page.locator('html');
  const sidebar = page.locator('#starlight__sidebar');
  const toggle = page.getByRole('button', { name: /toggle sidebar/i });

  // Starts expanded: the left nav is visible.
  await expect(sidebar).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');

  // Collapse hides the left nav and records the preference.
  await toggle.click();
  await expect(sidebar).toBeHidden();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(html).toHaveAttribute('data-sidebar-collapsed', '');
  expect(await page.evaluate(() => localStorage.getItem('aistacks-sidebar'))).toBe('collapsed');

  // The preference survives navigation to another docs page.
  await page.goto('/compare/');
  await expect(html).toHaveAttribute('data-sidebar-collapsed', '');
  await expect(page.locator('#starlight__sidebar')).toBeHidden();

  // Expand brings the left nav back.
  await page.getByRole('button', { name: /toggle sidebar/i }).click();
  await expect(page.locator('#starlight__sidebar')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('aistacks-sidebar'))).toBe('expanded');
});

test('the skills getting-started page documents the install command', async ({ page }) => {
  await page.goto('/skills/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/install the skills/i);
  await expect(page.locator('.sl-markdown-content')).toContainText('npx aistacks install');
});

test('a provider page serves its agent-readable Markdown equivalent', async ({ page }) => {
  const res = await page.request.get('/platforms/aws.md');
  expect(res.ok()).toBeTruthy();
  const body = await res.text();
  expect(body).toContain('# AWS: Bedrock AgentCore');
  expect(body).not.toContain('import LastVerified'); // MDX stripped
});
