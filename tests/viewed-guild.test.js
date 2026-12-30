const test = require('node:test');
const assert = require('node:assert/strict');
const { getViewedGuild, guildIdForRaidTag } = require('../src/lib/viewed-guild');

test('the Praetorians raid tag resolves to the viewed Guild game ID', () => {
  assert.equal(guildIdForRaidTag('xxpqs'), getViewedGuild().id);
  assert.equal(guildIdForRaidTag('other'), null);
});
