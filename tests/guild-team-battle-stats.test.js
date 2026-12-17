const test = require('node:test');
const assert = require('node:assert/strict');
const {
  buildBattleLogEntry,
  buildTeamCompAggregate,
  getPerspectiveOutcome
} = require('../src/guild-teams');

test('guild team battle results share outcomes and count non-scoring attempts', () => {
  const dataset = { key: 'war-1', label: 'War 1' };
  const guildNames = new Map([[1, 'Our guild'], [2, 'Opponent']]);
  const playerNames = new Map([['player-1', 'Player One']]);
  const allTeamIndexes = [1, 2];
  const makeEntry = (battle) => buildBattleLogEntry({
    type: 'battleFinished',
    teamIndex: 1,
    userId: 'player-1',
    attacker: { userId: 'player-1', units: [{ unitId: 'unitA' }] },
    defender: {
      userId: 'opponent',
      units: [{ unitId: 'unitB', startHPBefore: 100, remainingHPBefore: 100 }]
    },
    ...battle
  }, dataset, guildNames, playerNames, allTeamIndexes);
  const zeroScore = makeEntry({ score: 0 });
  const unavailable = makeEntry({ score: null });
  const abandoned = makeEntry({ score: 1000, abandoned: true });

  assert.equal(zeroScore.outcome, 'loss');
  assert.equal(getPerspectiveOutcome(zeroScore, 'defense').outcome, 'win');
  assert.equal(unavailable.outcome, 'unavailable');
  assert.equal(abandoned.outcome, 'abandoned');

  const [aggregate] = buildTeamCompAggregate([zeroScore, unavailable, abandoned], 'attack');
  assert.equal(aggregate.uses, 3);
  assert.equal(aggregate.totalScore, 0);
  assert.equal(aggregate.losses, 1);
  assert.equal(aggregate.wins, 0);
});
