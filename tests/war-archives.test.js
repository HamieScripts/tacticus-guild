const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { buildArchiveImport, syncArchive } = require('../scripts/import-war-archives');

const archiveKey = 'effdbc91-0bed-48b6-9300-850c24c4e0d1';
const rawArchive = require(`../data/war/${archiveKey}.json`);

test('archive opponent labels follow the viewed guild ID regardless of side or name', async () => {
  let guildId = 'a';
  const context = {
    window: {},
    ViewedGuild: { getViewedGuild: () => ({ id: guildId }) },
    SUPABASE_URL: 'https://example.test', SUPABASE_ANON_KEY: 'test',
    supabase: { createClient: () => ({ from: () => ({ select: () => ({
      order: () => ({ range: async () => ({ data: [{
        archive_key: archiveKey,
        wars: {
          started_at: '2026-09-01T00:00:00Z', ended_at: '2026-09-02T00:00:00Z',
          war_guilds: [
            { side: 2, guild_id: 'a', name: 'Renamed guild' },
            { side: 1, guild_id: 'b', name: '[TW] Praetorians of Terra' },
          ],
        },
      }] }) }),
    }) }) }) },
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/lib/supabase-data'), 'utf8'), context);
  assert.equal((await context.window.supabaseData.listArchivedWars())[0].label, '[TW] Praetorians of Terra (2026-09-02)');
  guildId = 'b';
  assert.equal((await context.window.supabaseData.listArchivedWars())[0].label, 'Renamed guild (2026-09-02)');
});

test('rejects changes to an already published war archive', async () => {
  const archive = buildArchiveImport(archiveKey, rawArchive);
  const db = { rpc: async (name, args) => {
    assert.equal(name, 'import_checked_war_archive');
    return { error: args.checksum === 'original' ? null : { message: 'has changed; review required' } };
  } };
  await syncArchive(db, archive, 'original');
  await assert.rejects(syncArchive(db, archive, 'changed'), /has changed; review required/);
});

test('reads site metadata from Supabase and reports missing records', async () => {
  const requests = [];
  const context = {
    window: {},
    SUPABASE_URL: 'https://example.test',
    SUPABASE_ANON_KEY: 'test',
    supabase: { createClient: () => ({ from: table => ({
      select: () => ({ eq: (field, key) => ({
        maybeSingle: async () => {
          requests.push([table, field, key]);
          return { data: key === 'portrait-map' ? { value: { hero: 'hero.png' } } : null };
        }
      }) })
    }) }) }
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/lib/supabase-data'), 'utf8'), context);
  const { getSiteData } = context.window.supabaseData;
  assert.equal((await getSiteData('portrait-map')).hero, 'hero.png');
  assert.equal((await getSiteData('portrait-map')).hero, 'hero.png');
  assert.equal(await getSiteData('missing-sprite', { optional: true }), null);
  await assert.rejects(getSiteData('missing-sprite'), /unavailable/);
  assert.equal(requests.length, 2);
});

test('persists Supabase timing preferences and omits query parameters', async () => {
  const messages = [];
  const stored = new Map();
  const response = { status: 200 };
  let request;
  let now = 0;
  const context = {
    window: {
      location: { search: '' },
      localStorage: { getItem: key => stored.get(key), setItem: (key, value) => stored.set(key, value) },
    }, URL, URLSearchParams,
    SUPABASE_URL: 'https://example.test', SUPABASE_ANON_KEY: 'test',
    performance: { now: () => (now += 12.5) },
    console: { info: message => messages.push(message) },
    setTimeout: () => {},
    fetch: async (url, options) => {
      assert.equal(options.cache, 'no-store');
      if (options.method === 'POST') throw new Error('offline');
      return response;
    },
    supabase: { createClient: (url, key, options) => {
      request = options.global.fetch;
      return { from: () => ({ select: async () => ({ error: {} }) }) };
    } },
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/lib/supabase-data'), 'utf8'), context);
  await assert.rejects(context.window.supabaseData.getPlayers(), /Player database is unavailable/);
  const url = 'https://example.test/rest/v1/war_battles?war_id=eq.player-data';
  assert.equal(await request(url), response);
  assert.deepEqual(messages, []);
  context.window.location.search = '?tab=attacks&dbTiming=1';
  assert.equal(await request(url), response);
  assert.equal(stored.get('dbTiming'), '1');
  context.window.location.search = '';
  await assert.rejects(request(url, { method: 'POST' }), /offline/);
  context.window.location.search = '?dbTiming=0';
  assert.equal(await request(url), response);
  assert.equal(stored.get('dbTiming'), '0');
  context.window.location.search = '';
  assert.equal(await request(url), response);
  assert.deepEqual(messages, [
    '[Supabase] GET /rest/v1/war_battles (200) 12.5 ms',
    '[Supabase] POST /rest/v1/war_battles (network error) 12.5 ms',
  ]);
});

test('imports only finished battles and relates them to both guilds and the roster', () => {
  const archive = buildArchiveImport(archiveKey, rawArchive);
  const source = rawArchive.eventResults[0];
  const finished = source.eventResponseData.activityLogs.filter(log => log.type === 'battleFinished');
  assert.equal(archive.archive_event_id, source.eventId);
  assert.equal(archive.guild_rows.length, 2);
  assert.equal(archive.battle_rows.length, finished.length);
  assert.deepEqual(archive.battle_rows.map(row => row.log), finished);
  const participants = new Map(archive.participant_rows.map(row => [row.player_id, row]));
  for (const player of source.eventResponseData.playerData) assert.ok(participants.has(player.userId));
  for (const row of archive.battle_rows) {
    assert.equal(participants.get(row.attacker_id).guild_id, row.attacker_guild_id);
    assert.notEqual(row.attacker_guild_id, row.defender_guild_id);
  }
  assert.throws(() => buildArchiveImport('current', {}), /successful event/);
});

test('loads archived battles only from Supabase and rejects live war requests', async () => {
  const requests = [];
  const selectedBattleColumns = [];
  const largeArchiveKey = 'large-war';
  const battle = {
    source_battle_id: 'battle', source_user_id: 'attacker', attacking_side: 1,
    fought_at: '2026-09-01T10:00:00.123Z', score: null, abandoned: false, zone_type: 'HQ',
    attacker_user_id: 'attacker', attacker_power: 100, defender_user_id: 'defender',
    war_battle_units: [
      { attacking: false, slot: 2, unit_id: 'second', remaining_hp_before: null, remaining_hp_after: 0 },
      { attacking: false, slot: 0, unit_id: 'defender-machine', progression_index: null },
      { attacking: true, slot: 0, unit_id: 'attacker-machine', progression_index: 3 },
      { attacking: false, slot: 1, unit_id: 'first', remaining_hp_before: 0, remaining_hp_after: null },
    ],
    war_battle_buffs: [{ slot: 1, ability_id: 'buff', scope: 'defender' }],
  };
  const context = {
    window: {},
    ViewedGuild: require('../src/lib/viewed-guild'),
    SUPABASE_URL: 'https://example.test',
    SUPABASE_ANON_KEY: 'test',
    setTimeout: () => {},
    fetch: async (url) => {
      requests.push(url);
      return { ok: true, json: async () => ({ fromJson: true }), headers: { get: () => 'last-modified' } };
    },
    supabase: { createClient: () => ({ from: (table) => {
      requests.push(table);
      if (table === 'war_archives') return { select: columns => ({
        order: () => ({ range: async () => {
          assert.match(columns, /war_guilds\(side,guild_id,name\)/);
          return { data: [{
          archive_key: archiveKey,
          wars: {
            started_at: battle.fought_at,
            ended_at: battle.fought_at,
            war_guilds: [{ side: 1, guild_id: 'opponent', name: 'Opponent' }, { side: 2, guild_id: '16551a8e-b3b6-4093-a046-fc1e2c7cdfd5', name: 'Renamed guild' }],
          },
          }] };
        } }),
        eq: (field, value) => {
          assert.doesNotMatch(columns, /war_battles\(/);
          const query = {
            order: () => query,
            limit: () => query,
            maybeSingle: async () => ({ data: [archiveKey, largeArchiveKey].includes(value) ? {
              event_id: 'event',
              war_id: value,
              wars: {
                war_guilds: [{ side: 2, guild_id: 'second-guild' }, { side: 1, guild_id: 'first-guild' }],
                war_participants: [{ player_id: 'attacker', display_name: 'Attacker' }],
              },
            } : null }),
          };
          return query;
        },
      }) };
      let warId;
      const query = {
        select: columns => { selectedBattleColumns.push(columns); return query; },
        eq: (field, value) => { assert.equal(field, 'war_id'); warId = value; return query; },
        order: () => query,
        range: async (from, to) => {
          if (from === 0) {
            assert.equal(to, 999);
            const rows = warId === largeArchiveKey ? Array(1000).fill(battle) : [battle];
            const scoringOnly = !String(selectedBattleColumns.at(-1)).includes('progression_index');
            return { data: scoringOnly ? rows.map(row => ({ ...row, abandoned: true })) : rows };
          }
          assert.deepEqual([from, to], [1000, 1999]);
          return { data: [{ ...battle, source_battle_id: 'overflow' }] };
        },
      };
      assert.equal(table, 'war_battles');
      return query;
    } }) },
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/lib/supabase-data'), 'utf8'), context);
  const { listArchivedWars, loadWarDataset } = context.window.supabaseData;
  await assert.rejects(loadWarDataset({ key: 'current' }), /Missing war archive key/);
  assert.deepEqual(requests, []);
  const [archive] = await listArchivedWars();
  assert.equal(archive.archiveKey, archiveKey);
  assert.equal(archive.label, 'Opponent (2026-09-01)');
  assert.deepEqual(JSON.parse(JSON.stringify(archive.guilds)), [
    { teamIndex: 1, guildId: 'opponent', name: 'Opponent' },
    { teamIndex: 2, guildId: '16551a8e-b3b6-4093-a046-fc1e2c7cdfd5', name: 'Renamed guild' },
  ]);
  const loaded = await loadWarDataset(archive);
  const { guildData, playerData, activityLogs } = JSON.parse(JSON.stringify(loaded.data.eventResults[0].eventResponseData));
  assert.deepEqual(guildData.map(guild => guild.guildId), ['first-guild', 'second-guild']);
  assert.deepEqual(playerData, [{ userId: 'attacker', displayName: 'Attacker' }]);
  assert.deepEqual(activityLogs, [{
    type: 'battleFinished', id: 'battle', userId: 'attacker', teamIndex: 1,
    createdOn: Date.parse(battle.fought_at), zone: { type: 'HQ' },
    attacker: { userId: 'attacker', lineupPower: 100, units: [], machineOfWar: { unitId: 'attacker-machine', progressionIndex: 3 } },
    defender: { userId: 'defender', units: [
      { unitId: 'first', remainingHPBefore: 0 }, { unitId: 'second', remainingHPAfter: 0 },
    ], machineOfWar: { unitId: 'defender-machine' } },
    buffs: [{ abilityId: 'buff', scope: 'defender' }],
  }]);
  assert.equal(await loadWarDataset({ archiveKey }).then(result => result.data), loaded.data);
  assert.deepEqual(requests, ['war_archives', 'war_archives', 'war_battles']);
  const missingKey = '00000000-0000-0000-0000-000000000001';
  await assert.rejects(loadWarDataset({ archiveKey: missingKey }), /unavailable/);
  assert.deepEqual(requests, ['war_archives', 'war_archives', 'war_battles', 'war_archives']);
  const largeWar = await loadWarDataset({ archiveKey: largeArchiveKey });
  const largeWarLogs = largeWar.data.eventResults[0].eventResponseData.activityLogs;
  assert.equal(largeWarLogs.length, 1001);
  assert.equal(largeWarLogs.at(-1).id, 'overflow');
  assert.deepEqual(requests.slice(-3), ['war_archives', 'war_battles', 'war_battles']);

  const scoringWar = await loadWarDataset({ archiveKey }, { scoringOnly: true });
  const [scoringLog] = scoringWar.data.eventResults[0].eventResponseData.activityLogs;
  assert.equal(scoringLog.abandoned, true);
  assert.equal(scoringLog.zone.type, 'HQ');
  assert.equal(scoringLog.defender.units[0].remainingHPBefore, 0);
  assert.match(selectedBattleColumns.at(-1), /abandoned/);
  assert.match(selectedBattleColumns.at(-1), /war_battle_units/);
  assert.match(selectedBattleColumns.at(-1), /war_battle_buffs/);
});