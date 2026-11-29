alter table public.player_air_sessions
  add column fixtures_won integer,
  add constraint player_air_sessions_fixtures_won_check
    check (fixtures_won is null or (
      fixtures_played is not null and fixtures_won between 0 and fixtures_played
    ));

comment on column public.player_air_sessions.fixtures_won is
  'Verified wins from STREET fixture assignments and final scores. Null means win coverage is unavailable.';
