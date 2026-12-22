alter table public.war_archives add column source_sha256 text;
grant update (source_sha256) on public.war_archives to service_role;

create function public.import_checked_war_archive(
  archive_event_id uuid, source_key text, first_battle timestamptz, last_battle timestamptz,
  guild_rows jsonb, participant_rows jsonb, battle_rows jsonb, checksum text
) returns void
language plpgsql
set search_path = ''
as $$
declare
  existing public.war_archives;
begin
  perform pg_catalog.pg_advisory_xact_lock(194813, 1);
  select * into existing from public.war_archives where event_id = archive_event_id;
  if found then
    if existing.archive_key <> source_key then
      raise exception 'Archive % already exists as %', source_key, existing.archive_key;
    end if;
    if existing.source_sha256 is not null and existing.source_sha256 <> checksum then
      raise exception 'Archive % has changed; review required', source_key;
    end if;
  else
    perform public.import_war_archive(
      archive_event_id, source_key, first_battle, last_battle,
      guild_rows, participant_rows, battle_rows
    );
  end if;
  update public.war_archives set source_sha256 = checksum
    where event_id = archive_event_id and source_sha256 is null;
end;
$$;

revoke all on function public.import_checked_war_archive(uuid, text, timestamptz, timestamptz, jsonb, jsonb, jsonb, text)
  from public, anon, authenticated;
grant execute on function public.import_checked_war_archive(uuid, text, timestamptz, timestamptz, jsonb, jsonb, jsonb, text)
  to service_role;
