const fs = require('fs');
const path = require('path');

const DATA_ROOT = path.join(__dirname, '..', 'data');
const WAR_DIR = path.join(DATA_ROOT, 'war');
const MANIFEST_PATH = path.join(DATA_ROOT, 'dataset-manifest.json');
const HASH_PATH = path.join(DATA_ROOT, 'dataset-manifest.hash');

const { getViewedGuild } = require('../src/lib/viewed-guild');

function formatDateFromTimestamp(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return 'unknown';
  }

  return date.toISOString().slice(0, 10);
}

function cleanGuildName(value) {
  return String(value || '').trim().replace(/\s+/g, ' ');
}

function getCreatedOnRange(data) {
  const eventResults = Array.isArray(data?.eventResults) ? data.eventResults : [];
  let min = Infinity;
  let max = 0;
  for (const result of eventResults) {
    const logs = Array.isArray(result?.eventResponseData?.activityLogs)
      ? result.eventResponseData.activityLogs
      : [];
    for (const log of logs) {
      if (typeof log?.createdOn === 'number') {
        if (log.createdOn > max) max = log.createdOn;
        if (log.createdOn < min) min = log.createdOn;
      }
    }
  }
  return {
    start: min === Infinity ? null : min,
    end: max > 0 ? max : null,
  };
}

function getPrimaryGuilds(data) {
  const eventResults = Array.isArray(data?.eventResults) ? data.eventResults : [];
  const primaryEvent = eventResults
    .map((eventResult) => eventResult?.eventResponseData)
    .filter((entry) => entry && typeof entry === 'object')
    .sort((left, right) => {
      const leftScore = (Array.isArray(left?.guildData) ? left.guildData.length : 0) * 1000
        + (Array.isArray(left?.activityLogs) ? left.activityLogs.length : 0);
      const rightScore = (Array.isArray(right?.guildData) ? right.guildData.length : 0) * 1000
        + (Array.isArray(right?.activityLogs) ? right.activityLogs.length : 0);
      return rightScore - leftScore;
    })[0];

  const guildData = Array.isArray(primaryEvent?.guildData) ? primaryEvent.guildData : [];
  const guilds = guildData
    .map((guild) => ({ guildId: guild?.guildId, name: cleanGuildName(guild?.name) }))
    .filter((guild) => guild.name)
    .slice(0, 2);

  while (guilds.length < 2) guilds.push({ name: 'Unknown guild' });
  return guilds;
}

function main() {
  const historyFiles = fs.existsSync(WAR_DIR)
    ? fs.readdirSync(WAR_DIR)
        .filter((file) => file.toLowerCase().endsWith('.json') && file.toLowerCase() !== 'current.json')
        .map((file) => path.join(WAR_DIR, file))
    : [];

  const datasets = historyFiles.map((filePath) => {
    const fileName = path.basename(filePath, '.json');
    const data = (() => {
      try {
        return JSON.parse(fs.readFileSync(filePath, 'utf8'));
      } catch (error) {
        return null;
      }
    })();
    const { start: startCreatedOn, end: latestCreatedOn } = getCreatedOnRange(data);
    const date = formatDateFromTimestamp(latestCreatedOn ?? fs.statSync(filePath).mtime);
    const guilds = getPrimaryGuilds(data);
    const [guildA, guildB] = guilds.map((guild) => guild.name);
    const opponent = guilds.find((guild) => guild.guildId !== getViewedGuild().id)?.name || 'Unknown guild';
    const key = `history-${date}-${fileName.slice(0, 8)}`;
    const label = `${opponent} (${date})`;
    const sourceLabel = `${guildA} vs. ${guildB} (${date})`;

    console.log(`[dataset] ${label} -> ${fileName}.json`);

    return {
      key,
      label,
      sourceLabel,
      url: `./data/war/${fileName}.json`,
      start: startCreatedOn ? new Date(startCreatedOn).toISOString() : null,
      end: latestCreatedOn ? new Date(latestCreatedOn).toISOString() : null,
      _createdOn: latestCreatedOn ?? 0,
    };
  }).sort((a, b) => b._createdOn - a._createdOn).map(({ _createdOn: _, ...rest }) => rest);

  const hash = (process.env.GITHUB_SHA || process.env.CI_COMMIT_SHA || process.env.npm_package_version || `local-${Date.now()}`)
    .toString()
    .trim();
  const cacheValue = hash.slice(0, 12);

  fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify({ datasets, hash: cacheValue }, null, 2)}\n`, 'utf8');
  fs.writeFileSync(HASH_PATH, `${cacheValue}\n`, 'utf8');

  console.log(`Wrote ${datasets.length} dataset entries to ${path.relative(process.cwd(), MANIFEST_PATH)} with cache hash ${cacheValue}`);
}

main();
