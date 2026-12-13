import { test, expect } from '@playwright/test';

/**
 * E2E coverage for TJ-1167 (FunctionalDiagram foundation rework, click-to-zoom
 * lightbox, and unification on `/primitives/`) and TJ-2296 (OpenGraph and
 * Twitter share card image + meta tags).
 */

for (const route of ['/', '/primitives/']) {
  test(`functional diagram renders all three foundation boxes on ${route}`, async ({ page }) => {
    await page.goto(route);

    const svg = page.locator('.fd svg');
    await expect(svg).toBeVisible();
    await expect(svg).toHaveAttribute('role', 'img');
    await expect(svg).toHaveAttribute('aria-label', /production AI agent/i);

    const foundationBoxes = svg.locator('.fd-foundation-box');
    await expect(foundationBoxes).toHaveCount(3);
    await expect(foundationBoxes.nth(0)).toContainText('Identity');
    await expect(foundationBoxes.nth(1)).toContainText('Observability');
    await expect(foundationBoxes.nth(2)).toContainText('Guardrails');

    // Tools -> Sandbox wire preserves the untrusted code label.
    await expect(svg).toContainText('runs untrusted code');
  });
}

test('primitives page includes the whole-agent sandbox note and opens/closes the zoom lightbox', async ({
  page,
}) => {
  await page.goto('/primitives/');

  await expect(page.locator('.sl-markdown-content')).toContainText(
    'coding agents often run the entire agent runtime inside a sandbox',
  );

  const openButton = page.getByRole('button', { name: /expand architecture diagram/i });
  const dialog = page.getByRole('dialog', { name: /expanded architecture diagram/i });

  await expect(openButton).toBeVisible();
  await expect(dialog).toBeHidden();

  // Open via zoom button and close via Escape.
  await openButton.click();
  await expect(dialog).toBeVisible();
  const modalSvg = dialog.getByRole('img', { name: /production AI agent/i });
  await expect(modalSvg).toBeVisible();
  await expect(dialog.locator('.fd-foundation-box')).toHaveCount(3);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  // Re-open and close via the visible Close button.
  await openButton.click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: /close/i }).click();
  await expect(dialog).toBeHidden();
});

test('landing and primitives pages expose og:image and twitter:image tags backed by a 200 PNG', async ({
  page,
}) => {
  for (const route of ['/', '/primitives/']) {
    await page.goto(route);

    const ogImage = await page.locator('meta[property="og:image"]').getAttribute('content');
    const ogWidth = await page.locator('meta[property="og:image:width"]').getAttribute('content');
    const ogHeight = await page.locator('meta[property="og:image:height"]').getAttribute('content');
    const ogAlt = await page.locator('meta[property="og:image:alt"]').getAttribute('content');
    const twitterCard = await page.locator('meta[name="twitter:card"]').getAttribute('content');
    const twitterImage = await page.locator('meta[name="twitter:image"]').getAttribute('content');

    expect(ogImage).toMatch(/\/og-image\.png$/);
    expect(ogWidth).toBe('1200');
    expect(ogHeight).toBe('630');
    expect(ogAlt?.length).toBeGreaterThan(10);
    expect(twitterCard).toBe('summary_large_image');
    expect(twitterImage).toBe(ogImage);
  }

  const res = await page.request.get('/og-image.png');
  expect(res.status()).toBe(200);
  expect(res.headers()['content-type']).toContain('image/png');
});

test('primitives Markdown mirror includes the canonical architecture diagram without raw JSX', async ({
  page,
}) => {
  const res = await page.request.get('/primitives.md');
  expect(res.status()).toBe(200);
  const body = await res.text();
  expect(body).not.toContain('import FunctionalDiagram');
  expect(body).not.toContain('<FunctionalDiagram');
  expect(body).toContain('```mermaid');
  expect(body).toContain('runs untrusted code');
  expect(body).toContain('8 · Identity');
  expect(body).toContain('9 · Observability');
  expect(body).toContain('10 · Guardrails');
});
