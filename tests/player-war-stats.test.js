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
