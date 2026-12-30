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

test('unfinished data pages are directly reachable with a viewed guild in production', async ({ page }) => {
  const guild = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/rest/v1/guilds') return route.fulfill({ json: [{ id: guild, name: 'Other Guild' }] });
    if (url.pathname.startsWith('/rest/v1/')) return route.fulfill({ json: [] });
    const sitePrefix = '/tacticus-guild/';
    if (url.origin !== productionOrigin || !url.pathname.startsWith(sitePrefix)) return route.abort();
    return route.fulfill({ path: join(sitePath, decodeURIComponent(url.pathname.slice(sitePrefix.length))) });
  });
  for (const path of ['guild-teams.html', 'player-page.html']) {
    await page.goto(`${productionOrigin}/tacticus-guild/${path}?guild=${guild}`);
    await expect(page).toHaveURL(new RegExp(`${path}\\?guild=${guild}$`));
    await expect(page.getByText('No data yet', { exact: true })).toBeVisible();
  }
});
