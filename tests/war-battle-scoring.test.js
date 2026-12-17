const test = require('node:test');
const assert = require('node:assert/strict');
const { assessWarBattle } = require('../src/lib/war-battle-scoring');

test('assesses configured zone scores and applies each recognized buff once', () => {
  const assessment = assessWarBattle({
    score: 41600,
    zone: { type: 'HQ' },
    buffs: [{ abilityId: 'EnvFortified' }, { abilityId: 'EnvFortified' }],
    defender: { units: [{ startHPBefore: 100, remainingHPBefore: 100, remainingHPAfter: 100 }] }
  });

  assert.deepEqual({ ...assessment, skillRating: Math.round(assessment.skillRating) }, {
    hasScore: true,
    rawScore: 41600,
    score: 1600,
    tileScore: 40000,
    abandoned: false,
    defended: true,
    cleanup: false,
    easyGame: false,
    outcome: 'loss',
    skillRating: 164
  });
});

test('treats missing and null scores as unavailable and numeric zero as a loss', () => {
  assert.equal(assessWarBattle({}).outcome, 'unavailable');
  assert.equal(assessWarBattle({ score: null }).hasScore, false);
  assert.equal(assessWarBattle({ score: 0 }).hasScore, true);
  assert.equal(assessWarBattle({ score: 0 }).outcome, 'loss');
});

test('abandoned battles count as attempts but contribute no score or rating', () => {
  const assessment = assessWarBattle({ score: 41600, zone: { type: 'HQ' }, abandoned: true });

  assert.equal(assessment.hasScore, true);
  assert.equal(assessment.outcome, 'abandoned');
  assert.equal(assessment.score, 0);
  assert.equal(assessment.tileScore, 0);
  assert.equal(assessment.skillRating, 0);
});

test('uses canonical unit IDs before aliases and recognizes aliases on machines of war', () => {
  assert.equal(assessWarBattle({
    score: 1000,
    attacker: { units: [{ unitId: 'spaceMarine', unitTypeId: 'templNpc1Initiate' }] }
  }).easyGame, false);
  assert.equal(assessWarBattle({
    score: 1000,
    defender: { machineOfWar: { unitTypeId: 'templNpc1Initiate' } }
  }).easyGame, true);
});

test('keeps the existing HP rules for Easy Game battles', () => {
  const assessment = assessWarBattle({
    score: 1000,
    attacker: { units: [{ unitId: 'spaceMarine' }] },
    defender: { units: [{ unitId: 'templNpc1Initiate' }] }
  });

  assert.equal(assessment.easyGame, true);
  assert.equal(assessment.cleanup, true);
  assert.equal(assessment.defended, false);
  assert.equal(assessment.outcome, 'win');
  assert.equal(assessment.skillRating, 15);
});

test('does not infer an unconfigured tile bonus from the score amount', () => {
  const assessment = assessWarBattle({ score: 31500, zone: { type: 'UnknownZone' } });

  assert.equal(assessment.score, 1600);
  assert.equal(assessment.tileScore, 0);
});
