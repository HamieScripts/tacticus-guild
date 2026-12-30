const test = require('node:test');
const assert = require('node:assert/strict');
const { resolveViewedGuild } = require('../src/lib/viewed-guild-state');

const home = { id: 'home', name: 'Praetorians of Terra' };
const other = { id: 'other', name: 'Other Guild' };

test('resolves explicit guilds without falling back when an ID is unknown', () => {
  assert.deepEqual(resolveViewedGuild(null, [other], home), { guild: home, unavailable: false });
  assert.deepEqual(resolveViewedGuild('other', [other], home), { guild: other, unavailable: false });
  assert.deepEqual(resolveViewedGuild('missing', [other], home), { guild: null, unavailable: true });
  assert.deepEqual(resolveViewedGuild('home', [], home), { guild: home, unavailable: false });
});
