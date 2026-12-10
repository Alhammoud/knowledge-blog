import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { canary, draftTitle, fixtureServer } from '../fixtures/admin.mjs';

test('owner can use the RTL dashboard with keyboard and touch-sized controls', async ({
  page,
}) => {
  const fixture = await fixtureServer();
  try {
    await page.route(fixture.origin + '/login', async (route) => {
      const oauthStart = await route.fetch({ maxRedirects: 0 });
      const location = new URL(oauthStart.headers().location);
      expect(location.origin).toBe('https://github.com');
      const state = location.searchParams.get('state')!;
      return route.fulfill({
        response: oauthStart,
        headers: {
          ...oauthStart.headers(),
          location:
            fixture.origin +
            '/auth/callback?' +
            new URLSearchParams({ state, code: 'fixture' }),
        },
      });
    });
    const first = await page.goto(fixture.origin);
    expect(first?.status()).toBe(401);
    await page.keyboard.press('Tab');
    await expect(
      page.getByRole('link', { name: 'انتقل إلى المحتوى' }),
    ).toBeFocused();
    await page.getByRole('link', { name: 'تسجيل الدخول عبر GitHub' }).click();
    await expect(
      page.getByRole('heading', { name: 'متابعة المقالات' }),
    ).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
    await expect(page.getByRole('link', { name: draftTitle })).toBeVisible();
    expect(await page.content()).not.toContain(canary);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    const audit = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze();
    expect(audit.violations).toEqual([]);

    await page.getByRole('searchbox').fill('Review');
    await page.getByLabel('اللغة').selectOption('en');
    await page.getByLabel('الحالة').selectOption('pending');
    await page.getByRole('button', { name: 'بحث' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('link', { name: draftTitle })).toHaveCount(0);
    await page.getByRole('link', { name: 'Pending review fixture' }).click();
    await expect(
      page.getByRole('heading', { name: 'المراجعة والاعتماد' }),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'المراجعة في GitHub' }),
    ).toHaveAttribute('href', /\/pull\/22$/);
    const detailAudit = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze();
    expect(detailAudit.violations).toEqual([]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await page.getByRole('button', { name: 'تسجيل الخروج' }).click();
    await expect(
      page.getByRole('link', { name: 'تسجيل الدخول عبر GitHub' }),
    ).toBeVisible();
  } finally {
    await fixture.end();
  }
});
