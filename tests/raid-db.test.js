const test = require('node:test');
const assert = require('node:assert/strict');
const { upsertSeason } = require('../scripts/lib/raid-db');
const { shouldWriteToDatabase } = require('../scripts/fetch-guild-raid');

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
