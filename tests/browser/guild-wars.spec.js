const { test, expect } = require('@playwright/test');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { gzipSync } = require('node:zlib');
const { createPortraitSprite } = require('../../scripts/lib/portrait-sprite');

const archive = 'history-2026-11-06-08403c50';
const otherArchive = 'history-2026-11-01-ffe10dce';
const log = '/guild-wars-battle-log.html';
const fixture = join(__dirname, '../../data/war/effdbc91-0bed-48b6-9300-850c24c4e0d1.json');
const sprite = createPortraitSprite(join(__dirname, '../..'));
const praetoriansWarGuilds = [{ guildId: '16551a8e-b3b6-4093-a046-fc1e2c7cdfd5', name: '[TW] Praetorians of Terra' }];

test('season views show only the viewed opponent guild wars from its side', async ({ page }) => {
  await stubWarData(page);
  const praetorians = '16551a8e-b3b6-4093-a046-fc1e2c7cdfd5';
  const opponent = '573e5403-99af-4a84-b8a7-10effa687a2b';
  await page.route('**/rest/v1/guilds?**', async route => {
    await new Promise(resolve => setTimeout(resolve, 300));
    await route.fulfill({ json: [{ id: opponent, name: 'German Funsport' }] });
  });
  await page.route('**/src/lib/supabase-data.js', route => route.fulfill({
    contentType: 'application/javascript',
    body: `window.supabaseData = {
      getSiteData: async key => window.__testSiteData[key] || null,
      listArchivedWars: async () => [
        { key: '${archive}', label: '[TW] Praetorians of Terra (2026-11-06)', guilds: [{ guildId: '${praetorians}' }, { guildId: '${opponent}' }] },
        { key: '${otherArchive}', label: 'Unrelated war', guilds: [{ guildId: '${praetorians}' }, { guildId: 'unrelated' }] }
      ],
      loadWarDataset: async ({ key }) => {
        if (key !== '${archive}') throw new Error('Unrelated war requested');
        return { data: await fetch('/war-fixture.json').then(response => response.json()) };
      }
    };`,
  }));
  await page.goto(`/guild-wars.html?guild=${opponent}&dataset=${otherArchive}`);
  await expect(page.getByRole('heading', { name: 'German Funsport' })).toBeVisible();
  await expect(page.getByText('No data yet', { exact: true })).toBeHidden();
  await expect(page.locator('#war-opponent-select option')).toHaveCount(1);
  await expect(page.locator('#war-opponent-select')).toContainText('Praetorians of Terra');
  await expect(page.locator('#guild-token-projection-body tr').first()).toContainText('German Funsport');
  await expect(page.locator('#leaderboard-body tr').first()).toContainText('Kleask');
  await page.getByRole('button', { name: 'Defence', exact: true }).click();
  await expect(page.locator('#leaderboard-body tr').first()).toContainText('Sovereign');
  await page.getByRole('button', { name: 'Player summary', exact: true }).click();
  const player = page.locator('#player-summary-attack-body tr').filter({ hasText: 'Kleask' });
  await expect(player).toBeVisible();
  await expect(player.locator('td').nth(1)).toHaveText('10');
  await expect(page.locator('#player-summary-attack-body')).not.toContainText('Sovereign');
});

test('season views distinguish an empty guild from an archive catalog failure', async ({ page }) => {
  const guild = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  let failArchives = false;
  let releaseCatalog;
  const catalogGate = new Promise(resolve => { releaseCatalog = resolve; });
  await page.route('**/rest/v1/**', async route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/guilds')) return route.fulfill({ json: [{ id: guild, name: 'Other Guild' }] });
    if (url.pathname.endsWith('/war_archives')) await catalogGate;
    if (url.pathname.endsWith('/war_archives') && failArchives) {
      return route.fulfill({ status: 403, json: { message: 'Unavailable' } });
    }
    return route.fulfill({ json: [] });
  });
  try {
    await page.goto(`/guild-wars.html?guild=${guild}`);
    await expect(page.getByRole('heading', { name: 'Other Guild' })).toBeVisible();
    await expect(page.getByText('No data yet', { exact: true })).toBeHidden();
    await expect(page.locator('.site-scroll')).toBeHidden();
  } finally {
    releaseCatalog();
  }
  await expect(page.getByText('No data yet', { exact: true })).toBeVisible();
  await expect(page.locator('.site-scroll')).toBeHidden();

  failArchives = true;
  await page.reload();
  await expect(page.getByText('Could not load war archives. Reload to try again.')).toBeVisible();
  await expect(page.getByText('No data yet', { exact: true })).toBeHidden();
  await expect(page.locator('.site-scroll')).toBeHidden();
});

test('season opponent labels come from the Supabase catalog relative to the viewed guild', async ({ page }) => {
  const guild = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const praetorians = '16551a8e-b3b6-4093-a046-fc1e2c7cdfd5';
  await page.route('**/rest/v1/**', route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/guilds')) return route.fulfill({ json: [{ id: guild, name: 'Other Guild' }] });
    if (url.pathname.endsWith('/war_archives') && !url.searchParams.has('archive_key')) {
      return route.fulfill({ json: [
        { archive_key: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', wars: {
          started_at: '2026-11-05T00:00:00Z', ended_at: '2026-11-06T00:00:00Z',
          war_guilds: [{ side: 1, guild_id: guild, name: 'Other Guild' }, { side: 2, guild_id: praetorians, name: 'Renamed Praetorians' }],
        } },
        { archive_key: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', wars: {
          started_at: '2026-11-01T00:00:00Z', ended_at: '2026-11-02T00:00:00Z',
          war_guilds: [{ side: 1, guild_id: praetorians, name: 'Renamed Praetorians' }, { side: 2, guild_id: 'third', name: 'Unrelated' }],
        } },
      ] });
    }
    return route.fulfill({ json: [] });
  });
  await page.goto(`/guild-wars.html?guild=${guild}`);
  await expect(page.locator('#war-opponent-select option')).toHaveCount(1);
  await expect(page.locator('#war-opponent-select')).toHaveText('Renamed Praetorians (2026-11-06)');
  await expect(page.getByText('No data yet', { exact: true })).toBeHidden();
});

async function stubWarData(page) {
  const { atlas } = await sprite;
  const siteData = Object.fromEntries(['portrait-map', 'image-manifest', 'unitid-missing-portrait-map']
    .map(key => [key, JSON.parse(readFileSync(join(__dirname, `../../data/static/${key}.json`), 'utf8'))]));
  siteData[`portrait-sprite:${atlas.imagePath}`] = atlas;
  await page.addInitScript(data => { window.__testSiteData = data; }, siteData);
  await page.route('https://**/*', route => route.abort());
  await page.route('**/src/lib/supabase-data.js', route => route.fulfill({
    contentType: 'application/javascript',
    body: `window.supabaseData = {
      getSiteData: async key => window.__testSiteData[key] || null,
      listArchivedWars: async () => [{ key: '${archive}', label: 'Archived war', guilds: ${JSON.stringify(praetoriansWarGuilds)} }],
      loadWarDataset: async () => ({ data: await fetch('/war-fixture.json').then(response => response.json()) })
    };`,
  }));
  await page.route('**/war-fixture.json', route => route.fulfill({ path: fixture }));
}

test('opens a filtered archive directly, restores it after reload, and supports browser history', async ({ page }) => {
  await stubWarData(page);
  await page.goto(`${log}?battleWar=${archive}&battleResult=win`);

  const win = page.locator('[data-result="win"]');
  const loss = page.locator('[data-result="loss"]');
  await expect(page.locator('#battle-filter-summary')).toContainText('Showing');
  await expect(page.locator('#battle-filter-war')).toHaveValue(archive);
  await expect(win).toHaveAttribute('aria-checked', 'true');

  await page.reload();
  await expect(win).toHaveAttribute('aria-checked', 'true');
  await loss.click();
  await expect(page).toHaveURL(/battleResult=loss/);
  await page.goBack();
  await expect(win).toHaveAttribute('aria-checked', 'true');
  await page.goForward();
  await expect(loss).toHaveAttribute('aria-checked', 'true');

  await page.getByRole('link', { name: 'Seasons' }).click();
  await expect(page).toHaveURL(/\/guild-wars\.html/);
  await expect(page.locator('#war-top-panel-log')).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(/guild-wars-battle-log\.html.*battleResult=loss/);
});

test('leaves a missing archive in the URL and reports that it is unavailable', async ({ page }) => {
  await stubWarData(page);
  await page.goto(`${log}?battleWar=missing`);
  await expect(page.getByRole('status')).toHaveText('The requested war is unavailable.');
  await expect(page).toHaveURL(/battleWar=missing/);
});

test('generated documents load and their local page links resolve', async ({ browser, request }) => {
  const page = await browser.newPage({ javaScriptEnabled: false });
  const urls = new Set(['/index.html', '/guild-wars.html', log, '/guild-raid.html', '/guild-teams.html', '/player-page.html', '/report-cards.html']);
  for (const url of urls) {
    expect((await page.goto(url)).ok(), url).toBe(true);
    await expect(page.locator('link[rel="stylesheet"][href="src/tailwind.css"]')).toHaveCount(1);
    await expect(page.locator('link[href="src/mobile-responsive.css"]')).toHaveCount(0);
    await expect(page.locator('script[src*="tailwindcss"]')).toHaveCount(0);
    await expect(page.locator('script[src*="cdn.jsdelivr.net/npm/@supabase"]')).toHaveCount(0);
    await expect(page.locator('script[src="src/vendor/supabase.min.js"]')).toHaveCount(1);
    const links = await page.locator('a[href]').evaluateAll(anchors => anchors.map(anchor => anchor.href));
    for (const link of links) {
      const target = new URL(link);
      if (target.origin === new URL(page.url()).origin && target.pathname.endsWith('.html')) {
        urls.add(target.pathname);
      }
    }
  }
  for (const path of ['/data/war/current.json', '/data/raid/manifest.json',
    '/data/static/portrait-map.json', '/data/static/guild-teams.json']) {
    expect((await request.get(path)).status()).toBe(404);
  }
  await page.close();
});

test('built War page preserves inline handlers and shared script names', async ({ page }) => {
  await stubWarData(page);
  await page.goto(`/guild-wars.html?dataset=${archive}`);
  await page.getByRole('button', { name: 'Time', exact: true }).click();
  await expect(page).toHaveURL(/tab=time/);
  await expect(page.locator('#tab-panel-time')).not.toHaveClass(/\bhidden\b/);
});

test('War view selects and orders the viewed guild by ID when guild names change', async ({ page }) => {
  await stubWarData(page);
  const data = JSON.parse(readFileSync(fixture, 'utf8'));
  for (const result of data.eventResults) {
    const guilds = result.eventResponseData?.guildData || [];
    for (const guild of guilds) {
      guild.name = guild.guildId === '16551a8e-b3b6-4093-a046-fc1e2c7cdfd5'
        ? 'Renamed guild'
        : '[TW] Praetorians of Terra';
    }
  }
  await page.route('**/war-fixture.json', route => route.fulfill({ json: data }));
  await page.goto(`/guild-wars.html?dataset=${archive}`);
  await expect(page.locator('#leaderboard-body tr').first()).toBeVisible();
  await expect(page.locator('#guild-token-projection-body tr').first()).toContainText('Renamed guild');
});

test('War seasons only render portrait mapper images when its tab opens', async ({ page }) => {
  await stubWarData(page);
  await page.goto(`/guild-wars.html?dataset=${archive}`);
  await expect(page.locator('#leaderboard-body tr').first()).toBeVisible();

  const mapperImages = page.locator('#tab-panel-portraitmap img[src]');
  await expect(mapperImages).toHaveCount(0);

  await page.evaluate(() => navigateWarTab({ tab: 'portraitmap' }));
  await expect(mapperImages.first()).toBeVisible();
});

test('War character portraits share one sprite request', async ({ browser }, testInfo) => {
  const measure = async (useSprite) => {
    const page = await browser.newPage({ baseURL: testInfo.project.use.baseURL });
    const requests = [];
    page.on('requestfinished', request => {
      if (/\/img-temp\/|\/img\/unit-portraits-/.test(new URL(request.url()).pathname)) requests.push(request);
    });
    try {
      await stubWarData(page);
      if (!useSprite) {
        await page.route('**/src/portrait-sprite-data.js', route => route.fulfill({ contentType: 'application/javascript', body: '' }));
      } else {
        await page.goto(`/guild-wars.html?dataset=${archive}`);
        await expect(page.locator('#leaderboard-body tr').first()).toBeVisible();
        expect(requests).toEqual([]);
      }

      const spriteResponse = useSprite ? page.waitForResponse(/\/img\/unit-portraits-.*\.webp/) : null;
      await page.goto(`${log}?battleWar=${archive}&battleResult=win`);
      const portraits = page.locator(useSprite ? '[role="img"][style*="unit-portraits-"]' : 'img[src^="./img-temp/"]');
      const visiblePortrait = portraits.filter({ visible: true }).first();
      await expect(visiblePortrait).toBeVisible();
      if (useSprite) {
        await expect(visiblePortrait).toHaveCSS('background-image', /unit-portraits-/);
        expect((await spriteResponse).ok()).toBe(true);
      }
      const { width, height } = await visiblePortrait.evaluate(portrait => {
        const sibling = document.createElement('span');
        sibling.style.flex = '0 0 50%';
        portrait.after(sibling);
        const bounds = portrait.getBoundingClientRect();
        sibling.remove();
        return { width: bounds.width, height: bounds.height };
      });
      expect(height).toBeGreaterThan(0);
      expect(width).toBeCloseTo(height);
      await page.waitForLoadState('networkidle');
      const timeOrigin = await page.evaluate(() => performance.timeOrigin);
      return await Promise.all(requests.map(async request => {
        const { startTime, responseEnd } = request.timing();
        return { bytes: (await request.sizes()).responseBodySize, ended: Math.round(startTime + responseEnd - timeOrigin) };
      }));
    } finally {
      await page.close();
    }
  };

  const fallback = await measure(false);
  const sprite = await measure(true);
  expect(fallback.length).toBeGreaterThan(1);
  expect(sprite).toHaveLength(1);
  expect(sprite[0].bytes).toBeGreaterThan(0);
  const summarize = requests => ({ requests: requests.length,
    bytes: requests.reduce((total, request) => total + request.bytes, 0),
    firstResponseMs: Math.min(...requests.map(request => request.ended)),
    lastResponseMs: Math.max(...requests.map(request => request.ended)) });
  await testInfo.attach('cold portrait requests', {
    body: JSON.stringify({ fallback: summarize(fallback), sprite: summarize(sprite) }),
    contentType: 'application/json',
  });
});

test('compiled Tailwind styles HTML and JavaScript utilities without the Play CDN', async ({ page }) => {
  await stubWarData(page);
  await page.goto(`${log}?battleWar=${archive}&battleResult=win`);
  const activeResult = page.locator('[data-result="win"]');
  await expect(activeResult).toHaveAttribute('aria-checked', 'true');
  await expect(activeResult).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(page.locator('body')).toHaveCSS('min-height', `${page.viewportSize().height}px`);
});

test('Battle Log stays within its first-party compressed payload budget', async () => {
  const output = join(__dirname, '../../dist/site');
  const html = readFileSync(join(output, log.slice(1)), 'utf8');
  const files = [log.slice(1), ...new Set(
    [...html.matchAll(/(?:src|href)="(src\/[^"]+\.(?:js|css))"/g)]
      .map(match => match[1]).filter(file => file !== 'src/vendor/supabase.min.js')
  )];
  const bytes = [...files.map(file => join(output, file)), fixture,
    ...['portrait-map', 'unitid-missing-portrait-map', 'image-manifest'].map(name => join(__dirname, `../../data/static/${name}.json`))]
    .reduce((total, file) => total + gzipSync(readFileSync(file)).length, 0)
    + gzipSync(JSON.stringify((await sprite).atlas)).length;
  expect(bytes, 'first-party HTML, CSS, JS, and representative data (gzip bytes)').toBeLessThanOrEqual(170 * 1024);
  const sdkBytes = gzipSync(readFileSync(join(output, 'src/vendor/supabase.min.js'))).length;
  expect(sdkBytes, 'shared Supabase SDK (gzip bytes)').toBeLessThanOrEqual(56 * 1024);
});

test('reports a catalog failure without pretending the archive is missing', async ({ page }) => {
  await stubWarData(page);
  await page.route('**/src/lib/supabase-data.js', route => route.fulfill({
    contentType: 'application/javascript',
    body: 'window.supabaseData = { listArchivedWars: async () => { throw new Error("Catalog unavailable"); } };',
  }));
  await page.goto(`${log}?battleWar=${archive}`);
  await expect(page.getByRole('status')).toHaveText('Could not load the battle log. Reload to try again.');
});

test('reports unavailable portrait data instead of falling back to JSON', async ({ page }) => {
  await stubWarData(page);
  await page.route('**/src/lib/supabase-data.js', route => route.fulfill({
    contentType: 'application/javascript',
    body: `window.supabaseData = {
      listArchivedWars: async () => [{ key: '${archive}', label: 'Archived war', guilds: ${JSON.stringify(praetoriansWarGuilds)} }],
      getSiteData: async () => { throw new Error('Database unavailable'); }
    };`,
  }));
  const dataRequests = [];
  page.on('request', request => {
    if (new URL(request.url()).pathname.startsWith('/data/')) dataRequests.push(request.url());
  });
  await page.goto(`${log}?battleWar=${archive}`);
  await expect(page.getByRole('status')).toHaveText('Could not load the battle log. Reload to try again.');
  expect(dataRequests).toEqual([]);
});

test('does not use sprite coordinates from a different image version', async ({ page }) => {
  await stubWarData(page);
  await page.route('**/src/lib/supabase-data.js', route => route.fulfill({
    contentType: 'application/javascript',
    body: `window.supabaseData = {
      listArchivedWars: async () => [{ key: '${archive}', label: 'Archived war', guilds: ${JSON.stringify(praetoriansWarGuilds)} }],
      getSiteData: async key => key.startsWith('portrait-sprite:') ? null : window.__testSiteData[key],
      loadWarDataset: async () => ({ data: await fetch('/war-fixture.json').then(response => response.json()) })
    };`,
  }));
  await page.goto(`${log}?battleWar=${archive}`);
  await expect(page.locator('#battle-filter-summary')).toContainText('Showing');
  await expect(page.locator('[role="img"][style*="unit-portraits-"]')).toHaveCount(0);
  await expect(page.locator('img[src^="./img-temp/"]').filter({ visible: true }).first()).toBeVisible();
});

test('shows an empty result when the archive loads but contains no battles', async ({ page }) => {
  await stubWarData(page);
  await page.route('**/war-fixture.json', route => route.fulfill({ json: {} }));
  await page.goto(`${log}?battleWar=${archive}`);
  await expect(page.getByRole('status')).toHaveText('Showing 0 logs');
  await expect(page).toHaveURL(new RegExp(`battleWar=${archive}`));
});

test('only fetches the linked archive until the war selection changes', async ({ page }) => {
  const requests = [];
  await stubWarData(page);
  await page.route('**/src/lib/supabase-data.js', route => route.fulfill({
    contentType: 'application/javascript',
    body: `window.supabaseData = {
      getSiteData: async key => window.__testSiteData[key] || null,
      listArchivedWars: async () => [
        { key: '${archive}', label: 'Selected archive', guilds: ${JSON.stringify(praetoriansWarGuilds)} },
        { key: '${otherArchive}', label: 'Other archive', guilds: ${JSON.stringify(praetoriansWarGuilds)} }
      ],
      loadWarDataset: async ({ key }) => ({ data: await fetch('/war-fixture/' + key).then(response => response.json()) })
    };`,
  }));
  await page.route('**/war-fixture/*', route => {
    const key = new URL(route.request().url()).pathname.split('/').pop();
    requests.push(key);
    return route.fulfill(key === archive ? { path: fixture } : { json: {} });
  });
  page.on('request', request => {
    if (new URL(request.url()).pathname === '/data/war/current.json') requests.push('live payload');
  });

  await page.goto(`${log}?battleWar=${archive}&battleResult=win`);
  const status = page.locator('#battle-filter-summary');
  const war = page.locator('#battle-filter-war');
  await expect(status).toContainText('Showing');
  expect(requests).toEqual([archive]);

  await war.selectOption(otherArchive);
  await expect(status).toHaveText('Showing 0 logs');
  await expect(page).toHaveURL(new RegExp(`battleWar=${otherArchive}`));
  expect(requests).toEqual([archive, otherArchive]);

  await page.goBack();
  await expect(war).toHaveValue(archive);
  await expect(status).toContainText('Showing');
  expect(requests).toEqual([archive, otherArchive, archive]);

  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page).toHaveURL(/battleWar=$/);
  await expect.poll(() => page.evaluate(() => new URLSearchParams(location.search).get('guild'))).toBe('16551a8e-b3b6-4093-a046-fc1e2c7cdfd5');
  await expect(status).toContainText('Showing');
  expect(requests.slice(3).sort()).toEqual([otherArchive, archive]);

  await page.reload();
  await expect(status).toContainText('Showing');
  await expect(war).toHaveValue('');
  await expect(page.locator('#battle-filter-guild')).toHaveValue('');
});

test('defaults to the most recent archived season and war and our guild', async ({ page }) => {
  await stubWarData(page);
  const requests = [];
  await page.route('**/src/lib/supabase-data.js', route => route.fulfill({
    contentType: 'application/javascript',
    body: `window.supabaseData = {
      getSiteData: async key => window.__testSiteData[key] || null,
      listArchivedWars: async () => [
        { key: '${otherArchive}', label: 'Older war', guilds: ${JSON.stringify(praetoriansWarGuilds)} },
        { key: '${archive}', label: 'Latest war', guilds: ${JSON.stringify(praetoriansWarGuilds)} }
      ],
      loadWarDataset: async ({ key }) => ({ data: await fetch('/war-fixture.json?key=' + key).then(response => response.json()) })
    };`,
  }));
  await page.route('**/war-fixture.json?*', route => {
    requests.push(new URL(route.request().url()).searchParams.get('key'));
    return route.fulfill({ json: {} });
  });
  await page.goto(log);
  await expect(page.locator('#battle-filter-summary')).toContainText('Showing');
  await expect(page.locator('#battle-filter-season')).toHaveValue(archive);
  await expect(page.locator('#battle-filter-war')).toHaveValue(archive);
  await expect(page.locator('#battle-filter-guild')).toHaveValue('16551a8e-b3b6-4093-a046-fc1e2c7cdfd5');
  expect(requests).toEqual([archive]);
});

test('changing seasons selects and fetches only the latest war in that season', async ({ page }) => {
  const season = 'history-2026-10-10-aaaaaaaa';
  const earlierWar = 'history-2026-10-08-bbbbbbbb';
  const requests = [];
  await stubWarData(page);
  await page.route('**/src/lib/supabase-data.js', route => route.fulfill({
    contentType: 'application/javascript',
    body: `window.supabaseData = {
      getSiteData: async key => window.__testSiteData[key] || null,
      listArchivedWars: async () => ${JSON.stringify([archive, earlierWar, season].map(key => ({ key, label: key, guilds: praetoriansWarGuilds })))},
      loadWarDataset: async ({ key }) => ({ data: await fetch('/war-fixture.json?key=' + key).then(response => response.json()) })
    };`,
  }));
  await page.route('**/war-fixture.json?*', route => {
    requests.push(new URL(route.request().url()).searchParams.get('key'));
    return route.fulfill({ json: {} });
  });

  await page.goto(log);
  const status = page.locator('#battle-filter-summary');
  await expect(status).toHaveText('Showing 0 logs');
  await page.locator('#battle-filter-season').selectOption(season);
  await expect(status).toHaveText('Showing 0 logs');
  expect(requests).toEqual([archive, season]);
  await expect(page.locator('#battle-filter-war')).toHaveValue(season);
  await expect(page).toHaveURL(new RegExp(`battleWar=${season}`));

  await page.reload();
  await expect(status).toHaveText('Showing 0 logs');
  await expect(page.locator('#battle-filter-war')).toHaveValue(season);
  expect(requests).toEqual([archive, season, season]);

  await page.locator('#battle-filter-war').selectOption(earlierWar);
  await expect(status).toHaveText('Showing 0 logs');
  expect(requests).toEqual([archive, season, season, earlierWar]);
});

test('bundled responsive styles keep the mobile menu breakpoint and interactions', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 800 });
  await page.goto('/index.html');
  const menu = page.getByRole('button', { name: 'Toggle navigation' });
  const nav = page.locator('#primary-nav');
  const overlay = page.locator('#mobile-nav-overlay');

  await expect(nav).toHaveCSS('position', 'fixed');
  await expect(nav).toHaveCSS('pointer-events', 'none');
  await menu.click();
  await expect(menu).toHaveAttribute('aria-expanded', 'true');
  await expect(nav).toHaveCSS('pointer-events', 'auto');
  await expect(overlay).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  await expect(overlay).toBeHidden();

  await page.setViewportSize({ width: 641, height: 800 });
  await expect(menu).toBeHidden();
  await expect(nav).toHaveCSS('position', 'static');
  await expect(nav).toBeVisible();
});