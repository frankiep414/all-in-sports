alter table public.winter_league_registrations
  add column stripe_deposit_attempt uuid,
  add column stripe_deposit_started_at timestamptz,
  add column stripe_deposit_session_id text unique;

alter table public.winter_league_registrations
  add constraint winter_league_stripe_attempt_timestamp
  check ((stripe_deposit_attempt is null) = (stripe_deposit_started_at is null));
