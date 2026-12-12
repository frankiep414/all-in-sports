alter table public.holiday_giveback_registrations
  add column payment_method text not null default 'stripe' check (payment_method in ('stripe','zelle')),
  add column zelle_memo text unique,
  add column zelle_reported_at timestamptz,
  add column zelle_verified_by uuid references auth.users(id) on delete set null,
  add constraint cup_zelle_details check (
    (payment_method='stripe' and zelle_memo is null and zelle_reported_at is null and zelle_verified_by is null)
    or (payment_method='zelle' and zelle_memo is not null and stripe_checkout_session_id is null and stripe_payment_intent_id is null)
  );
create unique index cup_zelle_captain_team on public.holiday_giveback_registrations
  (captain_user_id,stripe_livemode,lower(trim(team_name))) where payment_method='zelle';
