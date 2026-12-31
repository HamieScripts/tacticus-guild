const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { upsertSeason } = require('../scripts/lib/raid-db');
const { shouldWriteToDatabase } = require('../scripts/fetch-guild-raid');

test('raid summaries retry only the failed page without duplicating earlier rows', async () => {
  const ranges = [];
  const delays = [];
  const warnings = [];
  const firstPage = Array.from({ length: 1000 }, (_, index) => ({ player_id: String(index), season: 8 }));
  const query = {
    select: () => query, order: () => query, in: () => query,
    range: async (from, to) => {
      ranges.push([from, to]);
      if (ranges.length === 2) return { status: 503, error: { message: 'unavailable' } };
      return { status: 200, data: from === 0 ? firstPage : [{ player_id: 'last', season: 8 }] };
    },
  };
  const context = {
    window: {}, SUPABASE_URL: 'https://example.test', SUPABASE_ANON_KEY: 'test',
    supabase: { createClient: () => ({ from: () => query }) },
    console: { warn: message => warnings.push(message) },
    setTimeout: (resolve, delay) => { delays.push(delay); resolve(); },
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/lib/supabase-data'), 'utf8'), context);
  const rows = await context.window.supabaseData.getRaidPlayerSummaries([8]);
  assert.deepEqual(Array.from(rows), [...firstPage, { player_id: 'last', season: 8 }]);
  assert.deepEqual(ranges, [[0, 999], [1000, 1999], [1000, 1999]]);
  assert.deepEqual(delays, [250]);
  assert.equal(warnings.length, 1);
});

test('raid fetching writes to the database only when explicitly requested', () => {
  assert.equal(shouldWriteToDatabase([]), false);
  assert.equal(shouldWriteToDatabase(['--no-db']), false);
  assert.equal(shouldWriteToDatabase(['--write-db']), true);
  assert.throws(() => shouldWriteToDatabase(['--write-db', '--no-db']), /either/);
});

test('replaces a raid season in a single database operation', async () => {
  const calls = [];
  const client = {
    rpc: async (name, args) => {
      calls.push({ name, args });
      return { error: null };
    }
  };
  const result = await upsertSeason(client, {
    season: 123,
    guild: { guildTag: 'TEST' },
    entries: [{ userId: 'player', damageDealt: 42, heroDetails: [{ unitId: 'hero', power: 100 }] }]
  });
  assert.deepEqual(result, { season: 123, entries: 1 });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].name, 'replace_raid_season');
  assert.equal(calls[0].args.season_row.damage, 42);
  assert.equal(calls[0].args.entry_rows[0].unit_id_1, 'hero');
});

test('surfaces a failed raid replacement', async () => {
  await assert.rejects(
    upsertSeason({ rpc: async () => ({ error: { message: 'database unavailable' } }) },
      { season: 123, guild: { guildTag: 'TEST' }, entries: [] }),
    /database unavailable/
  );
});

test('rejects invalid raid payloads before replacing published data', async () => {
  const client = { rpc: () => { throw new Error('must not write'); } };
  await assert.rejects(upsertSeason(client, { season: 123, entries: [] }), /guild tag/);
  await assert.rejects(upsertSeason(client, { season: 123, guild: { guildTag: 'TEST' } }), /valid entries/);
});
