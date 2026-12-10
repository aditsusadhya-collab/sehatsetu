import { test, expect } from '@playwright/test';

test.describe('Sehat Safe Public & 360px Mobile E2E Smoke', () => {
  test('renders landing page, village cluster map, and switches EN/HI at 360px without horizontal overflow', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Connected village healthcare'
    );
    await expect(page.getByText('Village Cluster Schematic Map')).toBeVisible();

    // Verify 360px mobile layout has no horizontal overflow
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(hasOverflow).toBe(false);

    // Switch language to Hindi
    await page.getByRole('button', { name: 'हिंदी' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('डॉक्टर के दौरों');

    // No file:// security errors
    expect(consoleErrors.join('\n')).not.toContain('file:///');
  });

  test('navigates between landing, register, login, and emergency pages cleanly', async ({
    page,
  }) => {
    await page.goto('/register');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Create Your Sehat Safe Account');
    await expect(page.locator('#reg-role')).toBeVisible();

    await page.getByRole('link', { name: 'Sign In' }).first().click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Sign In to Sehat Safe');

    await page.getByRole('link', { name: 'Emergency Numbers' }).first().click();
    await expect(page).toHaveURL(/\/emergency$/);
    await expect(page.getByText('108').first()).toBeVisible();
    await expect(page.getByText('112').first()).toBeVisible();
  });

  test('redirects unauthenticated portal visits to /login', async ({ page }) => {
    await page.goto('/patient');
    await expect(page).toHaveURL(/\/login(\?|$)/);
  });
});
