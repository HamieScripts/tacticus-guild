const { test, expect } = require('@playwright/test');

const praetorians = '16551a8e-b3b6-4093-a046-fc1e2c7cdfd5';
const opponent = '573e5403-99af-4a84-b8a7-10effa687a2b';
const empty = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const archive = 'history-2026-11-06-11111111';
const unrelated = 'history-2026-11-10-22222222';
const log = '/guild-wars-battle-log.html';
const guilds = [
  { id: praetorians, name: '[TW] Praetorians of Terra' },
  { id: opponent, name: 'German Funsport' },
  { id: empty, name: 'Empty Guild' },
];

async function stubBattles(page) {
  const requests = [];
  const warGuilds = guilds.slice(0, 2).map((guild, index) => ({
    side: index + 1, guild_id: guild.id, name: guild.name,
  }));
  await page.route('https://**/*', route => route.abort());
  await page.route('**/rest/v1/**', route => {
    const url = new URL(route.request().url());
    const table = url.pathname.split('/').pop();
    if (table === 'guilds') return route.fulfill({ json: guilds });
    if (table === 'site_data') return route.fulfill({
      json: { value: url.searchParams.get('key') === 'eq.image-manifest' ? [] : {} },
    });
    if (table === 'war_archives') {
      if (url.searchParams.has('archive_key')) {
        const archiveKey = url.searchParams.get('archive_key');
        requests.push(archiveKey);
        const archiveGuilds = archiveKey === 'eq.33333333'
          ? [
            { side: 1, guild_id: praetorians, name: '[TW] Praetorians of Terra' },
            { side: 2, guild_id: opponent, name: 'Old German Funsport' },
          ]
          : warGuilds;
        return route.fulfill({ json: {
          event_id: 'event', war_id: `war-${archiveKey}`,
          wars: {
            war_guilds: archiveGuilds,
            war_participants: [
              { player_id: 'home-player', display_name: 'Home Player' },
              { player_id: 'opponent-player', display_name: 'Opponent Player' },
            ],
          },
        } });
      }
      return route.fulfill({ json: [
        { archive_key: '11111111', wars: {
          started_at: '2026-11-05', ended_at: '2026-11-06', war_guilds: warGuilds,
        } },
        { archive_key: '33333333', wars: {
          started_at: '2026-11-01', ended_at: '2026-11-02',
          war_guilds: [
            { side: 1, guild_id: praetorians, name: '[TW] Praetorians of Terra' },
            { side: 2, guild_id: opponent, name: 'Old German Funsport' },
          ],
        } },
        { archive_key: '22222222', wars: {
          started_at: '2026-11-09', ended_at: '2026-11-10',
          war_guilds: [warGuilds[0], { side: 2, guild_id: 'another-guild', name: 'Unrelated Guild' }],
        } },
      ] });
    }
    if (table === 'war_battles') {
      const warId = url.searchParams.get('war_id') || 'war';
      return route.fulfill({
        json: [1, 2].map(side => ({
          source_battle_id: `${warId}-battle-${side}`, attacking_side: side,
          source_user_id: side === 1 ? 'home-player' : 'opponent-player',
          attacker_user_id: side === 1 ? 'home-player' : 'opponent-player',
          defender_user_id: side === 1 ? 'opponent-player' : 'home-player',
          fought_at: '2026-11-06T12:00:00Z', score: 1000, zone_type: 'Headquarters',
          war_battle_units: [], war_battle_buffs: [],
        })),
      });
    }
    return route.abort();
  });
  return requests;
}

test('opponent Battle Log defaults to its latest war, offers only its wars, and restores shared filters', async ({ page }) => {
  const requests = await stubBattles(page);
  await page.goto(`${log}?guild=${opponent}`);
  const cards = page.locator('#battle-log-list article');
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toBeVisible();
  await expect(cards.first().locator(':scope > div').first()).toContainText('Opponent Player');
  await expect(page.locator('#battle-filter-guild')).toHaveValue(opponent);
  await expect(page.locator('#battle-filter-war')).toHaveValue(archive);
  await expect(page.locator(`#battle-filter-war option[value="${unrelated}"]`)).toHaveCount(0);
  expect(requests).toEqual(['eq.11111111']);

  await page.locator('[data-mode="defenses"]').click();
  await expect(cards.first().locator(':scope > div').first()).toContainText('Home Player');
  await expect(page).toHaveURL(/battleMode=defenses/);
  const shared = page.url();
  await page.reload();
  await expect(page.locator('[data-mode="defenses"]')).toHaveAttribute('aria-checked', 'true');
  await expect(cards.first()).toBeVisible();
  await page.locator('[data-mode="attacks"]').click();
  await page.goBack();
  await expect(page).toHaveURL(shared);
  await expect(cards.first().locator(':scope > div').first()).toContainText('Home Player');
  await page.goForward();
  await expect(cards.first().locator(':scope > div').first()).toContainText('Opponent Player');
});

test('Guild filtering includes battles under historical names for the same Guild game ID', async ({ page }) => {
  const requests = await stubBattles(page);
  await page.goto(`${log}?guild=${opponent}&battleGuild=${encodeURIComponent('German Funsport')}`);
  await expect(page.locator('#battle-filter-guild')).toHaveValue(opponent);
  await expect(page).toHaveURL(new RegExp(`battleGuild=${opponent}`));

  await page.locator('#battle-filter-season').selectOption('');
  await page.locator('#battle-filter-war').selectOption('');

  await expect.poll(() => requests).toContain('eq.33333333');
  await expect(page.locator('#battle-log-list article')).toHaveCount(2);
  await expect(page.locator('#battle-filter-summary')).toHaveText('Showing 2 of 4 logs');
});

test('switching Guild clears obsolete battle filters and browser history restores the previous view', async ({ page }) => {
  await stubBattles(page);
  await page.goto(`${log}?battleWar=${unrelated}&battleSeason=${unrelated}&battleAttacker=home-player&battleAttackerUnits=missing-unit&battleZone=missing-zone`);
  await expect(page.locator('#battle-filter-summary')).toContainText('Showing');
  await page.getByRole('button', { name: 'Open user menu' }).click();
  await page.getByRole('button', { name: 'Switch guild' }).click();
  await page.getByRole('button', { name: /German Funsport.*partial/i }).click();
  await expect(page.locator('#battle-log-list article')).toHaveCount(1);
  await expect(page.locator('#battle-log-list article')).toBeVisible();
  await expect(page.locator('#battle-log-list article')).toContainText('Opponent Player');
  await expect(page).not.toHaveURL(/battleAttacker|battleZone/);
  await expect(page.locator('#battle-filter-war')).toHaveValue(archive);
  await expect(page).not.toHaveURL(new RegExp(unrelated));
  await expect(page.locator('#battle-filter-guild')).toHaveValue(opponent);
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`guild=${praetorians}`));
  await expect(page.locator('#battle-filter-guild')).toHaveValue(praetorians);
  await page.goForward();
  await expect(page.locator('#battle-filter-guild')).toHaveValue(opponent);
  await expect(page.locator('#battle-log-list article')).toBeVisible();
});

test('a recorded Guild without wars shows No data yet without borrowing another Guild’s battles', async ({ page }) => {
  const requests = await stubBattles(page);
  await page.goto(`${log}?guild=${empty}`);
  await expect(page.getByRole('heading', { name: 'Empty Guild', exact: true })).toBeVisible();
  await expect(page.getByText('No data yet', { exact: true })).toBeVisible();
  await expect(page.locator('#battle-filter-guild')).toHaveValue(empty);
  await expect(page.locator('#battle-log-list article')).toHaveCount(0);
  await expect(page.locator('#battle-filter-war option')).toHaveCount(1);
  expect(requests).toEqual([]);
});

test('a shared link cannot load a war that the viewed Guild did not fight', async ({ page }) => {
  const requests = await stubBattles(page);
  await page.goto(`${log}?guild=${opponent}&battleWar=${unrelated}`);
  await expect(page.locator('#battle-filter-summary')).toHaveText('The requested war is unavailable.');
  await expect(page).toHaveURL(new RegExp(`battleWar=${unrelated}`));
  await expect(page.locator('#battle-log-list article')).toHaveCount(0);
  expect(requests).toEqual([]);
});

test('a Guild catalog failure does not load another Guild’s battles', async ({ page }) => {
  const requests = await stubBattles(page);
  let archiveRequests = 0;
  await page.route('**/rest/v1/guilds?**', route => route.fulfill({ status: 503 }));
  await page.route('**/rest/v1/war_archives?**', route => {
    archiveRequests += 1;
    return route.fulfill({ json: [] });
  });
  await page.goto(`${log}?guild=${opponent}&battleWar=${archive}`);
  await expect(page.locator('.guild-view-notice')).toHaveText('Guilds are unavailable. Reload to try again.');
  await expect(page.locator('#battle-log-list article')).toHaveCount(0);
  expect(archiveRequests).toBe(0);
  expect(requests).toEqual([]);
});

test('Praetorians battles do not wait for the optional Guild picker catalog', async ({ page }) => {
  await stubBattles(page);
  let releaseCatalog;
  const gate = new Promise(resolve => { releaseCatalog = resolve; });
  await page.route('**/rest/v1/guilds?**', async route => {
    await gate;
    return route.fulfill({ json: guilds });
  });
  try {
    await page.goto(`${log}?battleWar=${archive}`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#battle-log-list article')).toBeVisible();
    await expect(page.locator('#battle-filter-guild')).toHaveValue(praetorians);
    await expect(page.locator('#battle-log-list article').locator(':scope > div').first()).toContainText('Home Player');
  } finally {
    releaseCatalog();
  }
});
