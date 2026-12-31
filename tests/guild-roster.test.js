const test = require('node:test');
const assert = require('node:assert/strict');
const { syncGuildRoster } = require('../scripts/lib/guild-roster');

const guild = {
  guildId: '16551a8e-b3b6-4093-a046-fc1e2c7cdfd5',
  guildTag: 'XXPQS',
  name: 'Guild',
  members: [{ userId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' }]
};

test('syncs a validated roster in one database operation', async () => {
  let call;
  const client = { rpc: async (name, args) => { call = { name, args }; return { error: null }; } };
  assert.equal(await syncGuildRoster(client, guild), 1);
  assert.equal(call.name, 'replace_guild_roster');
  assert.deepEqual(call.args.p_member_ids, [guild.members[0].userId]);
});

test('rejects empty or invalid rosters and surfaces database failures', async () => {
  const client = { rpc: async () => { throw new Error('must not write'); } };
  await assert.rejects(syncGuildRoster(client, { ...guild, members: [] }), /previous roster was preserved/);
  await assert.rejects(syncGuildRoster(client, { ...guild, members: [{ userId: 'invalid' }] }), /previous roster was preserved/);
  await assert.rejects(syncGuildRoster({ rpc: async () => ({ error: { message: 'unavailable' } }) }, guild), /unavailable/);
});
