import { defineConfig, devices } from '@playwright/test';

/**
 * E2E config. Boots the Astro dev server on a localhost-only port and runs the
 * specs under e2e/ against it. Browser-based, so it needs Chromium's system
 * libraries present (`npx playwright install-deps chromium` once on Linux).
 */
const PORT = 4399;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `npm run dev -- --port ${PORT} --host 127.0.0.1`,
    url: `http://127.0.0.1:${PORT}/`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
