(function registerReportCardMetrics(globalScope) {
  const warBattleScoring = globalScope.WarBattleScoring
    || (typeof module !== 'undefined' && module.exports ? require('./war-battle-scoring') : null);
  const warResponseSelection = globalScope.WarResponseSelection
    || (typeof module !== 'undefined' && module.exports ? require('./war-response-selection') : null);
  const viewedGuild = globalScope.ViewedGuild
    || (typeof module !== 'undefined' && module.exports ? require('./viewed-guild') : null);

  function percentileRank(value, population) {
    if (population.length <= 1) return 100;

    const below = population.filter((candidate) => candidate < value).length;
    const tied = population.filter((candidate) => candidate === value).length;
    return ((below + (tied - 1) / 2) / (population.length - 1)) * 100;
  }

  function addPercentiles(players, field) {
    const values = [...players.values()].map((player) => player[field]);
    players.forEach((player) => {
      player.percentile = percentileRank(player[field], values);
    });
  }

  function assignGrades(players, metric, gradeField, rankField, lowerIsBetter = false, isEligible = () => true) {
    const ordered = players.filter((player) => isEligible(player) && Number.isFinite(player[metric])).slice().sort((left, right) => (
      (lowerIsBetter ? left[metric] - right[metric] : right[metric] - left[metric])
      || String(left.name || left.userId || '').localeCompare(String(right.name || right.userId || ''), 'en', { sensitivity: 'base' })
    ));
    const remainingGrades = ['A', 'B', 'C', 'D', 'F'];

    players.forEach((player) => {
      if (isEligible(player) && Number.isFinite(player[metric])) return;
      player[rankField] = null;
      player[gradeField] = '—';
    });

    ordered.forEach((player, index) => {
      player[rankField] = index + 1;
      player[gradeField] = index === 0
        ? 'A+'
        : remainingGrades[Math.floor(((index - 1) * remainingGrades.length) / Math.max(ordered.length - 1, 1))];
    });
  }

  function buildRaidSeasonStats(data) {
    const players = new Map();

    for (const row of data?.playerSummaries || []) {
      players.set(row.player_id, {
        userId: row.player_id,
        totalDamage: Number(row.total_damage),
        battleDamage: Number(row.battle_damage),
        tokens: Number(row.tokens)
      });
    }

    (Array.isArray(data?.entries) ? data.entries : []).forEach((entry) => {
      const userId = String(entry?.userId || '').trim();
      if (!userId) return;

      if (!players.has(userId)) {
        players.set(userId, { userId, totalDamage: 0, battleDamage: 0, tokens: 0 });
      }

      const player = players.get(userId);
      const damage = Number(entry.damageDealt) || 0;
      player.totalDamage += damage;
      if (entry.damageType !== 'Bomb') {
        player.tokens += 1;
        player.battleDamage += damage;
      }
    });

    players.forEach((player) => {
      player.averageDamage = player.tokens > 0 ? player.battleDamage / player.tokens : 0;
    });
    const activePlayers = new Map([...players.entries()].filter(([, player]) => player.totalDamage > 0));
    assignGrades([...players.values()], 'totalDamage', 'grade', 'rank', false, player => player.totalDamage > 0);
    addPercentiles(activePlayers, 'totalDamage');

    return {
      season: Number(data?.season),
      fetchedOn: Number(data?.fetchedOn) || 0,
      players
    };
  }

  function getManifestWarRange(dataset) {
    const dateMatch = `${dataset?.key || ''} ${dataset?.label || ''}`.match(/\d{4}-\d{2}-\d{2}/);
    const fallback = dateMatch ? Date.parse(`${dateMatch[0]}T00:00:00Z`) : NaN;
    const parsedStart = Date.parse(dataset?.start || '');
    const parsedEnd = Date.parse(dataset?.end || '');
    const start = Number.isFinite(parsedStart) ? parsedStart : fallback;
    const end = Number.isFinite(parsedEnd) ? parsedEnd : fallback;
    return Number.isFinite(start) && Number.isFinite(end) ? { start, end } : null;
  }

  function selectWarSeasons(archives = [], seasonLimit = 3, now = Date.now()) {
    const entries = [];

    (Array.isArray(archives) ? archives : []).forEach((dataset) => {
      const range = getManifestWarRange(dataset);
      if (range) entries.push({ ...dataset, ...range });
    });

    entries.sort((left, right) => right.end - left.end);

    const groups = [];
    let group = null;
    let previousStart = null;
    entries.forEach((entry) => {
      const gapDays = previousStart === null ? Infinity : (previousStart - entry.end) / 86400000;
      if (!group || gapDays > 5 || group.length >= 6) {
        group = [];
        groups.push(group);
      }
      group.push(entry);
      previousStart = entry.start;
    });

    const completed = groups.filter((entries, index) => (
      index > 0 || entries.length >= 6 || now - entries[0].end >= 5 * 86400000
    ));
    return completed.slice(0, seasonLimit).map((entries, index) => {
      const start = entries.at(-1)?.start || entries[0]?.start;
      const end = entries[0]?.end;
      const startDate = new Date(start).toISOString().slice(0, 10);
      const endDate = new Date(end).toISOString().slice(0, 10);
      const seasonName = index === 0 ? 'Latest completed season' : `Completed war season ${index}`;
      return { label: `${seasonName} (${startDate} to ${endDate})`, start, end, isCurrent: false, entries };
    });
  }

  function buildWarSeasonReports(warReports) {
    const seasons = new Map();
    warReports.forEach(war => {
      if (!seasons.has(war.seasonIndex)) seasons.set(war.seasonIndex, { wars: [], players: new Map() });
      seasons.get(war.seasonIndex).wars.push(war);
    });
    seasons.forEach(season => {
      season.wars.forEach(war => war.players.forEach((stats, userId) => {
        if (!Number.isFinite(stats.rank) || stats.tokens <= 0) return;
        if (!season.players.has(userId)) season.players.set(userId, { userId, ranks: [] });
        season.players.get(userId).ranks.push(stats.rank);
      }));
      season.players.forEach(player => {
        player.averageRank = player.ranks.reduce((total, rank) => total + rank, 0) / player.ranks.length;
        player.incomplete = player.ranks.length < season.wars.length;
      });
      assignGrades([...season.players.values()], 'averageRank', 'grade', 'rank', true);
    });
    return seasons;
  }

  function buildWarStats(data, label = 'War') {
    const eventData = warResponseSelection.selectSuccessfulEventResponseData(data);
    const guilds = Array.isArray(eventData?.guildData) ? eventData.guildData : [];
    const guild = guilds.find(entry => (
      viewedGuild.guildIdForWarGuild(entry) === viewedGuild.getViewedGuild().id
    ));
    const ourTeamIndex = Number(guild?.teamIndex);
    const players = new Map();
    const activityLogs = Array.isArray(eventData?.activityLogs) ? eventData.activityLogs : [];
    const names = new Map(
      (Array.isArray(eventData?.playerData) ? eventData.playerData : [])
        .map((player) => [String(player?.userId || ''), String(player?.displayName || '')])
        .filter(([id]) => id)
    );
    const seenBattleIds = new Set();

    if (Number.isFinite(ourTeamIndex)) {
      activityLogs.forEach((log) => {
        if (Number(log?.teamIndex) !== ourTeamIndex) return;
        const userId = String(log?.userId || log?.attacker?.userId || '').trim();
        if (!userId || players.has(userId)) return;
        players.set(userId, {
          userId,
          name: names.get(userId) || userId,
          totalScore: 0,
          tokens: 0,
          skillRating: 0
        });
      });

      activityLogs.forEach((log) => {
        if (log?.type !== 'battleFinished' || Number(log.teamIndex) !== ourTeamIndex) return;

        const userId = String(log?.userId || log?.attacker?.userId || '').trim();
        if (!userId) return;

        const battleId = String(log.id || `${userId}-${log.createdOn}-${log.score}`);
        if (seenBattleIds.has(battleId)) return;
        seenBattleIds.add(battleId);

        if (!players.has(userId)) {
          players.set(userId, {
            userId,
            name: names.get(userId) || userId,
            totalScore: 0,
            tokens: 0,
            skillRating: 0
          });
        }

        const player = players.get(userId);
        const assessment = warBattleScoring.assessWarBattle(log);

        player.tokens += 1;
        player.totalScore += assessment.score;
        player.skillRating += assessment.skillRating;
      });
    }

    players.forEach((player) => {
      player.averageScore = player.tokens > 0 ? player.totalScore / player.tokens : 0;
    });
    assignGrades([...players.values()], 'totalScore', 'grade', 'rank', false, (player) => player.tokens > 0);
    addPercentiles(new Map([...players.entries()].filter(([, player]) => player.tokens > 0)), 'skillRating');

    return { label, players };
  }

  function buildReportCards(raidSeasons, wars, playerDirectory = [], rosterIds = null) {
    const nameMap = new Map();
    const profileMap = new Map();
    (Array.isArray(playerDirectory) ? playerDirectory : []).forEach((player) => {
      if (!player?.id) return;
      const userId = String(player.id);
      if (player?.name) nameMap.set(userId, String(player.name));
      profileMap.set(userId, {
        avatarUnitId: String(player?.avatarUnitId || '').trim(),
        avatarFrameId: String(player?.avatarFrameId || '').trim()
      });
    });

    const raidReports = raidSeasons.map(buildRaidSeasonStats);
    const warReports = wars.map(({ data, label, seasonIndex = 0 }) => ({
      ...buildWarStats(data, label),
      seasonIndex
    }));
    const warCount = warReports.length;
    const activeWarPlayers = new Set(warReports
      .filter((war) => war.seasonIndex === 0)
      .flatMap((war) => [...war.players.keys()]));
    const cards = new Map();
    const ensurePlayer = (userId) => {
      if (!cards.has(userId)) {
        cards.set(userId, {
          id: userId,
          name: nameMap.get(userId) || (Array.isArray(rosterIds) ? `Unknown player (${userId.slice(0, 8)})` : userId),
          avatarUnitId: profileMap.get(userId)?.avatarUnitId || '',
          avatarFrameId: profileMap.get(userId)?.avatarFrameId || '',
          activityTokens: 0,
          raids: [],
          wars: []
        });
      }
      return cards.get(userId);
    };

    raidReports.forEach((season) => {
      season.players.forEach((stats, userId) => {
        const card = ensurePlayer(userId);
        card.activityTokens += stats.tokens;
        card.raids.push({ season: season.season, stats });
      });
    });

    warReports.forEach((war) => {
      war.players.forEach((stats, userId) => {
        const card = ensurePlayer(userId);
        if (!nameMap.has(userId) && stats.name && stats.name !== userId) card.name = stats.name;
        card.activityTokens += stats.tokens;
        card.wars.push({ label: war.label, stats, seasonIndex: war.seasonIndex });
      });
    });

    if (Array.isArray(rosterIds)) rosterIds.forEach(ensurePlayer);
    const roster = Array.isArray(rosterIds) ? new Set(rosterIds) : null;
    const topPlayers = [...cards.values()]
      .filter((card) => roster ? roster.has(card.id) : activeWarPlayers.has(card.id))
      .sort((left, right) => right.activityTokens - left.activityTokens || left.name.localeCompare(right.name))
      .slice(0, roster ? undefined : 30)
      .map((card) => {
        const seasonsPlayed = card.raids.filter((entry) => entry.stats.totalDamage > 0);
        const totalDamage = seasonsPlayed.reduce((total, entry) => total + entry.stats.totalDamage, 0);
        const warsPlayed = card.wars.filter((entry) => entry.stats.tokens > 0 && Number.isFinite(entry.stats.rank));
        const warRanks = warsPlayed.map((entry) => entry.stats.rank);
        const averageWarRank = warRanks.length > 0
          ? warRanks.reduce((total, rank) => total + rank, 0) / warRanks.length
          : null;
        const raidPercentiles = seasonsPlayed.map((entry) => entry.stats.percentile);
        const warPercentiles = warsPlayed.map((entry) => entry.stats.percentile);
        const averageRaidPercentile = raidPercentiles.length > 0
          ? raidPercentiles.reduce((total, value) => total + value, 0) / raidPercentiles.length
          : null;
        const averageWarPercentile = warPercentiles.length > 0
          ? warPercentiles.reduce((total, value) => total + value, 0) / warPercentiles.length
          : null;
        const combinedPercentiles = [averageRaidPercentile, averageWarPercentile].filter(Number.isFinite);
        return {
          ...card,
          averageRaidDamage: seasonsPlayed.length > 0 ? totalDamage / seasonsPlayed.length : null,
          raidSeasonsPlayed: seasonsPlayed.length,
          raidSeasonCount: raidReports.length,
          raidDataIncomplete: seasonsPlayed.length < raidReports.length,
          averageWarRank,
          warWarsPlayed: warRanks.length,
          warCount,
          warDataIncomplete: warRanks.length < warCount,
          averageRaidPercentile,
          averageWarPercentile,
          combinedAveragePercentile: combinedPercentiles.length > 0
            ? combinedPercentiles.reduce((total, value) => total + value, 0) / combinedPercentiles.length
            : null
        };
      });

    assignGrades(topPlayers, 'averageRaidDamage', 'raidGrade', 'raidRank');
    assignGrades(topPlayers, 'averageWarRank', 'warGrade', 'warRank', true);
    topPlayers.forEach((card) => {
      card.combinedAverageRank = Number.isFinite(card.raidRank) && Number.isFinite(card.warRank)
        ? (card.raidRank + card.warRank) / 2
        : null;
    });

    topPlayers.sort((left, right) => left.name.localeCompare(right.name, 'en', { sensitivity: 'base' }));

    return { raidReports, warReports, warSeasonReports: buildWarSeasonReports(warReports), cards: topPlayers };
  }

  const api = {
    percentileRank,
    buildRaidSeasonStats,
    buildWarStats,
    buildWarSeasonReports,
    buildReportCards,
    selectWarSeasons
  };
  globalScope.ReportCardMetrics = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);