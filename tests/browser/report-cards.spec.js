const { test, expect } = require('@playwright/test');
const { join } = require('node:path');

const productionOrigin = 'https://hamiescripts.github.io';
const sitePath = join(__dirname, '../../dist/site');
const reportCardsUrl = `${productionOrigin}/tacticus-guild/report-cards.html`;

test('report cards are directly reachable in production but hidden from menus', async ({ page }) => {
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    const sitePrefix = '/tacticus-guild/';
    if (url.origin !== productionOrigin || !url.pathname.startsWith(sitePrefix)) {
      return route.abort();
    }

    await route.fulfill({
      path: join(sitePath, decodeURIComponent(url.pathname.slice(sitePrefix.length)))
    });
  });

  await page.goto(`${productionOrigin}/tacticus-guild/index.html`);
  await expect(page.locator('a[href="report-cards.html"]')).toBeHidden();

  await page.goto(reportCardsUrl);
  await expect(page).toHaveURL(reportCardsUrl);
  await expect(page.getByRole('heading', { name: 'Player Report Cards' })).toBeVisible();
});
