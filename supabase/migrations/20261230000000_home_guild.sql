create table public.home_guild (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  guild_id uuid not null references public.guilds(id) on delete cascade
);

alter table public.home_guild enable row level security;
create policy "users read their own home guild" on public.home_guild
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "users set their own home guild" on public.home_guild
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "users change their own home guild" on public.home_guild
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "users remove their own home guild" on public.home_guild
  for delete to authenticated using ((select auth.uid()) = user_id);
revoke all on public.home_guild from public, anon, authenticated;
grant select, insert, update, delete on public.home_guild to authenticated, service_role;
