-- Phase 3: Hank (dog care). Safe to run more than once.
-- Daily checklist, weight log, vet visits, and meds on a schedule. Doses and refills that come due
-- become dog_care tasks on Today; finishing one of those tasks updates the med.

create table if not exists pets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  name text not null default 'Hank',
  created_at timestamptz default now()
);

create table if not exists pet_care_items (           -- the daily checklist
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references pets on delete cascade,
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  label text not null,
  sort int not null default 0,
  archived boolean not null default false
);

create table if not exists pet_care_checks (          -- a row = done that day
  item_id uuid not null references pet_care_items on delete cascade,
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  day date not null,
  done_at timestamptz default now(),
  primary key (item_id, day)
);

create table if not exists pet_weights (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references pets on delete cascade,
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  day date not null,
  lbs numeric(5,1) not null check (lbs > 0 and lbs < 400),
  unique (pet_id, day)
);

create table if not exists pet_vet_visits (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references pets on delete cascade,
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  visit_on date not null,
  reason text not null,
  notes text,
  task_id uuid references tasks on delete set null,   -- the planner task for an upcoming visit
  created_at timestamptz default now()
);

create table if not exists pet_meds (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references pets on delete cascade,
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  name text not null,
  every_days int not null default 30 check (every_days between 1 and 365),
  last_given date,
  doses_left int check (doses_left is null or doses_left >= 0),  -- null = not tracking supply
  refill_doses int check (refill_doses is null or refill_doses between 1 and 365),
  active boolean not null default true,
  created_at timestamptz default now()
);

alter table tasks add column if not exists pet_med_id uuid references pet_meds on delete set null;
alter table tasks add column if not exists pet_task text;
alter table tasks drop constraint if exists tasks_pet_task_kind;
alter table tasks add constraint tasks_pet_task_kind check (pet_task is null or pet_task in ('dose','refill'));

do $$
declare t text;
begin
  foreach t in array array['pets','pet_care_items','pet_care_checks','pet_weights','pet_vet_visits','pet_meds'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "own %s" on %I', t, t);
    execute format('create policy "own %s" on %I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t, t);
  end loop;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'pet_care_checks') then
    alter publication supabase_realtime add table pet_care_checks;
  end if;
end $$;

-- Doses and refills that are due become dog_care tasks for today (one open task each).
-- Runs as the caller: the app does its own person, the daily cron (service role) does everyone.
create or replace function pet_due_tasks(p_today date) returns int
language plpgsql security invoker set search_path = public as $$
declare n int; m int;
begin
  insert into tasks (user_id, title, area, plan_date, priority, duration_min, source, pet_med_id, pet_task)
  select md.user_id, p.name || ': ' || md.name, 'dog_care', p_today, 2, 5, 'hank', md.id, 'dose'
  from pet_meds md join pets p on p.id = md.pet_id
  where md.active and md.last_given is not null and md.last_given + md.every_days <= p_today
    and not exists (select 1 from tasks t where t.pet_med_id = md.id and t.pet_task = 'dose' and t.status in ('todo','doing'));
  get diagnostics n = row_count;

  insert into tasks (user_id, title, area, plan_date, priority, duration_min, source, pet_med_id, pet_task)
  select md.user_id, 'Refill ' || p.name || '''s ' || md.name, 'dog_care', p_today, 2, 10, 'hank', md.id, 'refill'
  from pet_meds md join pets p on p.id = md.pet_id
  where md.active and md.doses_left is not null and md.doses_left <= 1
    and not exists (select 1 from tasks t where t.pet_med_id = md.id and t.pet_task = 'refill' and t.status in ('todo','doing'));
  get diagnostics m = row_count;
  return n + m;
end $$;

-- Finishing a dose task records the dose; finishing a refill task restocks.
create or replace function pet_task_done() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if new.pet_med_id is null or new.status <> 'done' or old.status = 'done' then return new; end if;
  if new.pet_task = 'dose' then
    update pet_meds set
      last_given = (coalesce(new.completed_at, now()) at time zone 'America/Chicago')::date,
      doses_left = case when doses_left is null then null else greatest(doses_left - 1, 0) end
    where id = new.pet_med_id;
  elsif new.pet_task = 'refill' then
    update pet_meds set doses_left = coalesce(refill_doses, doses_left) where id = new.pet_med_id;
  end if;
  return new;
end $$;
drop trigger if exists tasks_pet_task_done on tasks;
create trigger tasks_pet_task_done after update of status on tasks
  for each row execute function pet_task_done();

-- "Given" on the Hank page: finish the open dose task if there is one (the trigger records it),
-- otherwise record the dose directly.
create or replace function give_pet_med(p_med uuid, p_day date) returns void
language plpgsql security invoker set search_path = public as $$
declare tid uuid;
begin
  select id into tid from tasks where pet_med_id = p_med and pet_task = 'dose' and status in ('todo','doing') limit 1;
  if tid is not null then
    update tasks set status = 'done', completed_at = now() where id = tid;
  else
    update pet_meds set
      last_given = p_day,
      doses_left = case when doses_left is null then null else greatest(doses_left - 1, 0) end
    where id = p_med;
  end if;
end $$;
