const { test, expect } = require('@playwright/test');

const praetorians = '16551a8e-b3b6-4093-a046-fc1e2c7cdfd5';
const other = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const third = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

test('opponent player stats and report cards show only their wars and no raid data', async ({ page }) => {
  const loadedArchives = [];
  const raidRequests = [];
  const rosterRequests = [];
  const guilds = [
    { side: 1, guild_id: praetorians, name: 'Praetorians' },
    { side: 2, guild_id: other, name: 'Other Guild' }
  ];
  await page.route('**/rest/v1/**', async route => {
    const url = new URL(route.request().url());
    const table = url.pathname.split('/').pop();
    if (table.startsWith('raid_')) raidRequests.push(table);
    let rows = [];
    if (table === 'guilds') rows = [{ id: other, name: 'Other Guild' }];
    if (table === 'players') rows = [
      { id: 'home-player', name: 'Home Player' },
      { id: 'other-player', name: 'Opponent Player' },
      { id: 'third-player', name: 'Third Player' }
    ];
    if (table === 'guild_rosters') {
      rosterRequests.push(url.searchParams.get('guild_id'));
      rows = {
        guild_id: other,
        guild_name: 'Other Guild',
        synced_at: '2026-04-04T00:00:00Z',
        guild_roster_members: [{ player_id: 'other-player' }]
      };
    }
    if (table === 'war_archives' && !url.searchParams.has('archive_key')) rows = [
      { archive_key: 'shared', wars: { started_at: '2026-04-01T00:00:00Z', ended_at: '2026-04-02T00:00:00Z', war_guilds: guilds } },
      { archive_key: 'unrelated', wars: { started_at: '2026-04-03T00:00:00Z', ended_at: '2026-04-04T00:00:00Z', war_guilds: [guilds[0], { side: 2, guild_id: third, name: 'Third Guild' }] } }
    ];
    if (table === 'war_archives' && url.searchParams.has('archive_key')) {
      const key = url.searchParams.get('archive_key').replace('eq.', '');
      loadedArchives.push(key);
      rows = { event_id: 'event', war_id: key, wars: {
        war_guilds: guilds,
        war_participants: [
          { player_id: 'home-player', display_name: 'Home Player' },
          { player_id: 'other-player', display_name: 'Opponent Player' }
        ]
      } };
    }
    if (table === 'war_battles') rows = [
      { source_battle_id: 'one', source_user_id: 'home-player', attacking_side: 1, fought_at: '2026-04-01T12:00:00Z', score: 500, defender_user_id: 'other-player' },
      { source_battle_id: 'two', source_user_id: 'other-player', attacking_side: 2, fought_at: '2026-04-01T13:00:00Z', score: 1000, defender_user_id: 'home-player' }
    ];
    await route.fulfill({ json: rows });
  });

  await page.goto(`/player-page.html?guild=${other}`);
  await expect(page.locator('#player-chart-summary')).toHaveText('No data yet');
  await page.getByRole('tab', { name: 'Guild War' }).click();
  await expect(page.locator('#player-select')).toContainText('Opponent Player');
  await expect(page.locator('#player-select')).not.toContainText('Home Player');
  await expect(page.locator('#player-chart-summary')).toContainText('1 attacks and 1 defenses across 1 wars');

  await page.goto(`/report-cards.html?guild=${other}`);
  await expect(page.getByRole('link', { name: 'Opponent Player' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Home Player' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Third Player' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Opponent Player' }).click();
  await expect(page.getByRole('heading', { name: 'Opponent Player' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Raid performance' })).toContainText('No data yet');
  await expect(page.getByRole('region', { name: 'War performance' })).toContainText('1,000');
  expect(loadedArchives).toEqual(['shared', 'shared', 'shared']);
  expect(rosterRequests).toEqual([`eq.${other}`, `eq.${other}`]);
  expect(raidRequests).toEqual([]);
});
