const { test, expect } = require('@playwright/test');
const { join } = require('node:path');

const productionOrigin = 'https://hamiescripts.github.io';
const sitePath = join(__dirname, '../../dist/site');
const reportCardsUrl = `${productionOrigin}/tacticus-guild/report-cards.html?guild=16551a8e-b3b6-4093-a046-fc1e2c7cdfd5`;

for (const { title, status, persistent, expectedAttempts } of [
  { title: 'transient 500 recovers without refreshing', status: 500, persistent: false, expectedAttempts: 2 },
  { title: 'persistent failures remain visible', status: 500, persistent: true, expectedAttempts: 3 },
  { title: 'invalid requests fail without retries', status: 400, persistent: true, expectedAttempts: 1 },
]) {
  test(`raid summary ${title}`, async ({ page }) => {
    const guild = '16551a8e-b3b6-4093-a046-fc1e2c7cdfd5';
    const player = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    let attempts = 0;
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.pathname.startsWith('/rest/v1/')) {
        const table = url.pathname.split('/').pop();
        if (table === 'raid_player_summaries') {
          attempts += 1;
          if (persistent || attempts === 1) {
            return route.fulfill({ status, json: { message: 'Summary request failed' } });
          }
          return route.fulfill({ json: [{ season: 8, player_id: player, total_damage: 100, battle_damage: 100, tokens: 1 }] });
        }
        const rows = {
          guilds: [{ id: guild, name: 'Praetorians of Terra' }],
          guild_rosters: { guild_id: guild, guild_name: 'Praetorians of Terra', synced_at: '2026-12-31T12:00:00Z', guild_roster_members: [{ player_id: player }] },
          players: [{ id: player, name: 'Alice' }],
          raid_seasons: [9, 8].map(season => ({ season, guild_id: guild })),
        };
        return route.fulfill({ json: rows[table] ?? [] });
      }
      const prefix = '/tacticus-guild/';
      if (url.origin !== productionOrigin || !url.pathname.startsWith(prefix)) return route.abort();
      return route.fulfill({ path: join(sitePath, decodeURIComponent(url.pathname.slice(prefix.length))) });
    });
    await page.goto(reportCardsUrl);
    if (persistent) {
      await expect(page.getByRole('status')).toContainText('Summary request failed');
      await expect.poll(() => attempts).toBe(expectedAttempts);
      await expect(page.getByRole('table')).toHaveCount(0);
    } else {
      await expect(page.getByRole('table').getByRole('link', { name: 'Alice' })).toBeVisible();
      expect(attempts).toBe(expectedAttempts);
      await expect(page.getByRole('status')).toBeEmpty();
    }
  });
}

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
  const nav = page.getByRole('navigation', { name: 'Primary' });
  await expect(nav.getByRole('link', { name: 'Report Cards', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(nav.getByRole('link', { name: 'Guild Teams', exact: true })).toBeHidden();
  await expect(nav.getByRole('link', { name: 'Player Stats', exact: true })).toBeHidden();
});

test('report card mobile navigation matches the shared header and preserves the viewed guild', async ({ page }) => {
  const guild = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/rest/v1/**', route => route.fulfill({
    json: new URL(route.request().url()).pathname.endsWith('/guilds')
      ? [{ id: guild, name: 'Other Guild' }] : []
  }));
  await page.goto(`/report-cards.html?guild=${guild}`);
  const toggle = page.getByRole('button', { name: 'Toggle navigation' });
  const nav = page.getByRole('navigation', { name: 'Primary' });
  await expect(page.locator('.site-header').getByRole('heading')).toHaveText('Player Report Cards');
  await expect(page.getByRole('button', { name: 'Open user menu' })).toBeVisible();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(nav.getByRole('link', { name: 'Guild Wars', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await page.locator('#mobile-nav-overlay').click({ position: { x: 10, y: 300 } });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await nav.getByRole('link', { name: 'Guild Wars', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`guild-wars.html\\?guild=${guild}$`));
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

test('roster summary sorts grades and links to a detailed report', async ({ page }) => {
    const alice = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const bob = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const unknown = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.pathname === '/rest/v1/guilds') return route.fulfill({ json: [] });
      if (url.pathname.endsWith('/src/lib/supabase-data.js')) {
        return route.fulfill({
          contentType: 'application/javascript',
          body: `window.supabaseData = {
            getGuildRoster: async () => ({ syncedAt: '2026-12-31T12:00:00Z', memberIds: ${JSON.stringify([alice, bob, unknown])} }),
            getPlayers: async () => [{ id: '${alice}', name: 'Alice' }, { id: '${bob}', name: 'Bob' }],
            getRaidManifest: async () => ({ seasons: [9,8,7,6,5,4,3].map(season => ({season})) }),
            getRaidPlayerSummaries: async seasons => seasons.flatMap(season => [
              { season, player_id: '${alice}', total_damage: 100, battle_damage: 100, tokens: 1 },
              { season, player_id: '${bob}', total_damage: 50, battle_damage: 50, tokens: 1 }
            ]),
            listArchivedWars: async () => [{
              key: 'war', start: '2020-01-01T00:00:00Z', end: '2020-01-02T00:00:00Z',
              guilds: [{ guildId: '16551a8e-b3b6-4093-a046-fc1e2c7cdfd5' }],
              data: { eventResults: [{ eventResultType: 'SUCCESS', eventResponseData: {
                guildData: [{ guildId: '16551a8e-b3b6-4093-a046-fc1e2c7cdfd5', teamIndex: 1 }],
                playerData: [],
                activityLogs: [{ id: 'battle', type: 'battleFinished', userId: '${alice}', teamIndex: 1, score: 100 }]
              }}] }
            }]
          };`
        });

      }
      const sitePrefix = '/tacticus-guild/';
      if (url.origin !== productionOrigin || !url.pathname.startsWith(sitePrefix)) return route.abort();
      return route.fulfill({ path: join(sitePath, decodeURIComponent(url.pathname.slice(sitePrefix.length))) });
    });

    await page.goto(reportCardsUrl);
    const table = page.getByRole('table');
    await expect(table.getByRole('row')).toHaveCount(5);
    await expect(table.getByRole('columnheader', { name: 'Season 8' })).toBeVisible();
    await expect(table.getByRole('columnheader', { name: 'Season 4' })).toBeVisible();
    await expect(table.getByRole('columnheader', { name: 'Season 9' })).toHaveCount(0);
    await expect(table.getByRole('columnheader', { name: /2020-01-01 to 2020-01-02/ })).toBeVisible();
    await expect(table.locator('tbody tr').filter({ hasText: 'Alice' })).toContainText('A+');
    await expect(page.getByText('Unknown player (cccccccc)')).toBeVisible();
    await table.getByRole('button', { name: 'Raid overall' }).click();
    await table.getByRole('button', { name: 'Raid overall' }).click();
    await expect(table.locator('tbody tr').first()).toContainText('Bob');
    await expect(table.locator('tbody tr').last()).toContainText('Unknown player');

    await page.getByRole('link', { name: 'Alice' }).click();
    await expect(page.getByRole('heading', { name: 'Alice' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Raid performance' })).toBeVisible();
    await page.getByRole('link', { name: /Back to players/ }).click();
    await expect(page.getByRole('link', { name: 'Alice' })).toBeVisible();
});

test('a viewed guild without a synced roster shows an unavailable state', async ({ page }) => {
  const guild = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/rest/v1/guilds') return route.fulfill({ json: [{ id: guild, name: 'Other Guild' }] });
    if (url.pathname.endsWith('/src/lib/supabase-data.js')) {
      return route.fulfill({
        contentType: 'application/javascript',
        body: 'window.supabaseData = { getGuildRoster: async () => null, getPlayers: async () => [], listArchivedWars: async () => [] };'
      });
    }
    const sitePrefix = '/tacticus-guild/';
    if (url.origin !== productionOrigin || !url.pathname.startsWith(sitePrefix)) return route.abort();
    return route.fulfill({ path: join(sitePath, decodeURIComponent(url.pathname.slice(sitePrefix.length))) });
  });
  await page.goto(`${productionOrigin}/tacticus-guild/report-cards.html?guild=${guild}`);
  await expect(page.getByRole('status').filter({ hasText: 'Guild roster unavailable' })).toBeVisible();
});
