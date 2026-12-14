-- Phase 3 (6C6): Personal. A nightly journal (one line at shutdown plus an optional longer entry), a
-- watch / read list (movies, shows, books) with Letterboxd import and a daily RSS sync, and trips
-- (dates, budget, packing list from a reusable template, to-dos that become tasks, then a memory).
-- Owner-only. The journal is private: the weekly review only counts days journaled. Safe to run more than once.

-- ---- Journal ------------------------------------------------------------------------------------
create table if not exists journal (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  day date not null,
  line text check (length(line) <= 280),          -- the one line from shutdown
  entry text check (length(entry) <= 20000),      -- the optional longer entry
  month_day text generated always as (lpad(extract(month from day)::int::text, 2, '0') || '-' || lpad(extract(day from day)::int::text, 2, '0')) stored,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  unique (user_id, day)
);
create index if not exists journal_user_month_day_idx on journal (user_id, month_day);

-- Shutdown's one-liners so far become the first journal lines (only days that don't have one yet).
insert into journal (user_id, day, line)
select p.user_id, p.plan_date, left(btrim(p.shutdown_note), 280)
from day_plans p
where nullif(btrim(p.shutdown_note), '') is not null
on conflict (user_id, day) do nothing;

-- ---- Watch / read list --------------------------------------------------------------------------
create table if not exists media (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  kind text not null default 'movie' check (kind in ('movie','show','book')),
  title text not null check (length(btrim(title)) between 1 and 300),
  year int check (year between 1870 and 2100),
  status text not null default 'want' check (status in ('want','watching','done','dropped')),
  rating numeric check (rating between 0.5 and 5),          -- stars, halves allowed (Letterboxd style)
  watched_on date,                                          -- last watched / finished
  rewatch boolean not null default false,
  review text check (length(review) <= 20000),
  recommended_by text check (length(recommended_by) <= 80),
  letterboxd_uri text,
  creator text check (length(creator) <= 200),              -- author / network, optional
  source text not null default 'app' check (source in ('app','letterboxd')),
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
-- One row per title: the import and the RSS sync update it in place (a missing year counts as one value).
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'media_user_kind_title_year_key') then
    alter table media add constraint media_user_kind_title_year_key unique nulls not distinct (user_id, kind, title, year);
  end if;
end $$;
create index if not exists media_user_status_idx on media (user_id, status, watched_on desc);

create table if not exists media_settings (
  user_id uuid primary key references auth.users on delete cascade default auth.uid(),
  letterboxd_user text check (letterboxd_user ~ '^[A-Za-z0-9_]{1,40}$'),  -- public RSS feed, synced daily
  last_sync_at timestamptz,
  last_sync_added int,
  last_sync_error text,
  updated_at timestamptz default now()
);

-- ---- Trips --------------------------------------------------------------------------------------
create table if not exists trips (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  destination text not null check (length(btrim(destination)) between 1 and 120),
  start_on date,
  end_on date,
  budget numeric check (budget >= 0 and budget <= 1000000),
  money_category text not null default 'Travel',        -- Money category for costs booked ahead
  people text[] not null default '{}',
  notes text check (length(notes) <= 4000),
  memory_id uuid references memories on delete set null,  -- set once the trip becomes a memory
  created_at timestamptz default now(),
  check (end_on is null or start_on is null or end_on >= start_on)
);

create table if not exists trip_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  trip_id uuid not null references trips on delete cascade,
  kind text not null check (kind in ('pack','todo')),
  title text not null check (length(btrim(title)) between 1 and 200),
  category text check (length(category) <= 40),        -- packing: clothes, toiletries, tech, documents, Hank...
  due_on date,                                          -- to-dos: becomes a task that day
  done boolean not null default false,
  sort int not null default 0,
  created_at timestamptz default now()
);
create index if not exists trip_items_trip_idx on trip_items (trip_id, kind, sort);

-- The reusable packing list: "Start from my list" copies it into a trip; "Save as my list" replaces it.
create table if not exists packing_template (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  title text not null check (length(btrim(title)) between 1 and 200),
  category text check (length(category) <= 40),
  sort int not null default 0
);

do $$
declare t text;
begin
  foreach t in array array['journal','media','media_settings','trips','trip_items','packing_template'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "own %s" on %I', t, t);
    execute format('create policy "own %s" on %I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t, t);
  end loop;
end $$;

-- Trip items must hang off the owner's own trip.
create or replace function trip_own_parent() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if not exists (select 1 from trips t where t.id = new.trip_id and t.user_id = new.user_id) then
    raise exception 'trip not found';
  end if;
  return new;
end $$;
drop trigger if exists trip_items_own on trip_items;
create trigger trip_items_own before insert or update of trip_id, user_id on trip_items
  for each row execute function trip_own_parent();

alter table tasks add column if not exists trip_item_id uuid references trip_items on delete cascade;

-- Trip to-dos with a date become Personal tasks on that day (one each, never twice).
create or replace function trip_tasks(p_today date) returns int
language plpgsql security invoker set search_path = public as $$
declare r record; n int := 0;
begin
  for r in
    select i.*, t.destination from trip_items i join trips t on t.id = i.trip_id
    where i.kind = 'todo' and not i.done and i.due_on is not null and i.due_on <= p_today
      and not exists (select 1 from tasks k where k.trip_item_id = i.id)
  loop
    insert into tasks (user_id, title, area, plan_date, priority, source, trip_item_id)
    values (r.user_id, left(r.title || ' (' || r.destination || ' trip)', 200), 'personal', p_today, 2, 'trips', r.id);
    n := n + 1;
  end loop;
  return n;
end $$;

-- Finishing (or un-finishing) a trip task checks the to-do off on the trip.
create or replace function trip_task_done() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if new.trip_item_id is null or new.status is not distinct from old.status then return new; end if;
  if new.status = 'done' then
    update trip_items set done = true where id = new.trip_item_id and not done;
  elsif old.status = 'done' then
    update trip_items set done = false where id = new.trip_item_id and done;
  end if;
  return new;
end $$;
drop trigger if exists tasks_trip_done on tasks;
create trigger tasks_trip_done after update of status on tasks
  for each row execute function trip_task_done();
