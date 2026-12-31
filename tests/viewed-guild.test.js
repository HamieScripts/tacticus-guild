const test = require('node:test');
const assert = require('node:assert/strict');
const { getViewedGuild, defaultGuild, guildIdForRaidTag, guildIdForWarGuild, filterGuildWars } = require('../src/lib/viewed-guild');
const { resolveViewedGuild } = require('../src/lib/viewed-guild-state');

test('the Praetorians raid tag resolves to the viewed Guild game ID', () => {
  assert.equal(guildIdForRaidTag('xxpqs'), getViewedGuild().id);
  assert.equal(guildIdForRaidTag('other'), null);
});

test('war Guild entries resolve by ID or the Praetorians raid tag', () => {
  assert.equal(guildIdForWarGuild({ guildId: 'other', guildTag: 'XXPQS' }), 'other');
  assert.equal(guildIdForWarGuild({ guildTag: 'xxpqs' }), defaultGuild.id);
  assert.equal(guildIdForWarGuild({ guildTag: 'other' }), null);
});

const guildA = { id: 'guild-a', name: 'Guild A' };
const other = { id: 'other', name: 'Other Guild' };

test('only archives involving the requested guild are selected', () => {
  const wars = [
    { key: 'against-other', guilds: [{ guildId: 'guild-a' }, { guildId: 'other' }] },
    { key: 'raid-tag', guilds: [{ raidTag: 'XXPQS' }] },
    { key: 'unrelated', guilds: [{ guildId: 'guild-a' }, { guildId: 'third' }] },
    { key: 'unknown', guilds: [] }
  ];
  assert.deepEqual(filterGuildWars(wars, other.id).map(war => war.key), ['against-other']);
  assert.deepEqual(filterGuildWars(wars, defaultGuild.id).map(war => war.key), ['raid-tag']);
  assert.deepEqual(filterGuildWars(wars, 'missing'), []);
});

test('resolves explicit guilds without falling back when an ID is unknown', () => {
  assert.deepEqual(resolveViewedGuild(null, [other], guildA), { guild: guildA, unavailable: false });
  assert.deepEqual(resolveViewedGuild('other', [other], guildA), { guild: other, unavailable: false });
  assert.deepEqual(resolveViewedGuild('missing', [other], guildA), { guild: null, unavailable: true });
  assert.deepEqual(resolveViewedGuild('guild-a', [], guildA), { guild: guildA, unavailable: false });
});
