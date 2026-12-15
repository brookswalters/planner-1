-- Gym: workouts with sets, routines on a weekly schedule (a "Gym: …" task on Today on their days),
-- personal bests, and a weekly goal. Owner-only, never sent to Claude. Safe to run more than once.

create table if not exists gym_settings (
  user_id uuid primary key references auth.users on delete cascade default auth.uid(),
  weekly_goal int not null default 3 check (weekly_goal between 1 and 14),
  updated_at timestamptz default now()
);

create table if not exists gym_exercises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  name text not null check (length(btrim(name)) between 1 and 60),
  kind text not null default 'strength' check (kind in ('strength','bodyweight','cardio')),
  created_at timestamptz default now()
);
create unique index if not exists gym_exercises_name_idx on gym_exercises (user_id, lower(btrim(name)));

create table if not exists gym_routines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  name text not null check (length(btrim(name)) between 1 and 60),
  weekdays int[] not null default '{}',             -- 0 = Monday … 6 = Sunday
  start_time time,                                   -- the Today task's time block, if any
  exercise_ids uuid[] not null default '{}',         -- in order
  active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz default now(),
  check (weekdays <@ array[0,1,2,3,4,5,6])
);

create table if not exists gym_workouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  day date not null,
  routine_id uuid references gym_routines on delete set null,
  kind text not null default 'lift' check (kind in ('lift','run','walk','bike','swim','class','sport','other')),
  title text not null check (length(btrim(title)) between 1 and 80),
  minutes int check (minutes is null or minutes between 1 and 600),
  distance_mi numeric(6,2) check (distance_mi is null or (distance_mi > 0 and distance_mi < 1000)),
  feel int check (feel is null or feel between 1 and 5),
  notes text check (notes is null or length(notes) <= 2000),
  created_at timestamptz default now()
);
create index if not exists gym_workouts_user_day_idx on gym_workouts (user_id, day desc);

create table if not exists gym_sets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  workout_id uuid not null references gym_workouts on delete cascade,
  exercise_id uuid not null references gym_exercises on delete cascade,
  sort int not null default 0,
  reps int check (reps is null or reps between 0 and 1000),
  weight_lbs numeric(6,1) check (weight_lbs is null or (weight_lbs >= 0 and weight_lbs < 2000)),
  created_at timestamptz default now()
);
create index if not exists gym_sets_workout_idx on gym_sets (workout_id, sort);
create index if not exists gym_sets_exercise_idx on gym_sets (user_id, exercise_id);

alter table tasks add column if not exists gym_routine_id uuid references gym_routines on delete set null;

do $$
declare t text;
begin
  foreach t in array array['gym_settings','gym_exercises','gym_routines','gym_workouts','gym_sets'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "own %s" on %I', t, t);
    execute format('create policy "own %s" on %I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t, t);
  end loop;
end $$;

-- A routine scheduled for today becomes a "Gym: <routine>" Personal task, unless that workout is
-- already logged today. A gym task from an earlier day that wasn't done is removed instead of
-- rolling over: a missed workout isn't homework. Runs as the caller (the cron does everyone).
create or replace function gym_tasks(p_today date) returns int
language plpgsql security invoker set search_path = public as $$
declare n int;
begin
  delete from tasks t
  where t.gym_routine_id is not null and t.status in ('todo','doing')
    and (t.created_at at time zone 'America/Chicago')::date < p_today;

  insert into tasks (user_id, title, area, plan_date, start_at, priority, duration_min, source, gym_routine_id)
  select r.user_id, 'Gym: ' || r.name, 'personal', p_today,
         case when r.start_time is null then null else (p_today + r.start_time) at time zone 'America/Chicago' end,
         2, 60, 'gym', r.id
  from gym_routines r
  where r.active and (extract(isodow from p_today)::int - 1) = any (r.weekdays)
    and not exists (select 1 from gym_workouts w where w.routine_id = r.id and w.day = p_today)
    and not exists (select 1 from tasks t where t.gym_routine_id = r.id and t.plan_date = p_today);
  get diagnostics n = row_count;
  return n;
end $$;

-- Finishing a gym task on Today logs the workout (sets can be added on the Gym page).
create or replace function gym_task_done() returns trigger
language plpgsql security invoker set search_path = public as $$
declare d date;
begin
  if new.gym_routine_id is null or new.status <> 'done' or old.status = 'done' then return new; end if;
  d := (coalesce(new.completed_at, now()) at time zone 'America/Chicago')::date;
  insert into gym_workouts (user_id, day, routine_id, kind, title)
  select new.user_id, d, r.id, 'lift', r.name from gym_routines r
  where r.id = new.gym_routine_id
    and not exists (select 1 from gym_workouts w where w.routine_id = r.id and w.day = d);
  return new;
end $$;
drop trigger if exists tasks_gym_task_done on tasks;
create trigger tasks_gym_task_done after update of status on tasks
  for each row execute function gym_task_done();
