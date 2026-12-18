import { test, expect } from '@playwright/test';

const SECTOR_NAMES = [
  'Sector 1 — Kishanpur',
  'Sector 2 — Nandgaon',
  'Sector 3 — Suryapur',
  'Sector 4 — Chandanpur',
  'Sector 5 — Devgram',
  'Sector 6 — Rampur',
];

test.describe('Phase 15 Landing SSR & Map Fallback (T15)', () => {
  test('renders real counters and 6-sector fallback map with JavaScript disabled', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      javaScriptEnabled: false,
      viewport: { width: 360, height: 740 },
    });
    const page = await context.newPage();

    try {
      await page.goto('/');
      const metrics = page.getByLabel('Network overview metrics');
      await expect(metrics).toContainText('6');
      await expect(metrics).toContainText('15d');
      await expect(metrics).toContainText('5');
      await expect(metrics).toContainText('15 min target');

      for (const name of SECTOR_NAMES) {
        await expect(page.getByText(name).first()).toBeVisible();
      }
    } finally {
      await context.close();
    }
  });

  test('keeps 6-sector map fallback visible and shows Details unavailable note on API failure', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.route('**/api/v1/villages/map', (route) =>
      route.fulfill({ status: 500, contentType: 'application/json', body: '{}' })
    );

    await page.goto('/');
    await expect(page.getByText('Details unavailable')).toBeVisible();
    for (const name of SECTOR_NAMES) {
      await expect(page.getByText(name).first()).toBeVisible();
    }
  });
});
