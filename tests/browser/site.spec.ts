import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
const base = (process.env.BASE_PATH ?? '/knowledge-blog').replace(/\/$/, '');
for (const lang of ['ar', 'en', 'de']) {
  test(`${lang}: homepage, accessibility, theme, and language navigation`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${base}/${lang}/`);
    await expect(page.locator('html')).toHaveAttribute(
      'dir',
      lang === 'ar' ? 'rtl' : 'ltr',
    );
    await expect(page.locator('h1')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    const audit = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze();
    expect(audit.violations).toEqual([]);
    const before = await page.locator('html').getAttribute('data-theme');
    await page.locator('.theme-toggle').click();
    const after = await page.locator('html').getAttribute('data-theme');
    expect(after).not.toBe(before);
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', after!);
    const darkAudit = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze();
    expect(darkAudit.violations).toEqual([]);
    await page.locator('.languages a[lang="de"]').click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'de');
    expect(errors).toEqual([]);
  });
}
test('keyboard skip link, search empty state, and malicious query handling', async ({
  page,
}) => {
  await page.goto(`${base}/en/`);
  await page.keyboard.press('Tab');
  await expect(page.locator('.skip-link')).toBeFocused();
  await page.goto(`${base}/en/search/?q=%3Cscript%3Ealert(1)%3C/script%3E`);
  await expect(page.locator('#search-status')).toContainText('No results');
  await page.locator('#query').fill('');
  await expect(page.locator('#search-status')).toContainText('Enter one');
  const audit = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  expect(audit.violations).toEqual([]);
});
test('search failure is recoverable', async ({ page }) => {
  await page.route('**/en/search.json', (route) => route.abort());
  await page.goto(`${base}/en/search/`);
  await page.locator('#query').fill('knowledge');
  await expect(page.locator('#search-status')).toContainText('could not load');
  await page.unroute('**/en/search.json');
  await page.locator('button[type="submit"]').click();
  await expect(page.locator('#search-status')).not.toContainText(
    'could not load',
  );
});
test('reading navigation works without JavaScript', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(`http://127.0.0.1:4322${base}/ar/`);
  await page.locator('.main-nav a').nth(1).click();
  await expect(page.locator('h1')).toHaveText('جميع المقالات');
  await expect(page.locator('.theme-toggle')).toBeHidden();
  await context.close();
});
test('approved fixtures: MDX, translations, related articles, references, search, sharing', async ({
  page,
  context,
}) => {
  test.skip(
    process.env.FIXTURE_SITE !== '1',
    'Only runs against an isolated fixture build.',
  );
  await page.goto(`${base}/ar/articles/learning-to-question/`);
  await expect(page.locator('.callout')).toBeVisible();
  await expect(page.locator('.references li')).toHaveCount(1);
  await expect(page.locator('.related-grid .article-card')).toHaveCount(1);
  await expect(page.locator('link[hreflang="de"]')).toHaveAttribute(
    'href',
    /\/de\/articles\/fragen-lernen\/$/,
  );
  await page.locator('.article-translations a[lang="de"]').click();
  await expect(page).toHaveURL(/fragen-lernen\/$/);
  await page.goto(`${base}/ar/articles/notebook-margins/`);
  await expect(page.locator('link[hreflang="en"]')).toHaveCount(0);
  await expect(page.locator('.article-translations')).toHaveCount(0);
  await page.goto(`${base}/en/search/?q=expectation`);
  await expect(page.locator('#search-results h2')).toHaveCount(1);
  await page.locator('#search-results h2 a').click();
  await expect(page.locator('h1')).toContainText('Learning to say');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.locator('.copy-button').click();
  await expect(page.locator('.copy-status')).toHaveText('Link copied');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
    '/en/articles/learning-to-question/',
  );
  const audit = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  expect(audit.violations).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});
