create table public.guild_rosters (
  guild_id uuid primary key,
  guild_tag text not null,
  guild_name text not null,
  synced_at timestamptz not null
);

create table public.guild_roster_members (
  guild_id uuid not null references public.guild_rosters (guild_id),
  player_id uuid not null references public.players (id),
  primary key (guild_id, player_id)
);

alter table public.guild_rosters enable row level security;
alter table public.guild_roster_members enable row level security;
create policy "guild rosters are readable by everyone" on public.guild_rosters for select using (true);
create policy "guild roster members are readable by everyone" on public.guild_roster_members for select using (true);
grant select on public.guild_rosters, public.guild_roster_members to anon, authenticated;
grant select, insert, update, delete on public.guild_rosters, public.guild_roster_members to service_role;

create function public.replace_guild_roster(p_guild_id uuid, p_guild_tag text, p_guild_name text, p_member_ids uuid[])
returns void
language plpgsql
set search_path = ''
as $$
begin
  if p_guild_id is null or nullif(pg_catalog.btrim(p_guild_tag), '') is null
     or nullif(pg_catalog.btrim(p_guild_name), '') is null
     or coalesce(pg_catalog.array_length(p_member_ids, 1), 0) = 0
     or pg_catalog.array_position(p_member_ids, null) is not null then
    raise exception 'Invalid guild roster';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(p_guild_id::text));
  insert into public.guild_rosters (guild_id, guild_tag, guild_name, synced_at)
    values (p_guild_id, p_guild_tag, p_guild_name, pg_catalog.now())
    on conflict (guild_id) do update set
      guild_tag = excluded.guild_tag, guild_name = excluded.guild_name, synced_at = excluded.synced_at;

  insert into public.players (id)
    select distinct id from pg_catalog.unnest(p_member_ids) as id
    on conflict (id) do nothing;
  delete from public.guild_roster_members members where members.guild_id = p_guild_id;
  insert into public.guild_roster_members (guild_id, player_id)
    select p_guild_id, id from pg_catalog.unnest(p_member_ids) as id;
end;
$$;

revoke all on function public.replace_guild_roster(uuid, text, text, uuid[]) from public, anon, authenticated;
grant execute on function public.replace_guild_roster(uuid, text, text, uuid[]) to service_role;
