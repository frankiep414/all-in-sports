alter table public.winter_league_registrations
  add column registration_type text not null default 'team'
    check (registration_type in ('team', 'solo')),
  drop constraint winter_league_registrations_slot_check,
  drop constraint winter_league_registrations_paid_cents_check,
  add constraint winter_league_registration_slot check (
    (registration_type = 'team' and slot between 1 and 8) or
    (registration_type = 'solo' and slot < 0)
  ),
  add constraint winter_league_registration_paid check (
    paid_cents = 0 or
    (registration_type = 'team' and paid_cents between 25000 and 87500) or
    (registration_type = 'solo' and paid_cents = 10500)
  );

drop index public.winter_league_active_team;
create unique index winter_league_active_team
  on public.winter_league_registrations (league, lower(team_name))
  where slot is not null and registration_type = 'team';

create function public.reserve_winter_league_solo(p_league text, p_user_id uuid, p_email text, p_player_name text)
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
  if found then
    if registration.registration_type <> 'solo' then raise exception 'ALREADY_REGISTERED'; end if;
    return registration;
  end if;

  select coalesce(min(slot), 0) - 1 into next_slot
  from public.winter_league_registrations where league = p_league and slot < 0;

  insert into public.winter_league_registrations (league, user_id, captain_email, team_name, registration_type, slot)
  values (p_league, p_user_id, p_email, p_player_name, 'solo', next_slot)
  returning * into registration;
  return registration;
end;
$$;

revoke all on function public.reserve_winter_league_solo(text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.reserve_winter_league_solo(text, uuid, text, text) to service_role;
