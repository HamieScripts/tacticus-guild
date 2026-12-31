const { test, expect } = require('@playwright/test');

const praetorians = '16551a8e-b3b6-4093-a046-fc1e2c7cdfd5';
const other = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

async function stubGuilds(page) {
  await page.route('**/rest/v1/**', route => {
    const url = new URL(route.request().url());
    const rows = url.pathname.endsWith('/guilds')
      ? [{ id: praetorians, name: '[TW] Praetorians of Terra' }, { id: other, name: 'Other Guild' }]
      : [];
    return route.fulfill({ json: rows });
  });
}

async function openGuildPicker(page) {
  await page.getByRole('button', { name: 'Open user menu' }).click();
  await page.getByRole('button', { name: 'Switch guild' }).click();
}

test('production navigation exposes only released pages', async ({ page, baseURL }) => {
  await page.route('http://guild.example/**', route =>
    route.fetch({ url: `${baseURL}${new URL(route.request().url()).pathname}` })
      .then(response => route.fulfill({ response })));
  await stubGuilds(page);
  for (const path of ['index.html', 'guild-wars.html', 'guild-wars-battle-log.html', 'guild-raid.html', 'guild-teams.html', 'player-page.html', 'report-cards.html']) {
    await page.goto(`http://guild.example/${path}`);
    const nav = page.getByRole('navigation', { name: 'Primary' });
    for (const name of ['Home', 'Guild Wars', 'Guild Raid', 'Report Cards']) {
      await expect(nav.getByRole('link', { name, exact: true })).toBeVisible();
    }
    for (const name of ['Guild Teams', 'Player Stats']) {
      await expect(nav.getByRole('link', { name, exact: true })).toBeHidden();
    }
  }
  await page.goto('http://guild.example/index.html');
  for (const name of ['Guild Wars', 'Guild Raid', 'Player Report Cards']) {
    await expect(page.locator('.site-scroll').getByRole('link', { name })).toBeVisible();
  }
  for (const name of ['Guild Teams', 'Player Stats']) {
    await expect(page.locator('.site-scroll').getByRole('link', { name })).toBeHidden();
  }
});

test('local navigation retains unfinished pages', async ({ page }) => {
  await stubGuilds(page);
  await page.goto('/index.html');
  const nav = page.getByRole('navigation', { name: 'Primary' });
  for (const name of ['Guild Teams', 'Player Stats', 'Report Cards']) {
    await expect(nav.getByRole('link', { name, exact: true })).toBeVisible();
  }
});

test('headers show page titles rather than the viewed guild', async ({ page }) => {
  await stubGuilds(page);
  const titles = {
    'index.html': 'Home',
    'guild-wars.html': 'Guild Wars',
    'guild-wars-battle-log.html': 'Battle Log',
    'guild-raid.html': 'Guild Raids',
    'guild-teams.html': 'Guild Teams',
    'player-page.html': 'Player Stats',
    'report-cards.html': 'Player Report Cards',
  };
  for (const guild of [praetorians, other]) {
    for (const [path, title] of Object.entries(titles)) {
      await page.goto(`/${path}?guild=${guild}`);
      await expect.poll(() => page.evaluate(() => ViewedGuild.getViewedGuild().id)).toBe(guild);
      const header = page.locator('.site-header');
      await expect(header.getByRole('heading', { level: 1 })).toHaveText(title);
      await expect(header).not.toContainText('Praetorians of Terra');
      await expect(header).not.toContainText('Other Guild');
    }
  }
});

test('searches and selects a recorded guild from navigation', async ({ page }) => {
  await stubGuilds(page);
  await page.goto('/index.html');
  await openGuildPicker(page);
  await page.getByRole('searchbox', { name: /search guilds/i }).fill('other');
  await page.getByRole('button', { name: /Other Guild.*partial/i }).click();
  await expect(page).toHaveURL(new RegExp(`guild=${other}`));
  await expect(page).toHaveTitle(/Other Guild/);
  await expect.poll(() => page.evaluate(() => ViewedGuild.getViewedGuild().id)).toBe(other);
});

test('selecting the current guild closes the picker without reloading', async ({ page }) => {
  await stubGuilds(page);
  await page.goto('/index.html');
  await expect(page).toHaveURL(new RegExp(`guild=${praetorians}$`));
  await page.evaluate(() => { window.guildPickerTestMarker = true; });
  await openGuildPicker(page);
  await page.getByRole('button', { name: /Praetorians of Terra.*Current guild/ }).click();
  await expect(page.getByRole('dialog', { name: 'Switch guild' })).toBeHidden();
  expect(await page.evaluate(() => window.guildPickerTestMarker)).toBe(true);
});

test('a default viewed Guild is included in shareable URLs without adding a history entry', async ({ page }) => {
  await stubGuilds(page);
  await page.goto('/guild-raid.html?season=prior');
  await expect(page).toHaveURL(new RegExp(`season=prior&guild=${praetorians}$`));
  await page.goto('/index.html?tab=time');
  await expect(page).toHaveURL(new RegExp(`tab=time&guild=${praetorians}$`));
  await expect(page.locator('#primary-nav').getByRole('link', { name: 'Guild Raid', exact: true }))
    .toHaveAttribute('href', `/guild-raid.html?guild=${praetorians}`);
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`guild-raid.html\\?season=prior&guild=${praetorians}$`));
});

test('switching guilds preserves unrelated query parameters and clears guild-dependent filters', async ({ page }) => {
  await stubGuilds(page);
  await page.goto('/index.html?tab=time&campaign=season15&battleGuild=old&battleSeason=3');
  await openGuildPicker(page);
  await page.getByRole('button', { name: /Other Guild.*partial/i }).click();

  await expect(page).toHaveURL(/guild=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/);
  const query = new URL(page.url()).searchParams;
  expect(query.get('tab')).toBe('time');
  expect(query.get('campaign')).toBe('season15');
  expect(query.has('battleGuild')).toBe(false);
  expect(query.has('battleSeason')).toBe(false);
});

test('preserves the viewed guild in links and browser history with unrelated query parameters', async ({ page }) => {
  await stubGuilds(page);
  await page.goto('/guild-wars.html?tab=time');
  await openGuildPicker(page);
  await page.getByRole('button', { name: /Other Guild.*partial/i }).click();
  await expect(page).toHaveURL(new RegExp(`guild=${other}$`));
  await expect(page.getByText('No data yet', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Guild Raid', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`guild-raid.html\\?guild=${other}`));
  await expect(page).toHaveTitle('Other Guild - Guild Raid');
  await expect(page.getByText('No data yet', { exact: true })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`guild-wars.html\\?tab=time&guild=${other}`));
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`guild-wars.html\\?tab=time&guild=${praetorians}$`));
  await expect(page).toHaveTitle(/Praetorians of Terra/);
  await page.goForward();
  await expect(page.getByText('No data yet', { exact: true })).toBeVisible();
});

test('reports unavailable guilds and never shows another guild’s data', async ({ page }) => {
  await stubGuilds(page);
  for (const path of ['guild-wars.html', 'guild-wars-battle-log.html', 'guild-raid.html', 'guild-teams.html', 'player-page.html', 'report-cards.html']) {
    await page.goto(`/${path}?guild=${other}`);
    await expect(page).toHaveTitle(/Other Guild/);
    if (path === 'report-cards.html') {
      await expect(page.getByRole('status').filter({ hasText: 'Guild roster unavailable' })).toBeVisible();
    } else {
      await expect(page.getByText('No data yet', { exact: true })).toBeVisible();
    }
    if (['guild-wars-battle-log.html', 'guild-teams.html', 'player-page.html', 'report-cards.html'].includes(path)) {
      await expect(page.locator('.site-scroll')).toBeVisible();
    } else {
      await expect(page.locator('.site-scroll')).toBeHidden();
    }

    await page.goto(`/${path}?guild=missing`);
    await expect(page.getByText('The requested Guild is unavailable.')).toBeVisible();
    await expect.poll(() => page.evaluate(() => ViewedGuild.getViewedGuild().id)).toBe('missing');
    await expect(page.locator('.site-scroll')).toBeHidden();
    await expect(page).toHaveURL(/guild=missing/);
  }
});

test('picker supports keyboard search and mobile navigation', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await stubGuilds(page);
  await page.goto('/index.html');
  await page.getByRole('button', { name: 'Open user menu' }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Switch guild' }).click();
  const search = page.getByRole('searchbox', { name: /search guilds/i });
  await expect(search).toBeFocused();
  await search.fill('not recorded');
  await expect(page.getByText('No Guilds match your search.')).toBeVisible();
  await search.fill('other');
  await page.getByRole('button', { name: /Other Guild.*partial/i }).click();
  await expect(page).toHaveURL(new RegExp(`guild=${other}`));
});

test('search includes guilds beyond the first database page', async ({ page }) => {
  await page.route('**/rest/v1/**', route => {
    const url = new URL(route.request().url());
    const range = route.request().headers().range;
    const rows = !url.pathname.endsWith('/guilds') ? []
      : range === '0-999' ? Array.from({ length: 1000 }, (_, id) => ({ id: String(id), name: `Guild ${id}` }))
        : [{ id: other, name: 'Zeta Guild' }];
    return route.fulfill({ json: rows });
  });
  await page.goto('/index.html');
  await openGuildPicker(page);
  await page.getByRole('searchbox', { name: /search guilds/i }).fill('zeta');
  await expect(page.getByRole('button', { name: /Zeta Guild.*partial/i })).toBeVisible();
});

test('picker reports a failed catalog and retries without leaving the dialog', async ({ page }) => {
  let attempts = 0;
  await page.route('**/rest/v1/**', route => {
    if (!new URL(route.request().url()).pathname.endsWith('/guilds')) return route.fulfill({ json: [] });
    attempts++;
    return attempts === 1
      ? route.fulfill({ status: 503, json: { message: 'Unavailable' } })
      : route.fulfill({ json: [{ id: other, name: 'Other Guild' }] });
  });
  await page.goto('/index.html');
  await openGuildPicker(page);
  await expect(page.getByText('Guilds are unavailable. Please try again.')).toBeVisible();
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByRole('button', { name: /Other Guild.*partial/i })).toBeVisible();
});

test('hides data until the requested guild is resolved and reports catalog errors', async ({ page }) => {
  let releaseCatalog;
  const gate = new Promise(resolve => { releaseCatalog = resolve; });
  await page.route('**/rest/v1/**', async route => {
    if (new URL(route.request().url()).pathname.endsWith('/guilds')) {
      await gate;
      return route.fulfill({ status: 503, json: { message: 'Unavailable' } });
    }
    return route.fulfill({ json: [] });
  });
  try {
    await page.goto(`/guild-raid.html?guild=${other}`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.site-scroll')).toBeHidden();
    await expect(page.getByRole('status').filter({ hasText: 'Loading Guild...' })).toBeVisible();
  } finally {
    releaseCatalog();
  }
  await expect(page.locator('.guild-view-notice')).toHaveText('Guilds are unavailable. Reload to try again.');
  await expect(page.locator('.guild-view-notice')).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Loading Guild...' })).toBeHidden();
  await expect(page.locator('.site-scroll')).toBeHidden();
});
