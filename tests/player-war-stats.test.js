const test = require('node:test');
const assert = require('node:assert/strict');
const { buildWarPlayerStats } = require('../src/player-page');

test('player war stats use shared scoring and keep all attempts in averages', () => {
  const war = buildWarPlayerStats(
    { key: 'war-1', label: 'War 1' },
    {
      guildData: [
        { teamIndex: 1, name: '[TW] Praetorians of Terra' },
        { teamIndex: 2, name: 'Opponent' }
      ],
      activityLogs: [
        { type: 'battleFinished', userId: 'player-1', teamIndex: 1, score: 0 },
        { type: 'battleFinished', userId: 'player-1', teamIndex: 1, score: null },
        { type: 'battleFinished', userId: 'player-1', teamIndex: 1, score: 1000, abandoned: true },
        { type: 'battleFinished', userId: 'player-1', teamIndex: 1, score: 41600, zone: { type: 'HQ' } },
        {
          type: 'battleFinished',
          userId: 'opponent',
          teamIndex: 2,
          score: 1000,
          defender: { userId: 'player-1' }
        }
      ]
    }
  );
  const player = war.perPlayer.get('player-1');

  assert.deepEqual(player.attackScores, [0, 0, 0, 1600]);
  assert.deepEqual(player.defenseScores, [1000]);
});

test('player war stats follow the viewed guild ID even when names and sides change', () => {
  const war = buildWarPlayerStats({ key: 'war', label: 'War' }, {
    guildData: [
      { teamIndex: 1, guildId: 'other', name: '[TW] Praetorians of Terra' },
      { teamIndex: 2, guildId: '16551a8e-b3b6-4093-a046-fc1e2c7cdfd5', name: 'Renamed guild' }
    ],
    activityLogs: [
      { type: 'battleFinished', userId: 'viewed-player', teamIndex: 2, score: 1000 },
      { type: 'battleFinished', userId: 'other-player', teamIndex: 1, score: 500 }
    ]
  });
  assert.deepEqual(war.perPlayer.get('viewed-player').attackScores, [1000]);
  assert.equal(war.perPlayer.has('other-player'), false);
});
