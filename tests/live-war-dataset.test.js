const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const { shouldDisplayCurrentDataset, isEasyGameBattle, buildSnapshot, getCoreScore, getEasyGameBadgeHtml, filterLeaderboardRowsByName } = require('../src/app.js');

test('opening a token table loads only the selected war even in a multi-war season', async () => {
  const requests = [];
  const war = require('../data/war/effdbc91-0bed-48b6-9300-850c24c4e0d1.json');
  let releaseHistory;
  let historyRequested;
  const historyGate = new Promise(resolve => { releaseHistory = resolve; });
  const historyStarted = new Promise(resolve => { historyRequested = resolve; });
  const archives = ['selected', 'other', 'older'].map(key => ({ key, label: key, archiveKey: key }));
  const params = new URLSearchParams('dataset=selected');
  const context = vm.createContext({
    URLSearchParams,
    WarBattleScoring: require('../src/lib/war-battle-scoring'),
    TacticusScoreSplitter: require('../src/consts/score-splitter'),
    window: {
      location: { search: '?dataset=selected' },
      supabaseData: {
        listArchivedWars: async () => { requests.push('catalog'); return archives; },
        loadWarDataset: async ({ key }) => {
          requests.push(key);
          if (key === 'older') {
            historyRequested();
            await historyGate;
          }
          return { data: key === 'other' ? war : {} };
        },
      },
    },
    fetch: async () => ({ ok: true, json: async () => ({}) }),
    AppNav: { get: key => params.get(key), getParams: () => params, renderBreadcrumb() {} },
  });
  vm.runInContext(fs.readFileSync(require.resolve('../src/app.js'), 'utf8'), context);
  context.document = { getElementById: () => null, addEventListener() {} };
  const page = fs.readFileSync(require.resolve('../guild-wars.html'), 'utf8');
  const navigation = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)]
    .find(([, script]) => script.includes('function applyWarTabsFromUrl'))[1];
  vm.runInContext(navigation, context);
  for (const name of [
    'updateDatasetInUrl', 'renderDatasetTabs', 'setupLeaderboardLayoutToggle', 'setupLeaderboardSortButtons',
    'setupLeaderboardSearch', 'setupLegendVisibilityToggle', 'loadBattleLogFiltersFromUrl', 'setupBattleLogFilters',
    'setWarSummaryVisibility', 'renderWarSeasonCards', 'renderGuildTokenProjectionTable', 'renderGuildTabs',
    'renderTable', 'initializePortraitMapper', 'setupDefencesPlayerSearch', 'setupAttacksPlayerSearch',
    'renderLastUpdated', 'renderActiveGuild',
  ]) context[name] = () => {};
  vm.runInContext(`seasonGroups = [{ entries: [
    ['selected', { label: 'Selected war' }], ['other', { label: 'Other war' }]
  ] }];`, context);
  let pickerKeys;
  context.renderWarSeasonCards = entries => { pickerKeys = Array.from(entries, ([key]) => key); };

  context.applyWarTabsFromUrl();
  await context.loadGuildData();
  assert.deepEqual(requests, ['catalog', 'selected']);
  assert.deepEqual(pickerKeys, ['selected', 'other']);

  vm.runInContext(`activeDatasetKey = 'other';`, context);
  await context.loadGuildData();
  assert.deepEqual(requests, ['catalog', 'selected', 'other']);

  params.set('tab', 'attacks');
  params.set('warView', 'log');
  context.applyWarTabsFromUrl();
  params.delete('warView');
  context.applyWarTabsFromUrl();
  context.applyWarTabsFromUrl();
  const historyLoad = context.initWarTeamHistoryTab('attack');
  try {
    await historyStarted;
    assert.ok(vm.runInContext("attackWarRows.some(row => row.datasetKey === 'other')", context));
    assert.equal(vm.runInContext("warTeamHistoryReady.has('attack')", context), false);
  } finally {
    releaseHistory();
  }
  await historyLoad;
  assert.deepEqual(requests, ['catalog', 'selected', 'other', 'other', 'selected', 'older']);
});

test('shows a populated live-war payload', () => {
  const payload = {
    eventResults: [{
      eventResultType: 'SUCCESS',
      eventResponseData: {
        activityLogs: [{ type: 'playerClaimedZone' }],
        playerData: [{ userId: '1', displayName: 'Test Player' }],
        guildData: [{ teamIndex: 1, name: 'Test Guild' }]
      }
    }]
  };

  assert.equal(shouldDisplayCurrentDataset(payload), true);
});

test('hides an empty live-war payload', () => {
  assert.equal(shouldDisplayCurrentDataset({}), false);
});

test('marks battles with templNpc1Initiate as easy games', () => {
  const battle = {
    attacker: { units: [{ unitId: 'spaceMarine' }] },
    defender: { units: [{ unitId: 'templNpc1Initiate' }, { unitId: 'templNpc1Initiate' }] }
  };

  assert.equal(isEasyGameBattle(battle), true);
});

test('detects easy games from the raw live-war battle log shape', () => {
  const battle = {
    attacker: {
      userId: 'u1',
      units: [{ unitId: 'spaceMarine' }]
    },
    defender: {
      userId: 'u2',
      units: [{ unitId: 'templNpc1Initiate' }, { unitId: 'templNpc1Initiate' }]
    }
  };

  assert.equal(isEasyGameBattle(battle), true);
});

test('preserves easy-game flags on guild war token cells', () => {
  const teams = [
    { teamIndex: 1, name: 'Guild One' },
    { teamIndex: 2, name: 'Guild Two' }
  ];

  const data = {
    eventResults: [{
      eventResponseData: {
        guildData: teams,
        playerData: [{ userId: 'u1', displayName: 'Player One' }],
        activityLogs: [{
          type: 'battleFinished',
          userId: 'u1',
          teamIndex: 1,
          score: 100,
          createdOn: 1,
          zone: { type: 'Trenches1', visualId: 'trenches' },
          attacker: {
            userId: 'u1',
            units: [{ unitId: 'spaceMarine' }]
          },
          defender: {
            userId: 'u2',
            units: [{ unitId: 'templNpc1Initiate' }]
          }
        }]
      }
    }]
  };

  const snapshots = buildSnapshot(data);
  const token = snapshots[0].players[0].tokens[0];

  assert.equal(Boolean(token.easyGame), true);
});

test('preserves easy-game markers in guild snapshot token rows', () => {
  const payload = {
    eventResults: [{
      eventResponseData: {
        guildData: [{ teamIndex: 1, name: 'Guild One' }, { teamIndex: 2, name: 'Guild Two' }],
        playerData: [{ userId: 'p1', displayName: 'Player One' }, { userId: 'p2', displayName: 'Player Two' }],
        activityLogs: [{
          type: 'battleFinished',
          userId: 'p1',
          teamIndex: 1,
          score: 1600,
          attacker: { userId: 'p1', units: [{ unitId: 'spaceMarine' }] },
          defender: { userId: 'p2', units: [{ unitId: 'templNpc1Initiate' }] },
          createdOn: 1
        }]
      }
    }]
  };

  const snapshots = buildSnapshot(payload);
  const token = snapshots[0]?.players.find((player) => player.userId === 'p1')?.tokens[0];
  assert.equal(Boolean(token?.easyGame), true);
});

test('easy games use the shared cleanup rule and reduce skill rating by 0.1', () => {
  const payload = {
    eventResults: [{
      eventResponseData: {
        guildData: [{ teamIndex: 1, name: 'Guild One' }],
        playerData: [{ userId: 'p1', displayName: 'Player One' }],
        activityLogs: [{
          type: 'battleFinished',
          userId: 'p1',
          teamIndex: 1,
          score: 1000,
          createdOn: 1,
          zone: { type: 'Trenches1', visualId: 'trenches' },
          attacker: { userId: 'p1', units: [{ unitId: 'spaceMarine' }] },
          defender: { userId: 'p2', units: [{ unitId: 'templNpc1Initiate' }] }
        }]
      }
    }]
  };

  const snapshots = buildSnapshot(payload);
  const token = snapshots[0].players[0].tokens[0];

  assert.equal(token.skillRating, 15);
});

test('guild snapshots share unavailable, zero, abandoned, and configured zone scoring', () => {
  const snapshots = buildSnapshot({
    eventResults: [{
      eventResponseData: {
        guildData: [{ teamIndex: 1, name: 'Our guild' }, { teamIndex: 2, name: 'Opponent' }],
        playerData: [{ userId: 'p1', displayName: 'Player One' }],
        activityLogs: [
          { type: 'battleFinished', userId: 'p1', teamIndex: 1, score: 0 },
          { type: 'battleFinished', userId: 'p1', teamIndex: 1, score: null },
          { type: 'battleFinished', userId: 'p1', teamIndex: 1, score: 1000, abandoned: true },
          { type: 'battleFinished', userId: 'p1', teamIndex: 1, score: 41600, zone: { type: 'HQ' } }
        ]
      }
    }]
  });
  const player = snapshots[0].players.find((entry) => entry.userId === 'p1');

  assert.equal(player.usedTokens, 4);
  assert.equal(player.totalScore, 1600);
  assert.deepEqual(player.tokens.slice(0, 4).map(({ outcome }) => outcome), [
    'loss', 'unavailable', 'abandoned', 'win'
  ]);
  assert.equal(player.tokens[3].score, 1600);
  assert.equal(player.tokens[3].tileScore, 40000);
});

test('splits HQ tile scores as 1600 core plus 40000 HQ bonus', () => {
  const split = getCoreScore(41600, 'HQ');

  assert.equal(split.core, 1600);
  assert.equal(split.bonus, 40000);
});

test('adds a building icon when an easy game also won a tile score', () => {
  const html = getEasyGameBadgeHtml({ easyGame: true, score: 17000, tileScore: 1000, includeBuildingIcon: true });

  assert.match(html, /🏢/);
  assert.match(html, /Easy game/);
});

test('filters leaderboard rows by player name using a case-insensitive match', () => {
  const rows = [
    { name: 'Alice', totalScore: 100 },
    { name: 'Bob', totalScore: 200 },
    { name: 'Charlie', totalScore: 300 }
  ];

  assert.deepEqual(filterLeaderboardRowsByName(rows, 'ali'), [{ name: 'Alice', totalScore: 100 }]);
  assert.deepEqual(filterLeaderboardRowsByName(rows, 'BOB'), [{ name: 'Bob', totalScore: 200 }]);
  assert.deepEqual(filterLeaderboardRowsByName(rows, 'z'), []);
  assert.deepEqual(filterLeaderboardRowsByName(rows, ''), rows);
});
