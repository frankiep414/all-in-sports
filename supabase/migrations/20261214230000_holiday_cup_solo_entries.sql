alter table public.holiday_giveback_registrations
  alter column team_name drop not null,
  drop constraint holiday_giveback_registrations_amount_cents_check,
  drop constraint holiday_giveback_registrations_registration_type_check,
  add constraint cup_entry_terms check (
    (registration_type = 'team' and amount_cents = 12500 and team_name is not null)
    or (registration_type = 'solo' and amount_cents = 6500 and team_name is null
        and balance_paid_at is null and balance_paid_by is null)
  );
create unique index cup_single_solo_entry on public.holiday_giveback_registrations
  (captain_user_id, stripe_livemode) where registration_type = 'solo';
