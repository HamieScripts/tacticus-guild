create table public.site_data (
  key text primary key,
  value jsonb not null
);

alter table public.site_data enable row level security;
create policy "site data is publicly readable" on public.site_data for select using (true);
grant select on public.site_data to anon, authenticated;
grant select, insert, update on public.site_data to service_role;
