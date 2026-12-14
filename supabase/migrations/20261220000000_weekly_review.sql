-- Phase 3: Weekly review. Safe to run more than once.
-- weekly_reviews: one saved row per week (numbers + Claude's summary), for the trend line.
-- week_plans: the 3 weekly priorities, shown on Today all week.

create table if not exists weekly_reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  week_start date not null,                -- Monday
  metrics jsonb not null default '{}',     -- numbers only
  summary text,                            -- Claude's 3 sentences
  try_next text,                           -- one thing to try next week
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  unique (user_id, week_start)
);
alter table weekly_reviews enable row level security;
drop policy if exists "own weekly_reviews" on weekly_reviews;
create policy "own weekly_reviews" on weekly_reviews for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop trigger if exists weekly_reviews_set_updated_at on weekly_reviews;
create trigger weekly_reviews_set_updated_at before update on weekly_reviews
  for each row execute function set_updated_at();

create table if not exists week_plans (
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  week_start date not null,                -- Monday of the week the priorities are for
  priorities jsonb not null default '[]',  -- [{ "text": "...", "done": false }], at most 3
  updated_at timestamptz default now(),
  primary key (user_id, week_start)
);
alter table week_plans enable row level security;
drop policy if exists "own week_plans" on week_plans;
create policy "own week_plans" on week_plans for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'week_plans') then
    alter publication supabase_realtime add table week_plans;
  end if;
end $$;
