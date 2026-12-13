-- Phase 1: Today + Goals
-- Every table is owned by a single user and locked down with RLS (user_id = auth.uid()).

create type area as enum ('work','personal','dog_care','money','cards');
create type task_status as enum ('todo','doing','done','dropped');

-- ---------------------------------------------------------------------------
-- tasks
-- ---------------------------------------------------------------------------
create table tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  title text not null,
  notes text,
  area area not null default 'personal',
  status task_status not null default 'todo',
  priority smallint default 2,             -- 1 high, 2 med, 3 low
  plan_date date,                          -- the day I intend to do it (null = Someday)
  start_at timestamptz,                    -- optional time block
  duration_min int,                        -- estimate from Claude
  due_at timestamptz,                      -- hard deadline, if any
  rollover_count int not null default 0,   -- times it slid to the next day
  source text default 'app',               -- app | dump | pencil | notion
  notion_page_id text,                     -- set once synced (Phase 2)
  completed_at timestamptz,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create index tasks_user_plan_date_idx on tasks (user_id, plan_date);
create index tasks_user_status_idx on tasks (user_id, status);

create or replace function set_updated_at() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at = now();
  return new;
end $$;

create trigger tasks_set_updated_at before update on tasks
  for each row execute function set_updated_at();

-- ---------------------------------------------------------------------------
-- day_plans
-- ---------------------------------------------------------------------------
create table day_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  plan_date date not null,
  top3 uuid[] default '{}',                -- task ids for "must do today"
  morning_note text,
  shutdown_done boolean default false,
  shutdown_note text,
  unique (user_id, plan_date)
);

-- ---------------------------------------------------------------------------
-- goals (private)
-- ---------------------------------------------------------------------------
create table goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  name text not null,
  kind text not null default 'quit',       -- quit | build (habit)
  started_on date not null,
  why text,                                -- my own reason, shown on hard days
  swaps text[] default '{}',               -- things to do instead
  money_per_day numeric,                   -- optional, for a "saved so far" number
  archived boolean default false
);

create table goal_checkins (
  goal_id uuid references goals on delete cascade,
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  day date not null,
  kept boolean not null,                   -- true = kept it, false = slipped
  note text,
  primary key (goal_id, day)
);

-- ---------------------------------------------------------------------------
-- events_cache (filled in Phase 2; read by Today and /api/parse already)
-- ---------------------------------------------------------------------------
create table events_cache (
  id text primary key,                     -- provider event id
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  calendar text,                           -- 'work' | 'personal'
  title text, start_at timestamptz, end_at timestamptz,
  all_day boolean default false,
  fetched_at timestamptz default now()
);
create index events_cache_user_start_idx on events_cache (user_id, start_at);

-- ---------------------------------------------------------------------------
-- RLS: user_id = auth.uid() on every table
-- ---------------------------------------------------------------------------
alter table tasks enable row level security;
alter table day_plans enable row level security;
alter table goals enable row level security;
alter table goal_checkins enable row level security;
alter table events_cache enable row level security;

create policy "own tasks" on tasks for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own day_plans" on day_plans for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own goals" on goals for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own goal_checkins" on goal_checkins for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from goals g where g.id = goal_id and g.user_id = (select auth.uid()))
  );
create policy "own events_cache" on events_cache for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Rollover: unfinished tasks planned before p_today move to p_today, +1 rollover.
-- SECURITY INVOKER, so RLS limits a signed-in caller to their own rows.
-- The cron route calls it with the service role (all users).
-- Idempotent: once moved, a task's plan_date is p_today and it won't match again.
-- ---------------------------------------------------------------------------
create or replace function rollover_tasks(p_today date) returns integer
language sql security invoker set search_path = public as $$
  with moved as (
    update tasks
       set plan_date = p_today,
           rollover_count = rollover_count + 1,
           start_at = null
     where plan_date < p_today
       and status in ('todo','doing')
    returning 1
  )
  select count(*)::int from moved;
$$;
revoke execute on function rollover_tasks(date) from public, anon;
grant execute on function rollover_tasks(date) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Realtime
-- ---------------------------------------------------------------------------
alter publication supabase_realtime add table tasks, day_plans, goal_checkins;
