// Shared upsert logic: turns a raid season payload (same shape as the JSON
// files under data/raid/) into rows in raid_seasons / raid_entries. Used by
// scripts/import-to-supabase.js (backfill) and scripts/fetch-guild-raid.js
// (live fetch). The hero lineup is flattened onto the raid_entries row.

const HERO_SLOTS = 5;

function toTimestamp(unixSeconds) {
  return Number.isFinite(unixSeconds) && unixSeconds > 0
    ? new Date(unixSeconds * 1000).toISOString()
    : null;
}

function toEntryRow(guildId, season, entry) {
  const mow = entry.machineOfWarDetails || null;
  const heroes = Array.isArray(entry.heroDetails) ? entry.heroDetails : [];

  const row = {
    guild_id: guildId,
    season,
    user_id: null,          // FK, filled in after we know which players exist
    user_id_text: entry.userId || null,
    tier: entry.tier ?? 0,
    set_index: entry.set ?? 0,
    encounter_index: entry.encounterIndex ?? 0,
    encounter_type: entry.encounterType || '',
    boss_unit_id: entry.unitId || '',
    boss_type: entry.type || '',
    rarity: entry.rarity || '',
    damage_dealt: entry.damageDealt ?? 0,
    damage_type: entry.damageType || '',
    remaining_hp: entry.remainingHp ?? 0,
    max_hp: entry.maxHp ?? 0,
    started_on: toTimestamp(entry.startedOn),
    completed_on: toTimestamp(entry.completedOn),
    mow_unit_id: mow ? mow.unitId || '' : null,
    mow_power: mow ? mow.power ?? null : null
  };

  for (let slot = 0; slot < Math.min(heroes.length, HERO_SLOTS); slot += 1) {
    row[`unit_id_${slot + 1}`] = heroes[slot].unitId || '';
    row[`unit_${slot + 1}_power`] = heroes[slot].power ?? 0;
  }

  // Safety net: every attack so far uses 5 hero slots, but if the game ever
  // sends more, keep the overflow instead of dropping it.
  if (heroes.length > HERO_SLOTS) {
    row.extra_unit_ids = heroes.slice(HERO_SLOTS).map((hero) => hero.unitId || '');
    row.extra_unit_powers = heroes.slice(HERO_SLOTS).map((hero) => hero.power ?? 0);
  }

  return row;
}

function summarize(entries) {
  const timestamps = entries
    .map((entry) => entry.completedOn || entry.startedOn)
    .filter((value) => Number.isFinite(value) && value > 0);

  return {
    entries: entries.length,
    players: new Set(entries.map((entry) => entry.userId).filter(Boolean)).size,
    damage: entries.reduce((total, entry) => total + (Number(entry.damageDealt) || 0), 0),
    start: timestamps.length > 0 ? toTimestamp(Math.min(...timestamps)) : null,
    end: timestamps.length > 0 ? toTimestamp(Math.max(...timestamps)) : null
  };
}

async function upsertPlayers(client, players) {
  const rows = players.map((player) => ({
    id: player.id,
    name: player.name || '',
    avatar_unit_id: player.avatarUnitId || '',
    avatar_frame_id: player.avatarFrameId || '',
    updated_at: new Date().toISOString()
  }));

  const { error } = await client
    .from('players')
    .upsert(rows, { onConflict: 'id' });

  if (error) throw new Error(`players upsert failed: ${error.message}`);
  return rows.length;
}

async function upsertSeason(client, payload) {
  const season = Number(payload.season);
  if (!Number.isInteger(season) || season <= 0) {
    throw new Error('payload has no valid season number');
  }

  const guild = payload.guild || {};
  const guildId = guild.guildTag || '';
  if (!guildId) throw new Error('payload has no guild tag');
  if (!Array.isArray(payload.entries)) throw new Error('payload has no valid entries');
  const entries = payload.entries;
  const summary = summarize(entries);

  const { error } = await client.rpc('replace_raid_season', {
    season_row: {
      season,
      guild_id: guildId,
      season_config_id: payload.seasonConfigId ?? null,
      guild_name: guild.name || '',
      guild_tag: guild.guildTag || '',
      guild_level: guild.level ?? null,
      fetched_on: toTimestamp(payload.fetchedOn),
      entries: summary.entries,
      players: summary.players,
      damage: summary.damage,
      start: summary.start,
      end: summary.end
    },
    entry_rows: entries.map(entry => toEntryRow(guildId, season, entry))
  });
  if (error) throw new Error(`raid season replacement failed: ${error.message}`);
  return { season, entries: entries.length };
}

module.exports = { upsertPlayers, upsertSeason };
