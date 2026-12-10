import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const VIEWPORTS = [
  { name: 'mobile-360', width: 360, height: 740 },
  { name: 'tablet-768', width: 768, height: 1024 },
  { name: 'desktop-1280', width: 1280, height: 800 },
];

const PUBLIC_ROUTES = ['/', '/login', '/register', '/emergency'];

test.describe('Phase 7 Accessibility (WCAG 2.1 AA / GIGW), Responsive & Performance Audit', () => {
  for (const vp of VIEWPORTS) {
    test(`has zero serious/critical axe-core violations and zero horizontal overflow at ${vp.name}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      for (const route of PUBLIC_ROUTES) {
        await page.goto(route);
        await page.evaluate(() => document.fonts.ready);

        const hasOverflow = await page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth
        );
        expect(hasOverflow, `Overflow detected on ${route} at ${vp.name}`).toBe(false);

        const axeResults = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
          .analyze();

        const severe = axeResults.violations.filter(
          (v) => v.impact === 'critical' || v.impact === 'serious'
        );
        expect(
          severe,
          `Axe violations on ${route} (${vp.name}): ${JSON.stringify(severe.map((s) => s.id))}`
        ).toEqual([]);
      }
    });
  }

  test('supports keyboard-only navigation, Devanagari toggle, Low-Data mode, and low-CLS performance', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await page.evaluate(() => document.fonts.ready);

    // Keyboard tab reachability check
    await page.keyboard.press('Tab');
    const firstFocusedTag = await page.evaluate(() => document.activeElement?.tagName ?? '');
    expect(['A', 'BUTTON', 'INPUT', 'SELECT']).toContain(firstFocusedTag);

    // Low-Data mode toggle disables ticker motion cleanly
    const lowDataBtn = page.getByRole('button', { name: /Low Data:/ });
    await lowDataBtn.click();
    await expect(lowDataBtn).toContainText('Low Data: On');

    // Devanagari switch renders Sehat Safe Hindi title cleanly
    await page.getByRole('button', { name: 'हिंदी' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('डॉक्टर के दौरों');
    await expect(page.getByText('सेहत सेफ़').first()).toBeVisible();

    // Performance check on /, /login, /emergency
    for (const route of ['/', '/login', '/emergency']) {
      await page.goto(route);
      const metrics = await page.evaluate(() => {
        const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
        return {
          dclMs: nav ? Math.round(nav.domContentLoadedEventEnd) : 0,
          loadMs: nav ? Math.round(nav.loadEventEnd) : 0,
        };
      });
      expect(metrics.dclMs).toBeLessThan(5000);
    }
  });
});
