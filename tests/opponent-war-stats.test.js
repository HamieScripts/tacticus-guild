const test = require('node:test');
const assert = require('node:assert/strict');

global.location = { search: '?guild=opponent' };
const { buildWarPlayerStats } = require('../src/player-page');
const { buildWarStats } = require('../src/lib/report-card-metrics');

test('opponent war scores use their side for attacks, defenses and report cards', () => {
  const eventResponseData = {
    guildData: [{ teamIndex: 1, guildId: 'home' }, { teamIndex: 2, guildId: 'opponent' }],
    playerData: [{ userId: 'other', displayName: 'Opponent Player' }],
    activityLogs: [
      { id: 'one', type: 'battleFinished', userId: 'home-player', teamIndex: 1, score: 500, defender: { userId: 'other' } },
      { id: 'two', type: 'battleFinished', userId: 'other', teamIndex: 2, score: 1000, defender: { userId: 'home-player' } }
    ]
  };
  const stats = buildWarPlayerStats({ key: 'war', label: 'War' }, eventResponseData);
  assert.deepEqual(stats.perPlayer.get('other'), { attackScores: [1000], defenseScores: [500] });
  assert.equal(stats.perPlayer.has('home-player'), false);
  const report = buildWarStats({ eventResults: [{ eventResultType: 'SUCCESS', eventResponseData }] });
  assert.equal(report.players.get('other').totalScore, 1000);
  assert.equal(report.players.has('home-player'), false);

  eventResponseData.guildData[1].guildId = 'third';
  assert.equal(buildWarPlayerStats({ key: 'war' }, eventResponseData).perPlayer.size, 0);
  assert.equal(buildWarStats({ eventResults: [{ eventResultType: 'SUCCESS', eventResponseData }] }).players.size, 0);
});
