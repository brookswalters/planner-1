-- Sleep & steps from Apple Health (sent by the iPhone with the Apple Fitness token): one row a day.
-- Owner-only, like the rest of Health: never sent to Claude. Safe to run more than once.

create table if not exists health_daily (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  day date not null,                       -- steps: that day; sleep: the night that ended that morning
  steps int check (steps is null or steps between 0 and 200000),
  sleep_min int check (sleep_min is null or sleep_min between 0 and 1440),
  in_bed_min int check (in_bed_min is null or in_bed_min between 0 and 1440),
  deep_min int check (deep_min is null or deep_min between 0 and 1440),
  rem_min int check (rem_min is null or rem_min between 0 and 1440),
  resting_hr smallint check (resting_hr is null or resting_hr between 20 and 250),
  updated_at timestamptz not null default now(),
  unique (user_id, day)
);

alter table health_daily enable row level security;
drop policy if exists "own health_daily" on health_daily;
create policy "own health_daily" on health_daily for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
