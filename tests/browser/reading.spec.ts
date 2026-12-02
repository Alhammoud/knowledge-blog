import { test, expect } from '@playwright/test';
const base = (process.env.BASE_PATH ?? '/knowledge-blog').replace(/\/$/, '');
test.describe('article reading and attribution', () => {
  test.skip(
    process.env.FIXTURE_SITE !== '1',
    'Uses the isolated multilingual fixtures.',
  );
  for (const [lang, slug] of [
    ['ar', 'learning-to-question'],
    ['de', 'fragen-lernen'],
    ['en', 'learning-to-question'],
  ]) {
    test(
      lang + ' reflows at all reading widths and 200% text',
      async ({ page }) => {
        for (const width of [320, 390, 768, 1440]) {
          await page.setViewportSize({ width, height: 900 });
          await page.goto(base + '/' + lang + '/articles/' + slug + '/');
          await page.evaluate(() => document.fonts.ready);
          await expect(page.locator('.toc details')).toHaveJSProperty(
            'open',
            width > 700,
          );
          for (const scale of [100, 200]) {
            await page.evaluate(
              (s) => (document.documentElement.style.fontSize = s + '%'),
              scale,
            );
            expect(
              await page.evaluate(
                () => document.documentElement.scrollWidth <= window.innerWidth,
              ),
            ).toBe(true);
            expect(
              await page
                .locator('.prose')
                .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
            ).toBe(true);
          }
        }
      },
    );
  }
  test('guest article links to its own profile and stays off the owner list', async ({
    page,
  }) => {
    await page.goto(base + '/en/articles/learning-to-question/');
    await expect(page.locator('meta[name=author]')).toHaveAttribute(
      'content',
      'Fixture Writer',
    );
    const schema = await page
      .locator('script[type="application/ld+json"]')
      .textContent();
    expect(JSON.parse(schema!).author.name).toBe('Fixture Writer');
    await page.getByRole('link', { name: 'Fixture Writer' }).click();
    await expect(page).toHaveURL(/\/en\/authors\/fixture-writer\/$/);
    await expect(
      page.locator('main h3 a[href*="/articles/learning-to-question/"]'),
    ).toHaveCount(1);
    await page.goto(base + '/en/author/');
    await expect(
      page.locator('main h3 a[href*="/articles/learning-to-question/"]'),
    ).toHaveCount(0);
  });
});
