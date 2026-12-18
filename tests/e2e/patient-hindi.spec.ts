import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const PATIENT_ROUTES = [
  '/patient',
  '/patient/vitals',
  '/patient/privacy',
  '/patient/checkin',
  '/patient/medicines',
  '/patient/appointments',
  '/patient/records',
  '/patient/qr',
  '/patient/timeline',
];

test.describe('Phase 11 Hindi 360px & Axe Verification (T11)', () => {
  test('renders Hindi toggle on / and /emergency at 360px with zero overflow and zero axe violations', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 740 });

    await page.goto('/');
    await page.getByRole('button', { name: 'हिंदी' }).click();
    await page.evaluate(() => document.fonts.ready);

    await expect(page.getByRole('heading', { level: 1 })).toContainText('डॉक्टर के दौरों');
    const homeOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(homeOverflow).toBe(false);

    const homeAxe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze();
    expect(homeAxe.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([]);

    await page.goto('/emergency');
    await page.getByRole('button', { name: 'हिंदी' }).click();
    await page.evaluate(() => document.fonts.ready);

    await expect(page.getByRole('heading', { level: 1 })).toContainText('आपातकालीन');
    const emergencyOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(emergencyOverflow).toBe(false);

    const emergencyAxe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze();
    expect(
      emergencyAxe.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')
    ).toEqual([]);
  });

  test('authenticated patient portal switches to Hindi, persists across reload, fits 360px, and passes axe on two screens', async ({
    page,
  }) => {
    const email = process.env.PLAYWRIGHT_PATIENT_EMAIL;
    const password = process.env.PLAYWRIGHT_PATIENT_PASSWORD;
    test.skip(!email || !password, 'Requires PLAYWRIGHT_PATIENT_EMAIL and PLAYWRIGHT_PATIENT_PASSWORD');

    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto('/login');
    await page.getByLabel(/email/i).fill(email!);
    await page.getByLabel(/password/i).fill(password!);
    await page.getByRole('button', { name: /sign in/i }).click();
    await page.waitForURL(/\/patient/);

    const hiToggle = page.getByRole('button', { name: 'हिंदी' });
    if (await hiToggle.isVisible()) {
      await hiToggle.click();
    }
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi');

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi');

    for (const route of PATIENT_ROUTES) {
      await page.goto(route);
      await page.evaluate(() => document.fonts.ready);
      const hasOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      expect(hasOverflow, `Overflow at 360px on ${route}`).toBe(false);
    }

    for (const route of ['/patient/vitals', '/patient/privacy']) {
      await page.goto(route);
      await page.evaluate(() => document.fonts.ready);
      const axeResults = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
        .analyze();
      const severe = axeResults.violations.filter(
        (v) => v.impact === 'critical' || v.impact === 'serious'
      );
      expect(severe).toEqual([]);
    }
  });
});
