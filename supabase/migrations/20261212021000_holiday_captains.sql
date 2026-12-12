-- Keep pre-existing checkouts and payment history intact on account deletion.
alter table public.holiday_giveback_registrations
  add column if not exists captain_player_id bigint references public.players(id) on delete set null,
  add column if not exists captain_user_id uuid references auth.users(id) on delete set null;
