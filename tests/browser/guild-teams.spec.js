const { test, expect } = require('@playwright/test');

const praetorians = '16551a8e-b3b6-4093-a046-fc1e2c7cdfd5';
const opponent = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const third = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const noWars = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

test('Guild Teams uses the viewed Guild wars without exposing the Praetorians library', async ({ page }) => {
  const requestedArchives = [];
  const siteKeys = [];
  const guilds = [
    { id: praetorians, name: '[TW] Praetorians of Terra' },
    { id: opponent, name: 'Opponent Guild' },
    { id: third, name: 'Third Guild' },
    { id: noWars, name: 'New Guild' }
  ];
  const wars = [
    { key: '00000001-0000-4000-8000-000000000001', guilds: [praetorians, opponent], unit: 'sharedUnit' },
    { key: '00000002-0000-4000-8000-000000000002', guilds: [praetorians, third], unit: 'homeOnlyUnit' },
    { key: '00000003-0000-4000-8000-000000000003', guilds: [opponent, third], unit: 'opponentOnlyUnit' }
  ];
  const warGuilds = war => war.guilds.map((id, side) => ({
    side, guild_id: id, name: guilds.find(guild => guild.id === id).name
  }));
  await page.route('**/rest/v1/**', route => {
    const url = new URL(route.request().url());
    const table = url.pathname.split('/').pop();
    if (table === 'guilds') return route.fulfill({ json: guilds });
    if (table === 'players') return route.fulfill({ json: [] });
    if (table === 'site_data') {
      const key = url.searchParams.get('key').slice(3);
      siteKeys.push(key);
      const values = {
        'portrait-map': { sharedUnit: 'shared.png', homeOnlyUnit: 'home.png', opponentOnlyUnit: 'opponent.png' },
        'image-manifest': [],
        'guild-teams': [{ name: 'Praetorians Secret Build', type: 'att', core: ['sharedUnit'], flex: [], mow: [] }]
      };
      return route.fulfill({ json: { value: values[key] } });
    }
    if (table === 'war_archives') {
      const key = url.searchParams.get('archive_key');
      if (!key) return route.fulfill({ json: wars.map(war => ({
        archive_key: war.key,
        wars: { started_at: '2026-01-01T00:00:00Z', ended_at: '2026-01-02T00:00:00Z', war_guilds: warGuilds(war) }
      })) });
      const war = wars.find(item => item.key === key.slice(3));
      requestedArchives.push(war.key);
      return route.fulfill({ json: {
        event_id: war.key, war_id: war.key,
        wars: { war_guilds: warGuilds(war), war_participants: [] }
      } });
    }
    if (table === 'war_battles') {
      const war = wars.find(item => item.key === url.searchParams.get('war_id').slice(3));
      return route.fulfill({ json: [0, 1].map(side => ({
        source_battle_id: `${war.key}-${side}`, attacking_side: side, fought_at: '2026-01-01T01:00:00Z',
        score: 100, war_battle_units: [
          { attacking: true, slot: 1, unit_id: `${war.guilds[side]}-attack` },
          { attacking: false, slot: 1, unit_id: `${war.guilds[1 - side]}-defense` }
        ], war_battle_buffs: []
      })) });
    }
    return route.fulfill({ json: [] });
  });

  await page.goto(`/guild-teams.html?guild=${opponent}`);
  await expect(page.getByText('No data yet', { exact: true })).toBeVisible();
  await expect(page.getByText('Praetorians Secret Build')).toHaveCount(0);
  await page.getByRole('button', { name: 'Team Builder', exact: true }).click();
  const stage = page.locator('#experiment-team-stage');
  await expect(stage).toContainText('Attack 2 | Defense 2');
  await stage.locator('summary').click();
  await expect(stage.locator(`section:has(h5:text-is("Attack")) [title^="${opponent}-attack"]`)).toBeVisible();
  await expect(stage.locator(`section:has(h5:text-is("Defense")) [title^="${opponent}-defense"]`)).toBeVisible();
  await expect(stage.locator(`[title^="${praetorians}-"], [title^="${third}-"]`)).toHaveCount(0);
  expect(requestedArchives.sort()).toEqual([wars[0].key, wars[2].key]);
  expect(siteKeys).not.toContain('guild-teams');

  await page.getByRole('button', { name: 'Library Builder', exact: true }).click();
  await expect(page.getByText('Praetorians Secret Build')).toHaveCount(0);
  await expect(page.locator('#builder-json-output')).not.toHaveValue(/Praetorians Secret Build/);

  requestedArchives.length = 0;
  await page.goto(`/guild-teams.html?guild=${noWars}`);
  await expect(page.getByText('No data yet', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Team Builder', exact: true }).click();
  await expect(stage).toContainText('Attack 0 | Defense 0');
  expect(requestedArchives).toEqual([]);
  expect(siteKeys).not.toContain('guild-teams');

  await page.goto('/guild-teams.html');
  await expect(page.getByText('Praetorians Secret Build')).toBeVisible();
  await page.getByRole('button', { name: 'Team Builder', exact: true }).click();
  await expect(stage).toContainText('Attack 2 | Defense 2');
  await stage.locator('summary').click();
  await expect(stage.locator(`section:has(h5:text-is("Attack")) [title^="${praetorians}-attack"]`)).toBeVisible();
  await expect(stage.locator(`section:has(h5:text-is("Defense")) [title^="${praetorians}-defense"]`)).toBeVisible();
  await expect(stage.locator(`[title^="${opponent}-"], [title^="${third}-"]`)).toHaveCount(0);
  expect(requestedArchives.sort()).toEqual([wars[0].key, wars[1].key]);
});
