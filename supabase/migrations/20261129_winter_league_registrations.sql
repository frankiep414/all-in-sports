create table public.winter_league_registrations (
  id uuid primary key default gen_random_uuid(),
  league text not null check (league in ('mens', 'coed')),
  user_id uuid not null references auth.users(id),
  captain_email text not null,
  team_name text not null check (char_length(team_name) between 2 and 80),
  slot smallint check (slot between 1 and 8),
  payment_reference text not null unique default ('AIS-L-' || upper(replace(gen_random_uuid()::text, '-', ''))),
  reported_at timestamptz,
  paid_cents integer not null default 0 check (paid_cents = 0 or paid_cents between 25000 and 87500),
  created_at timestamptz not null default now(),
  unique (league, slot)
);
create unique index winter_league_active_captain on public.winter_league_registrations (league, user_id) where slot is not null;
create unique index winter_league_active_team on public.winter_league_registrations (league, lower(team_name)) where slot is not null;
alter table public.winter_league_registrations enable row level security;
revoke all on public.winter_league_registrations from anon, authenticated;
grant select, insert, update on public.winter_league_registrations to service_role;

create function public.reserve_winter_league_team(p_league text, p_user_id uuid, p_email text, p_team text)
returns public.winter_league_registrations
language plpgsql set search_path = ''
as $$
declare
  registration public.winter_league_registrations;
  next_slot smallint;
begin
  if p_league not in ('mens', 'coed') then raise exception 'INVALID_LEAGUE'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('winter_league_' || p_league));
  select * into registration from public.winter_league_registrations
  where league = p_league and user_id = p_user_id and slot is not null;
  if found then return registration; end if;

  select candidate into next_slot from pg_catalog.generate_series(1, 8) candidate
  where not exists (
    select 1 from public.winter_league_registrations r where r.league = p_league and r.slot = candidate
  ) order by candidate limit 1;
  if next_slot is null then raise exception 'LEAGUE_FULL'; end if;

  insert into public.winter_league_registrations (league, user_id, captain_email, team_name, slot)
  values (p_league, p_user_id, p_email, p_team, next_slot)
  returning * into registration;
  return registration;
end;
$$;
revoke all on function public.reserve_winter_league_team(text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.reserve_winter_league_team(text, uuid, text, text) to service_role;
