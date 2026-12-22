-- Fantasy season wrap-up: player points, pickups and trades read from Sleeper for one league, saved per season.
-- Owner-only. Never sent to Claude. Safe to run more than once.
create table if not exists fantasy_wrapups (
  league_id uuid primary key references fantasy_leagues on delete cascade,
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  data jsonb not null check (pg_column_size(data) < 300000),
  through_week int check (through_week is null or through_week between 0 and 25),
  made_at timestamptz not null default now()
);

alter table fantasy_wrapups enable row level security;
drop policy if exists "own fantasy_wrapups" on fantasy_wrapups;
create policy "own fantasy_wrapups" on fantasy_wrapups for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and exists (select 1 from fantasy_leagues l where l.id = league_id and l.user_id = (select auth.uid())));

notify pgrst, 'reload schema';
