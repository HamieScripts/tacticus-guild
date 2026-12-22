create function public.replace_raid_season(season_row jsonb, entry_rows jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  incoming public.raid_seasons;
begin
  incoming := pg_catalog.jsonb_populate_record(null::public.raid_seasons, season_row);
  if incoming.season is null or pg_catalog.jsonb_typeof(entry_rows) is distinct from 'array' then
    raise exception 'Invalid raid season payload';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(194814, incoming.season);

  insert into public.raid_seasons
    (season, guild_id, season_config_id, guild_name, guild_tag, guild_level,
     fetched_on, entries, players, damage, start, "end")
  values
    (incoming.season, incoming.guild_id, incoming.season_config_id, incoming.guild_name,
     incoming.guild_tag, incoming.guild_level, incoming.fetched_on, incoming.entries,
     incoming.players, incoming.damage, incoming.start, incoming."end")
  on conflict (season) do update set
    guild_id = excluded.guild_id, season_config_id = excluded.season_config_id,
    guild_name = excluded.guild_name, guild_tag = excluded.guild_tag,
    guild_level = excluded.guild_level, fetched_on = excluded.fetched_on,
    entries = excluded.entries, players = excluded.players, damage = excluded.damage,
    start = excluded.start, "end" = excluded."end";

  delete from public.raid_entries
    where season = incoming.season and guild_id = incoming.guild_id;

  insert into public.raid_entries
    (guild_id, season, user_id, user_id_text, tier, set_index, encounter_index,
     encounter_type, boss_unit_id, boss_type, rarity, damage_dealt, damage_type,
     remaining_hp, max_hp, started_on, completed_on, mow_unit_id, mow_power,
     unit_id_1, unit_1_power, unit_id_2, unit_2_power, unit_id_3, unit_3_power,
     unit_id_4, unit_4_power, unit_id_5, unit_5_power, extra_unit_ids, extra_unit_powers)
  select
    entry.guild_id, entry.season, player.id, entry.user_id_text, entry.tier, entry.set_index,
    entry.encounter_index, entry.encounter_type, entry.boss_unit_id, entry.boss_type,
    entry.rarity, entry.damage_dealt, entry.damage_type, entry.remaining_hp, entry.max_hp,
    entry.started_on, entry.completed_on, entry.mow_unit_id, entry.mow_power,
    entry.unit_id_1, entry.unit_1_power, entry.unit_id_2, entry.unit_2_power,
    entry.unit_id_3, entry.unit_3_power, entry.unit_id_4, entry.unit_4_power,
    entry.unit_id_5, entry.unit_5_power, entry.extra_unit_ids, entry.extra_unit_powers
  from pg_catalog.jsonb_populate_recordset(null::public.raid_entries, entry_rows) entry
  left join public.players player on player.id::text = entry.user_id_text
  where entry.season = incoming.season and entry.guild_id = incoming.guild_id;

  if (select count(*) from pg_catalog.jsonb_array_elements(entry_rows)) <> incoming.entries
     or exists (
       select 1 from pg_catalog.jsonb_populate_recordset(null::public.raid_entries, entry_rows) entry
       where entry.season is distinct from incoming.season
          or entry.guild_id is distinct from incoming.guild_id
     ) then
    raise exception 'Raid entries do not match season';
  end if;
end;
$$;

revoke all on function public.replace_raid_season(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.replace_raid_season(jsonb, jsonb) to service_role;
