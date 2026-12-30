const test = require('node:test');
const assert = require('node:assert/strict');
const { getViewedGuild, guildIdForRaidTag, filterGuildWars } = require('../src/lib/viewed-guild');
const { resolveViewedGuild } = require('../src/lib/viewed-guild-state');

test('the Praetorians raid tag resolves to the viewed Guild game ID', () => {
  assert.equal(guildIdForRaidTag('xxpqs'), getViewedGuild().id);
  assert.equal(guildIdForRaidTag('other'), null);
});

const home = { id: 'home', name: 'Praetorians of Terra' };
const other = { id: 'other', name: 'Other Guild' };

test('only archives involving the requested guild are selected', () => {
  const wars = [
    { key: 'against-other', guilds: [{ guildId: 'home' }, { guildId: 'other' }] },
    { key: 'unrelated', guilds: [{ guildId: 'home' }, { guildId: 'third' }] },
    { key: 'unknown', guilds: [] }
  ];
  assert.deepEqual(filterGuildWars(wars, other.id).map(war => war.key), ['against-other']);
  assert.deepEqual(filterGuildWars(wars, 'missing'), []);
});

test('resolves explicit guilds without falling back when an ID is unknown', () => {
  assert.deepEqual(resolveViewedGuild(null, [other], home), { guild: home, unavailable: false });
  assert.deepEqual(resolveViewedGuild('other', [other], home), { guild: other, unavailable: false });
  assert.deepEqual(resolveViewedGuild('missing', [other], home), { guild: null, unavailable: true });
  assert.deepEqual(resolveViewedGuild('home', [], home), { guild: home, unavailable: false });
});
