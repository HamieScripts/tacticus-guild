const { test, expect } = require('@playwright/test');
const { join } = require('node:path');

const productionOrigin = 'https://hamiescripts.github.io';
const sitePath = join(__dirname, '../../dist/site');
const reportCardsUrl = `${productionOrigin}/tacticus-guild/report-cards.html?guild=16551a8e-b3b6-4093-a046-fc1e2c7cdfd5`;

test('report cards are reachable from the production home page', async ({ page }) => {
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
  await page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'Report Cards' }).click();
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
