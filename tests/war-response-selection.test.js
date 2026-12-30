const test = require('node:test');
const assert = require('node:assert/strict');
const {
  selectPrimaryEventResponseData,
  selectSuccessfulEventResponseData
} = require('../src/lib/war-response-selection');

function response({ activity = 0, players = 0, guilds = 0 } = {}) {
  return {
    activityLogs: Array(activity).fill({}),
    playerData: Array(players).fill({}),
    guildData: Array(guilds).fill({})
  };
}

test('primary selection ranks activity, player, then guild counts', () => {
  const activityWinner = response({ activity: 2 });
  const playerWinner = response({ activity: 1, players: 2 });
  const guildWinner = response({ activity: 1, players: 1, guilds: 2 });

  assert.equal(selectPrimaryEventResponseData({
    eventResults: [
      { eventResultType: 'FAILURE', eventResponseData: playerWinner },
      { eventResultType: 'SUCCESS', eventResponseData: activityWinner },
      { eventResponseData: guildWinner }
    ]
  }), activityWinner);
  assert.equal(selectPrimaryEventResponseData({
    eventResults: [
      { eventResponseData: response({ activity: 1, players: 2 }) },
      { eventResponseData: response({ activity: 1, players: 3 }) }
    ]
  }).playerData.length, 3);
  assert.equal(selectPrimaryEventResponseData({
    eventResults: [
      { eventResponseData: response({ activity: 1, players: 1, guilds: 1 }) },
      { eventResponseData: guildWinner }
    ]
  }), guildWinner);
});

test('primary selection keeps source order on ties and falls back to the first response', () => {
  const first = response({ activity: 1 });
  const second = response({ activity: 1 });
  assert.equal(selectPrimaryEventResponseData({
    eventResults: [{ eventResponseData: first }, { eventResponseData: second }]
  }), first);

  const fallback = 'legacy response';
  assert.equal(selectPrimaryEventResponseData({
    eventResults: [{ eventResponseData: fallback }, { eventResponseData: null }]
  }), fallback);
});

test('primary selection returns null for absent or malformed result lists', () => {
  assert.equal(selectPrimaryEventResponseData(null), null);
  assert.equal(selectPrimaryEventResponseData({ eventResults: [] }), null);
  assert.equal(selectPrimaryEventResponseData({ eventResults: {} }), null);
});

test('successful selection filters by result type and ranks only by activity count', () => {
  const firstSuccess = response({ activity: 2, players: 1 });
  const tiedSuccess = response({ activity: 2, players: 50 });
  const moreActivity = response({ activity: 3 });
  const selected = selectSuccessfulEventResponseData({
    eventResults: [
      { eventResultType: 'FAILURE', eventResponseData: moreActivity },
      { eventResultType: 'SUCCESS', eventResponseData: firstSuccess },
      { eventResultType: 'SUCCESS', eventResponseData: tiedSuccess }
    ]
  });

  assert.equal(selected, firstSuccess);
});

test('successful selection returns null when no successful response exists', () => {
  assert.equal(selectSuccessfulEventResponseData(null), null);
  assert.equal(selectSuccessfulEventResponseData({
    eventResults: [{ eventResultType: 'FAILURE', eventResponseData: response({ activity: 5 }) }]
  }), null);
});
