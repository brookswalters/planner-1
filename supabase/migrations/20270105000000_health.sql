-- Health: a private medical info card, doctors and visits (with "time for a checkup" reminders),
-- your own meds and vitamins on a schedule with refills, and a symptom / health log.
-- Owner-only, like Money: never sent to Claude. Safe to run more than once.

alter type area add value if not exists 'health';

create table if not exists health_providers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  name text not null check (length(btrim(name)) between 1 and 80),
  kind text not null default 'doctor' check (kind in ('doctor','dentist','eye','specialist','therapist','pharmacy','other')),
  phone text check (phone is null or length(phone) <= 40),
  address text check (address is null or length(address) <= 300),
  portal_url text check (portal_url is null or length(portal_url) <= 500),
  notes text check (notes is null or length(notes) <= 2000),
  checkup_every_months int check (checkup_every_months is null or checkup_every_months between 1 and 60),
  checkup_prompted_on date,                         -- last "Book a checkup" task, so it asks once a month at most
  sort int not null default 0,
  created_at timestamptz default now()
);

create table if not exists health_visits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  provider_id uuid references health_providers on delete set null,
  visit_on date not null,
  visit_time time,
  reason text not null check (length(btrim(reason)) between 1 and 200),
  notes text check (notes is null or length(notes) <= 4000),
  task_id uuid references tasks on delete set null,  -- the planner task for an upcoming visit
  created_at timestamptz default now()
);
create index if not exists health_visits_user_day_idx on health_visits (user_id, visit_on desc);

create table if not exists health_meds (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  name text not null check (length(btrim(name)) between 1 and 80),
  dose text check (dose is null or length(dose) <= 60),          -- "10 mg", "2 pills"
  kind text not null default 'med' check (kind in ('med','vitamin')),
  every_days int not null default 1 check (every_days between 1 and 365),
  remind boolean not null default true,                            -- put a dose task on Today when due
  last_taken date,
  doses_left int check (doses_left is null or doses_left between 0 and 10000),  -- null = not tracking supply
  refill_doses int check (refill_doses is null or refill_doses between 1 and 10000),
  refill_at int not null default 5 check (refill_at between 0 and 1000),
  notes text check (notes is null or length(notes) <= 1000),
  active boolean not null default true,
  created_at timestamptz default now()
);

create table if not exists health_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  day date not null,
  kind text not null default 'symptom' check (kind in ('symptom','sick','injury','mood','measure','note')),
  text text check (text is null or length(text) <= 2000),
  severity int check (severity is null or severity between 1 and 5),
  ended_on date,                                                   -- when it went away (null = still going / one-off)
  weight_lbs numeric(5,1) check (weight_lbs is null or (weight_lbs > 0 and weight_lbs < 1000)),
  bp_sys int check (bp_sys is null or bp_sys between 50 and 300),
  bp_dia int check (bp_dia is null or bp_dia between 30 and 200),
  heart_rate int check (heart_rate is null or heart_rate between 20 and 250),
  temp_f numeric(4,1) check (temp_f is null or temp_f between 90 and 110),
  created_at timestamptz default now(),
  check (ended_on is null or ended_on >= day)
);
create index if not exists health_logs_user_day_idx on health_logs (user_id, day desc);

create table if not exists health_info (                          -- one row per person: the medical info card
  user_id uuid primary key references auth.users on delete cascade default auth.uid(),
  allergies text check (allergies is null or length(allergies) <= 2000),
  conditions text check (conditions is null or length(conditions) <= 2000),
  surgeries text check (surgeries is null or length(surgeries) <= 2000),
  blood_type text check (blood_type is null or length(blood_type) <= 10),
  insurance text check (insurance is null or length(insurance) <= 2000),
  emergency text check (emergency is null or length(emergency) <= 1000),
  notes text check (notes is null or length(notes) <= 2000),
  updated_at timestamptz default now()
);

alter table tasks add column if not exists health_med_id uuid references health_meds on delete set null;
alter table tasks add column if not exists health_provider_id uuid references health_providers on delete set null;
alter table tasks add column if not exists health_task text;
alter table tasks drop constraint if exists tasks_health_task_kind;
alter table tasks add constraint tasks_health_task_kind check (health_task is null or health_task in ('dose','refill','checkup'));

do $$
declare t text;
begin
  foreach t in array array['health_providers','health_visits','health_meds','health_logs','health_info'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "own %s" on %I', t, t);
    execute format('create policy "own %s" on %I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t, t);
  end loop;
end $$;

-- Doses, refills and checkups that are due become Health tasks for today (one open task each).
-- Runs as the caller: the app does its own person, the daily cron (service role) does everyone.
create or replace function health_due_tasks(p_today date) returns int
language plpgsql security invoker set search_path = public as $$
declare a int; b int; c int;
begin
  insert into tasks (user_id, title, area, plan_date, priority, duration_min, source, health_med_id, health_task)
  select md.user_id, 'Take ' || md.name || coalesce(' (' || nullif(btrim(md.dose), '') || ')', ''), 'health', p_today, 2, 2, 'health', md.id, 'dose'
  from health_meds md
  where md.active and md.remind and (md.last_taken is null or md.last_taken + md.every_days <= p_today)
    and not exists (select 1 from tasks t where t.health_med_id = md.id and t.health_task = 'dose' and t.status in ('todo','doing'));
  get diagnostics a = row_count;

  insert into tasks (user_id, title, area, plan_date, priority, duration_min, source, health_med_id, health_task)
  select md.user_id, 'Refill ' || md.name, 'health', p_today, 1, 10, 'health', md.id, 'refill'
  from health_meds md
  where md.active and md.doses_left is not null and md.doses_left <= md.refill_at
    and not exists (select 1 from tasks t where t.health_med_id = md.id and t.health_task = 'refill' and t.status in ('todo','doing'));
  get diagnostics b = row_count;

  -- A checkup is due when the last visit was checkup_every_months ago and nothing is booked yet.
  with due as (
    select p.id, p.user_id, p.name
    from health_providers p
    join lateral (select max(v.visit_on) as last from health_visits v where v.provider_id = p.id and v.visit_on <= p_today) lv on true
    where p.checkup_every_months is not null and lv.last is not null
      and (lv.last + make_interval(months => p.checkup_every_months))::date <= p_today
      and (p.checkup_prompted_on is null or p.checkup_prompted_on + 30 <= p_today)
      and not exists (select 1 from health_visits v where v.provider_id = p.id and v.visit_on > p_today)
      and not exists (select 1 from tasks t where t.health_provider_id = p.id and t.health_task = 'checkup' and t.status in ('todo','doing'))
  ), made as (
    insert into tasks (user_id, title, area, plan_date, priority, duration_min, source, health_provider_id, health_task)
    select user_id, 'Book a checkup: ' || name, 'health', p_today, 2, 10, 'health', id, 'checkup' from due
    returning health_provider_id
  )
  update health_providers set checkup_prompted_on = p_today where id in (select health_provider_id from made);
  get diagnostics c = row_count;
  return a + b + c;
end $$;

-- Finishing a dose task records the dose; finishing a refill task restocks.
create or replace function health_task_done() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if new.health_med_id is null or new.status <> 'done' or old.status = 'done' then return new; end if;
  if new.health_task = 'dose' then
    update health_meds set
      last_taken = (coalesce(new.completed_at, now()) at time zone 'America/Chicago')::date,
      doses_left = case when doses_left is null then null else greatest(doses_left - 1, 0) end
    where id = new.health_med_id;
  elsif new.health_task = 'refill' then
    update health_meds set doses_left = case when refill_doses is null then doses_left else coalesce(doses_left, 0) + refill_doses end
    where id = new.health_med_id;
  end if;
  return new;
end $$;
drop trigger if exists tasks_health_task_done on tasks;
create trigger tasks_health_task_done after update of status on tasks
  for each row execute function health_task_done();

-- "Took it" on the Health page: finish the open dose task if there is one (the trigger records it),
-- otherwise record the dose directly.
create or replace function take_health_med(p_med uuid, p_day date) returns void
language plpgsql security invoker set search_path = public as $$
declare tid uuid;
begin
  select id into tid from tasks where health_med_id = p_med and health_task = 'dose' and status in ('todo','doing') limit 1;
  if tid is not null then
    update tasks set status = 'done', completed_at = now() where id = tid;
  else
    update health_meds set
      last_taken = p_day,
      doses_left = case when doses_left is null then null else greatest(doses_left - 1, 0) end
    where id = p_med;
  end if;
end $$;
