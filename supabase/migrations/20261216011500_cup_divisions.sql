alter table public.holiday_giveback_registrations
  add column division text not null default 'coed' check (division in ('mens','coed')),
  drop constraint cup_entry_terms,
  add constraint cup_division_entry_terms check (
    (registration_type='team' and team_name is not null and amount_cents=12500)
    or (registration_type='solo' and team_name is null and amount_cents in (6000,6500)
      and balance_paid_at is null and balance_paid_by is null)
  );
create unique index cup_solo_per_division on public.holiday_giveback_registrations
  (captain_user_id,stripe_livemode,division) where registration_type='solo';
create unique index cup_zelle_per_division on public.holiday_giveback_registrations
  (captain_user_id,stripe_livemode,division,lower(trim(team_name))) where payment_method='zelle';
